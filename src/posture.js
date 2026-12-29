import {Vector3,Quaternion,Euler,MathUtils,Mesh,MeshStandardMaterial,SphereGeometry,Float32BufferAttribute} from 'three';
import {settlePaw,settleHindPaw} from './settle-paws.js';
import {createForeLimb} from './fore-limb.js';
import {createHindLimb} from './hind-limb.js';
import {createMuscles} from './muscles.js';
import {createLegs} from './stride-legs.js';
import {contactTime} from './play.js';

const vec=(x=0,y=0,z=0)=>new Vector3(x,y,z);
const rot=(x,y,z)=>new Quaternion().setFromEuler(new Euler(x,y,z,'YXZ'));
const arc=p=>4*p*(1-p);
const up=vec(0,1,0);

// A separate soft, tapered tongue can disappear behind the closed lip without
// stretching the portrait texture. Dimensions here and in the rig are metres.
function makeTongue(head){
  const mesh=new Mesh(new SphereGeometry(1,32,18),new MeshStandardMaterial({
    color:0xde7885,roughness:.41,vertexColors:true
  }));
  const p=mesh.geometry.attributes.position;
  const colors=[];
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i);
    const u=.5+.5*z,groove=Math.exp(-x*x*66);
    const light=.42+.52*u-.13*groove;
    colors.push(light,light*.83,light*.79);
    p.setXYZ(i,x*(1+.23*z+.19*z*z),p.getY(i)*.33-.56*u*u-.105*groove,z);
  }
  mesh.geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
  mesh.geometry.computeVertexNormals();
  mesh.name='GroomingTongue';mesh.visible=false;
  head.add(mesh);
  return mesh;
}

// Layer character-space landmarks on top of gaze, breath and touch.
// The shoulder can move independently of a planted foot. The endpoints are
// explicit so fur, skin, shadow and the picker all see the same skeleton.
export function createPosture(model,bones,profile){
  const bind={},rest={},joint={},inverse={},neutral=new Quaternion();
  for(const [name,b] of Object.entries(bones)){
    bind[name]=b.position.clone();
    rest[name]=model.worldToLocal(b.getWorldPosition(vec()));
    joint[name]=rest[name].clone();
    inverse[name]=new Quaternion();
  }
  const full=!!bones.foreUpperL;
  const tongue=makeTongue(bones.head);
  const lip=vec(...profile.targets.nose).sub(rest.head).add(vec(0,-.022,-.012));
  const lateral=vec(.53,0,.85).normalize();
  const spineAngle=a=>new Quaternion().setFromAxisAngle(lateral,-a);
  const local=vec(),rotation=new Quaternion();
  function place(name,point,orientation=neutral){
    const b=bones[name],parent=b.parent.name;
    joint[name].copy(point);
    inverse[name].copy(orientation).invert();
    local.copy(point);
    if(bones[parent])local.sub(joint[parent]).applyQuaternion(inverse[parent]);
    b.position.add(local.sub(bind[name]));
    rotation.multiplyQuaternions(inverse[parent]||neutral,orientation);
    b.quaternion.premultiply(rotation);
  }
  const axisA=vec(),axisB=vec(),alignment=new Quaternion();
  function link(name,tip,a,b,soften=0){
    axisA.subVectors(rest[tip],rest[name]).normalize();
    axisB.subVectors(b,a).normalize();
    place(name,a,alignment.setFromUnitVectors(axisA,axisB).slerp(neutral,soften));
  }
  const offset=vec(),motion=vec(),origin=vec();
  const at=(name,x=0,y=0,z=0)=>rest[name].clone().add(offset).add(vec(x,y,z));
  const tail=profile.tailBones;
  const lengths=tail.slice(1).map((name,i)=>{
    const d=rest[name].clone().sub(rest[tail[i]]);
    return {length:d.length(),yaw:Math.atan2(d.x,d.z),pitch:Math.asin(d.normalize().y)};
  });
  // Horizontal guides for the long, curled tail. Open the curve around the
  // haunch, then let the tip slide forward as the reaching forearm drops.
  const wrap=[.13,.32,.335,.085,-.035,-.07,-.035,.025,.065,.10,.085,.05,.025];
  const reach=[.01,.035,.04,.034,.032,.06,.135,.18,.20,.255,.27,.21,.17];
  function drape(weight,stretch=0){
    if(!full||!profile.anatomy||lengths.length!==wrap.length||(!weight&&!stretch))return;
    // Rotate around the cushion normal in each parent's local coordinates.
    // Only the difference between adjacent directions belongs to a joint.
    // This preserves every link length and each tuft's height over the seat.
    axisA.copy(up).applyQuaternion(rotation.copy(bones.root.quaternion).invert());
    let previous=0;
    for(let i=0;i<wrap.length;i++){
      const q=bones[tail[i]].quaternion;
      const angle=wrap[i]*weight+reach[i]*stretch;
      q.premultiply(rotation.setFromAxisAngle(axisA,angle-previous));
      axisA.applyQuaternion(rotation.copy(q).invert());
      previous=angle;
    }
  }
  const scale=model.getWorldScale(vec()).x;
  const center=model.worldToLocal(model.parent.parent.getWorldPosition(vec()));
  // Plan in the cushion's horizontal plane, then solve the contacts back
  // into the rotating skeleton. x/z offsets refer to the original seat.
  const forward=vec(-Math.sin(.68),0,Math.cos(.68)),across=vec(forward.z,0,-forward.x);
  function landmark(along,side,height,x,frame){
    // Make room to turn beside the pillows at the left end of the seat.
    const clearance=.04*MathUtils.smoothstep(-x,1.68,2.85);
    if(frame){
      const {yaw,pivot,opening}=frame;
      if(along>0){
        // The inside shoulder passes over a shorter step around the bend.
        along-=pivot*((side>0?.035:.019)+.8*clearance);
        side+=Math.sign(side)*pivot*(opening?-.005:side>0?.018:.032);
      }else{
        // Offset the pair together as the hips swing round. Limit the
        // extra width so the outside hock stays under the haunch.
        const spread=pivot*(.055-.018*pivot)+.014*MathUtils.smoothstep(-yaw,0,.25);
        along+=.015*pivot;
        side+=Math.sign(side)*spread+pivot*(.036*MathUtils.smoothstep(yaw,.55,1.4)-.015);
      }
    }
    return vec(center.x,height,center.z).addScaledVector(forward,along+clearance).addScaledVector(across,side);
  }
  function contact(j,name,along,side,height){
    const leg=j.feet[name];
    const c=Math.cos(j.yaw),s=Math.sin(j.yaw);
    function plant(frame){
      const x=(frame.x-j.x)/scale,z=(frame.z-j.z)/scale;
      return landmark(along,side,rest[name].y,frame.x,frame).sub(center).applyAxisAngle(up,frame.yaw-j.yaw)
        .add(center).add(vec(x*c-z*s,0,x*s+z*c));
    }
    const foot=plant(leg.from).lerp(plant(leg.to),leg.blend);
    foot.lerp(rest[name],1-leg.gather).addScaledVector(up,leg.height*height)
      .addScaledVector(across,Math.sign(side)*leg.height*.007);
    return {foot,lift:leg.height,turn:MathUtils.lerp(leg.from.yaw,leg.to.yaw,leg.blend)-j.yaw};
  }
  const fore=full&&createForeLimb({rest,forward});
  const hind=full&&{
    L:createHindLimb({rest,forward,up,side:'L'}),
    R:createHindLimb({rest,forward,up,side:'R'})
  };
  const shape={walk:0,sit:0,stand:0,hips:0,stretch:0,wash:0,swat:0};
  const deform=profile.anatomy&&createMuscles({model,bones,rest,fore,shape,forward,anatomy:profile.anatomy});
  const strideLegs=createLegs({bones,bind,full,model,link,place,contact,forward,up,fore,hind});
  function walk(j,pursuit){
    const t=j.cycle*2*Math.PI,h=j.lift;
    // Bias the rib cage over the loaded forepaw and let the pelvis lead.
    // The inside and outside feet have different stance times in a turn.
    const {pawL,pawR,hindPawL,hindPawR}=j.feet;
    const support=pawL.press-pawR.press,behind=hindPawL.press-hindPawR.press;
    const sway=(.0035*Math.cos(t+.72)+.0018*support)*j.drive;
    const hipSway=(.0047*Math.cos(t+1.63)+.0018*behind)*j.drive;
    const bob=(.0043*Math.cos(2*t+.78)+.0018*(pawL.press+pawR.press-.61))*j.drive;
    const hipRise=(.0049*Math.cos(2*t+3.57)-.0005*(hindPawL.press+hindPawR.press-.63))*j.drive;
    const shoulderRoll=(.0042*(pawR.push-pawL.push)+.0021*support)*j.drive;
    const hipRoll=-.0016*behind*j.drive;
    const suspension=.0061*(pawL.height+pawR.height-.414)*j.drive;
    const stalk=pursuit*(.25+.75*MathUtils.smoothstep(3-j.remaining,0,2.78));
    const look=j.glance,lead=.49*j.steer,lag=.37*j.trail;
    // The chest pushes up before the hips and lowers first on the last step.
    // Keep the head quieter than the shoulders as weight changes feet.
    const shift=.014*arc(h)*(2*j.arrival-1);
    // The front half of the spine follows the next footprint, the rear
    // half is still over the previous pair. Bend around the rib cage.
    const standing=(name,along,side,y)=>{
      const arc=Math.min(.13,Math.max(-.14,along));
      const bend=(arc>0?lead:lag)*arc;
      // As one end of the back rises, it travels over its planted paw.
      // Taper this fore-aft movement by the neck to steady the gaze.
      const slide=MathUtils.lerp(.31*hipRise,.70*bob,MathUtils.smoothstep(arc,-.12,.09));
      const glide=slide*(1-.85*MathUtils.smoothstep(along,.11,.19));
      return rest[name].clone().lerp(landmark(along+glide,side+bend,y,j.x),h);
    };
    shape.walk=h;
    if(full)place('root',standing('root',-.132,hipSway,.201+hipRise+shift),rot(0,lag*h,-3.3*hipSway));
    const spine=standing('spine',-.045,.54*hipSway+.34*sway,(full?.196:.182)+.43*hipRise+.32*bob-.003*stalk);
    place('spine',spine,rot(0,(.45*lag-.05)*h,-1.6*hipSway));
    const chest=standing('chest',.071,sway,(full?.196:.188)+bob-.010*stalk-shift);
    const neck=standing('neck',.139,sway,(full?.220:.203)+bob*.72-.015*stalk-shift);
    // The head floats over the shoulders, then dips to inspect the ball.
    const nod=.00312*Math.cos(2*t-.24)*j.drive;
    const head=standing('head',full?.199:.154,.5*sway+.024*look,(full?.278:.253)+nod-.035*stalk-shift);
    if(full){
      const a=bind.neck.length(),b=bind.head.length();
      limit(head,chest,.974*(a+b),h);
      flex(chest,neck,head,a,b,.83*h);
    }
    place('chest',chest,rot(0,(lead-(full?0:.68))*h,-3*sway-.019*support*j.drive));
    place('neck',neck,rot(0,(-.24+look*.47)*h,0));
    place('head',head,rot((.064+.078*stalk+.175*j.arrival)*h-3.1*nod,-.68*h+look,-.056*look-1.07*sway));
    // The idle clip still breathes under the walk. Include that motion in
    // the camera anchor, but keep it out of the planted forefeet.
    head.lerp(model.worldToLocal(bones.head.getWorldPosition(local)),h);
    motion.subVectors(head,rest.head).multiplyScalar(scale);
    strideLegs({j,h,sway,bob,hipSway,standing,shoulderRoll,hipRoll,frontShift:suspension-.012*stalk-shift,rearShift:shift+hipRise});
    // Peel the tail off the cushion from the base. The tip trails the
    // pelvis through a turn and comes back round the outside of the haunch.
    let p=standing(tail[0],full?-.186:-.166,hipSway,(full?.234:.173)+hipRise+.6*shift);
    const sweep=new Quaternion();
    // Raise the base before rounding the cushions at the left end. On the
    // return, tuck the tip sooner so it doesn't sweep through the window.
    const pillow=j.right?MathUtils.smoothstep(-j.x,.87,2.52):0;
    const edge=MathUtils.smoothstep(j.x,1.54,2.92);
    const rear=MathUtils.smoothstep(Math.cos(j.yaw-.68),.28,1);
    const clearance=MathUtils.lerp(.54*rear+.77*edge*(1-.65*rear),1.25,pillow);
    const relaxed=full?MathUtils.smoothstep(Math.abs(Math.sin(j.yaw-.68)),.63,.96)
      *j.drive*(1-pillow)*(1-j.arrival)*(.75+.25*pursuit):0;
    for(let i=0;i<lengths.length;i++){
      const u=i/lengths.length,{length,yaw,pitch}=lengths[i];
      const loose=MathUtils.smoothstep(j.cycle,-1.6+.37*u,.79+.64*u)*
        MathUtils.smoothstep(j.remaining,-1.6+.36*u,1.05+1.11*u);
      const wave=(.27+.14*relaxed)*Math.sin(t*.28-3.3*u)+.65*j.trail;
      const turn=MathUtils.lerp(yaw,2.46+wave*u-.41*u*u,loose);
      const curl=-.26+1.09*MathUtils.smoothstep(u,.13,.65)+1.30*MathUtils.smoothstep(u,.56,.96)
        +.15*Math.sin(t*.24-3*u+.7)+clearance*(1-MathUtils.smoothstep(u,.27,.78))
        -.48*pillow*MathUtils.smoothstep(u,.25,.58)
        -relaxed*(1.14*MathUtils.smoothstep(u,.14,.64)+.58*MathUtils.smoothstep(u,.56,.98));
      // Unwrap along the cushion before lifting the tip past the flank.
      // Carry the reverse wave back down on the last step.
      const peel=full?MathUtils.smoothstep(j.cycle,-1.41+.61*u,.03+.48*u)
        *MathUtils.smoothstep(j.remaining,-1.33+.49*u,.14+.57*u):h;
      const angle=MathUtils.lerp(pitch,curl-.44*j.arrival*MathUtils.smoothstep(u,0,.52),peel);
      const r=length*Math.cos(angle),next=vec(r*Math.sin(turn),length*Math.sin(angle),r*Math.cos(turn)).add(p);
      // Preserve the local roll even when a folded segment opens by 180°.
      sweep.copy(rot(-angle,turn,0)).multiply(rot(-pitch,yaw,0).invert());
      place(tail[i],p,sweep);
      p=next;
    }
    place(tail.at(-1),p,sweep);
    drape(1-MathUtils.smoothstep(Math.min(j.cycle,j.remaining),-.95,.06));
  }
  // Shift weight onto the other foreleg, cock the wrist and follow through.
  // Guide the paw, then solve the elbow. Translating the elbow directly
  // compressed the upper arm by almost half on the leftward sweep.
  function bat({age:t,direction:side,swipe}){
    const pulse=(a,b,c,d)=>swipe*MathUtils.smoothstep(t,a,b)*(1-MathUtils.smoothstep(t,c,d));
    const load=pulse(0,.33,.74,1.55),wind=pulse(.04,.395,.45,.75);
    const raised=pulse(.08,.36,.43,.77),out=pulse(.27,contactTime,.81,1.39);
    const across=pulse(contactTime-.125,contactTime+.156,.84,1.35);
    if(!load)return;
    const shift=vec(-.007*load,.004*load,.009*out-.004*wind);
    if(full)place('root',rest.root);
    place('spine',rest.spine.clone().addScaledVector(shift,.31));
    place('chest',rest.chest.clone().add(shift),rot(0,0,.035*load));
    place(full?'foreUpperR':'foreLowerR',rest[full?'foreUpperR':'foreLowerR']);
    // Make room for the wrist passing under the chin, then follow the
    // rolling ball down. A cross-body sweep passes closer to the jaw.
    const lift=full?(side<0?.0185:.0045)*pulse(.12,.45,.57,.91):0;
    place('neck',rest.neck.clone().add(shift).addScaledVector(up,.45*lift));
    const head=rest.head.clone().add(shift).add(vec(-.004*side*across,lift-.005*out,.005*out));
    place('head',head,rot(.04*out,0,-.074*wind*side));
    motion.subVectors(head,rest.head).multiplyScalar(scale);
    // On the leftward windup, fold the wrist below the chin.
    // Release it as the toes meet the yarn.
    const tuck=full&&side<0?pulse(.10,.33,.39,contactTime):0;
    const foot=rest.pawL.clone().add(vec(side*(.041*wind-.031*across),
      .045*raised+.003*out+.011*pulse(contactTime,.76,1.25,1.44)-.009*tuck,
      (full?.0245:.022)*out-.010*wind));
    const wrist=foot.clone().sub(bind.pawL.clone().applyQuaternion(rot(-.25*raised-.43*tuck,-.18*side*across,0)));
    const elbow=rest.foreLowerL.clone().add(vec(side*(.018*wind-.014*across),.02*raised,.021*out));
    if(full){
      const shoulder=rest.foreUpperL.clone().addScaledVector(shift,.75);
      const a=bind.foreLowerL.length(),b=bind.pasternL.length();
      limit(shoulder,wrist,.98*(a+b));
      flex(shoulder,elbow,wrist,a,b,1);
      fore.follow(1,{shoulder,elbow,wrist});
      link('foreUpperL','foreLowerL',shoulder,elbow);
    }else limit(elbow,wrist,bind.pasternL.length()*1.15);
    link('foreLowerL','pasternL',elbow,wrist);
    link('pasternL','pawL',wrist,foot);
    place('pawL',foot,rot(.21*raised+.065*out,-.19*side*across,.12*side*wind));
  }
  function apply(life,heading=0,play,attention=0){
    const {pose:s,weight:w,progress:t}=life;
    tongue.visible=false;
    motion.set(0,0,0);
    shape.walk=shape.sit=shape.stand=shape.hips=shape.stretch=shape.wash=shape.swat=0;
    if(play?.route.active){walk(play.route,play.pursuit);return}
    if(!w){
      if(fore)fore.reset();
      if(play?.phase==='strike')bat(play);
      drape(1);
      return;
    }
    const stretch=s.stretch*w,sit=s.sit*w,wash=s.wash*w,bow=s.bow*w;
    const step=s.stand*w,hips=s.hips*w,lick=s.lick*w,dab=s.dab*w,notice=s.notice*w,resting=s.rest*w;
    const watching=s.raise!==undefined,raise=(s.raise||0)*w,swat=(s.swat||0)*w;
    const brace=s.brace*w,arch=watching?0:s.arch*w;
    shape.sit=sit;
    shape.stand=step;
    shape.hips=hips;
    shape.stretch=arch;
    shape.wash=wash;
    shape.swat=swat;
    const lead=(s.left-s.right)*step,shift=(s.liftR-s.liftL)*w;
    const load=watching?MathUtils.smoothstep(t,4.23,4.99)*(1-MathUtils.smoothstep(t,6.17,6.84))*w:wash;
    const sway=.012*shift-.013*load+.0032*sit*Math.sin(t*2.13)+.0035*step*Math.sin(t*2.57);
    // Part of this step is already applied at the scene root. Subtract that
    // distance from each foot separately, keeping a planted paw on its mark.
    const travel=vec(life.step?.x??0,0,life.step?.z??0);
    const moved=(life.step?.progress??0)*w;
    offset.copy(travel).multiplyScalar(s.forward*w-moved);
    const stride=(arc(s.left)+arc(s.right))*step;
    const rearShift=(arc(s.backRight)-arc(s.backLeft))*w;
    const rise=(full?.108:.057)*hips+(full?.096:.034)*arch-.004*Math.abs(rearShift);
    const pelvis=travel.clone().multiplyScalar((s.follow-s.forward)*w);
    pelvis.add(vec(.005*arch-.34*sway+.008*rearShift,0,-.008*arch));
    if(full){
      pelvis.addScaledVector(across,-.033*hips);
      place('root',at('root',0,rise,0).add(pelvis));
    }
    const back=at('spine',(full?.005:0)*sit+.31*sway-.004*arch,
      .65*rise+.017*arch+.020*sit+.025*step+.007*brace,-.004*sit);
    back.addScaledVector(pelvis,.71);
    place('spine',back,spineAngle(.21*sit-.12*arch));
    // Shoulder blades move over the rib cage. Keep the neck between the
    // chest and the skull when the head dips to wash or follows a visitor.
    const curious=watching?0:w*(1-attention)*MathUtils.smoothstep(t,9.38,10.38)*(1-MathUtils.smoothstep(t,11.45,12.94));
    const tip=curious*(heading||.58)*(.72+.28*Math.cos(3.03*t));
    const lean=.011*swat+.005*raise+.005*curious;
    const bounce=-.007*stride+.0023*Math.sin(t*3.25)*(sit+step);
    const chest=at('chest',(full?.035:.006)*sit-(full?.012:0)*step+.010*stretch+sway,
      (full?.089:.077)*sit+(full?.094:.065)*step+.016*brace+(full?.012:-.006)*stretch+bounce,
      -.013*sit+.012*stretch+.012*step+lean);
    const neck=at('neck',(full?.053:.007)*sit-(full?.008:0)*step+sway+.009*bow,
      (full?.119:.109)*sit+(full?.101:.070)*step+.013*brace-.003*stretch-.009*bow+bounce,-.024*sit+.024*stretch+.009*bow+.006*step+lean);
    // Work across the paw over successive strokes, from the outside toes
    // towards the wrist. The muzzle returns before the wrist unrolls.
    const brush=bow*(1-2*MathUtils.smoothstep(t,5.45,6.83));
    const face=at('head',(full?.067:.012)*sit-(full?.006:0)*step+.017*bow+sway-.013*stretch+.003*dab+.003*brush+.007*tip,
      (full?.133:.094)*sit+(full?.098:.068)*step-.008*curious+.011*brace-(full?.014:.042)*stretch-.020*bow-.007*lick+.002*dab+bounce-.014*resting,
      (full?-.036:-.017)*sit+.022*bow+.032*stretch+.002*step+lean+.012*curious);
    const neckLength=bind.neck.length(),headLength=bind.head.length();
    const active=MathUtils.smoothstep(brace+stretch+sit+step+resting,0,.22);
    limit(face,chest,(neckLength+headLength)*.973,active);
    if(full)flex(chest,neck,face,neckLength,headLength,.92*active);
    else neck.lerp(chest.clone().lerp(face,neckLength/(neckLength+headLength)),active);
    place('chest',chest,spineAngle(.14*sit+.043*stretch-.027*step));
    place('neck',neck,spineAngle(.17*sit-.10*stretch-.13*bow));
    const view=rot(.19*stretch-.014*sit+.51*bow+.075*lick-.020*dab+.048*step+.051*curious-.052*notice+.105*resting,
      -.062*sit+.20*bow+.076*brush+heading*(.16*step+.27*notice),
      -.045*stretch-.084*bow-.045*dab+.021*sit+.024*lead-.070*notice*heading-.054*brush-.127*tip);
    place('head',face,view);
    model.localToWorld(motion.copy(face)).sub(model.localToWorld(origin.copy(rest.head)));
    // When interrupted she closes her mouth before putting her paw down.
    const tongueOut=s.tongue*MathUtils.smoothstep(w,.98,1);
    if(tongueOut>.018){
      tongue.visible=true;
      const spread=Math.sqrt(tongueOut);
      tongue.position.copy(lip).add(vec(.001-.001*dab,-.0003*tongueOut,.0064*tongueOut));
      tongue.rotation.set(.12+.16*lick+.16*dab,.05-.19*brush,-.09);
      tongue.scale.set(.0077*spread,.007*spread,.004+.0051*tongueOut);
      bones.jaw.rotation.x+=.065*tongueOut;
    }
    for(const k of [1,-1]){
      const side=k===1?'L':'R',left=k===1;
      const upper='foreUpper'+side,lower='foreLower'+side,wrist='pastern'+side,paw='paw'+side;
      const progress=(left?s.left:s.right)*w,placed=(left?s.plantL:s.plantR)*w;
      const braced=full?(left?s.bracedL:s.bracedR)*w:0;
      const rawLift=(left?s.liftL:s.liftR)*w,extend=watching?0:(left?s.extendL:s.extendR)*w;
      const foot=rest[paw].clone().addScaledVector(travel,progress-moved);
      const seatX=full?(left?.081:.071):.006,seatZ=full?(left?-.066:-.042):-.037;
      const reachX=full?(left?.008:-.015):-.014,reachZ=full?(left?.098:.131):.044;
      // The returning forepaw passes under the lowered chest in a short arc.
      const pickup=full&&watching?.017:.027;
      foot.add(vec(seatX*placed+reachX*extend+.006*k*rawLift,pickup*rawLift,seatZ*placed+reachZ*extend));
      foot.x+=(left?.011:.005)*braced;
      foot.z-=(left?.047:.027)*braced;
      const {lift,pawWash}=settlePaw(s,w,left,rest[paw],foot);
      const elbow=vec();
      const heel=foot.clone().sub(bind[paw]).addScaledVector(up,.021*sit+.020*step+.008*lift);
      if(full&&left)heel.add(vec(-.016,.007,-.006).multiplyScalar(step));
      if(left&&raise){
        // Stage the wrist outside the bib on the lift and the return.
        // Both rigs still reach the same point at the top of the swat.
        const target=face.clone().add(vec(full?.054:.016,-.081,full?.146:.101));
        target.lerp(vec(center.x-.33/scale,1.25/scale,center.z+1.14/scale),s.swat);
        foot.lerp(target,raise);
        heel.lerp(target.clone().add(vec(.013,-.025+.012*s.swat,-.034)),raise);
      }
      if(pawWash){
        // Keep the pad steady under the chin. The rolled wrist follows
        // through after the tongue has started to withdraw.
        // Use the breathing head transform for contact. An authored lip
        // target alone can miss the paw on one stroke and sink into the next.
        const target=full?model.worldToLocal(bones.head.localToWorld(lip.clone())):
          face.clone().add(lip.clone().applyQuaternion(view));
        target.add(vec(.008-.009*dab-.006*brush,-.041+.007*lick,.007+.007*dab));
        foot.lerp(target,pawWash);
        heel.lerp(target.clone().add(vec(.021,-.023,-.022)),pawWash);
      }
      if(full){
        const shoulder=at(upper,(left?.047:.066)*sit+(left?-.041:-.010)*step+sway,
          .092*sit+.093*step+.015*brace-.004*stretch+bounce,
          -.006*sit+.013*stretch+.044*step+.014*k*lead);
        if(left)shoulder.add(vec(-.024*swat,.014*swat,.015*raise+.045*swat));
        const arm=fore.pose(k,{shoulder,elbow,wrist:heel,foot,sit,step,stretch,extend,lift,raise,wash:pawWash,swat});
        place(upper,shoulder,arm.upperRotation);
        place(lower,elbow,arm.forearmRotation);
      }else{
        // The example rig has no upper-arm joint, so keep its cuff directly
        // beneath the bib and bend the white sock around the wrist.
        elbow.copy(at(lower,.007*sit+sway,.043*sit+.044*step,.012*stretch+.007*step));
        if(left)elbow.lerp(foot.clone().add(vec(.007,-.063,-.062)),pawWash+.66*raise);
        heel.lerp(foot,.64*(sit+step));
        limit(elbow,heel,bind[wrist].length()*1.26);
        link(lower,wrist,elbow,heel);
      }
      link(wrist,paw,heel,foot);
      const curl=left?pawWash+.80*raise:0;
      place(paw,foot,rot(-.42*curl-.21*lift-.134*pawWash+(left?.176*dab:0),
        .18*curl-(left?.27*swat:0)+(left?.21:.08)*braced,-.25*curl-.12*pawWash+k*.055*lift));
      if(full){
        // A loaded paw must not drift with the idle breathing clip.
        model.localToWorld(local.copy(foot));
        const lock=MathUtils.smoothstep(Math.max(sit,step,stretch,extend),0,.6);
        bones[paw].position.lerp(bones[wrist].worldToLocal(local),lock);
      }
      const thigh='hindUpper'+side,knee='hindLower'+side,ankle='hindPastern'+side,rearPaw='hindPaw'+side;
      const rear=left?s.backLeft:s.backRight;
      const rearFoot=rest[rearPaw].clone().addScaledVector(travel,rear*w-moved);
      const landing=full?landmark(-.081,left?.061:-.079,rest[rearPaw].y,0):null;
      const hindPaw=settleHindPaw(s,t,w,left,rest[rearPaw],rearFoot,landing);
      const {high,yaw}=hindPaw;
      if(full){
        const lift=hindPaw.lift;
        const hip=at(thigh,0,rise,-.007*hips).add(pelvis);
        hip.addScaledVector(across,(left?.012:-.015)*(hips+arch));
        const leg=hind[side]({hip,toes:rearFoot,weight:hips+.84*arch,lift,phase:rear});
        place(thigh,leg.hip,leg.thighRotation);
        place(knee,leg.stifle,leg.shinRotation);
        place(ankle,leg.hock,leg.pasternRotation);
      }else{
        const bend=at(knee,(left?.004:0)*hips,.026*hips+.018*arch+.010*high,(left?-.007:.002)*hips).add(pelvis);
        bend.lerp(rearFoot.clone().add(vec(-.015*k,.06,-.059)),hips*.57);
        place(knee,bend);
      }
      place(rearPaw,rearFoot,rot(-.18*high,yaw+k*.12*high,0));
    }
    // In a stretch the tail stays draped next to the feet. During a greeting
    // the root rises first and the hook unfurls all the way out to the tip.
    // Keep the open base of the plume nested in the rising rump.
    const height=rise+(full?.014*hips:0);
    let p=at(tail[0],0,height,0).add(pelvis);
    let restingHeight=p.y;
    const edge=full?MathUtils.smoothstep(model.parent.parent.getWorldPosition(local).x,1.6,2.76):0;
    for(let i=0;i<lengths.length;i++){
      const u=(i+1)/lengths.length,{length,yaw}=lengths[i];
      const tip=MathUtils.smoothstep(u,.54,1);
      const greet=full&&!watching?MathUtils.smoothstep(t,7.85+.65*u,9.23+1.02*u)
        *(1-MathUtils.smoothstep(t,12.68+.58*u,14.49+.61*u))*w:0;
      const wave=Math.sin(2.49*t-4.16*u);
      const resting=yaw+.095*sit+(.19+.32*u)*step+.10*tip*wave*(sit+step+stretch);
      const raised=1.95-.72*MathUtils.smoothstep(u,.05,.56)-2.73*MathUtils.smoothstep(u,.49,.97)
        +(.09+.32*tip)*wave-.67*edge*(1-tip);
      const turn=MathUtils.lerp(resting,raised,greet);
      const ripple=tip*(.006+.005*Math.sin(3.43*t-3*u))*(sit+step+stretch);
      const target=rest[tail[i+1]].y+height*(1-MathUtils.smoothstep(u,0,.73))+ripple;
      const pitch=-.43+1.75*MathUtils.smoothstep(u,.24,.78)-.96*MathUtils.smoothstep(u,.79,1)
        +.07*wave+.27*tip*Math.sin(3.51*t-5*u);
      const baseStep=MathUtils.clamp(target-restingHeight,-.89*length,.89*length);
      restingHeight+=baseStep;
      const dy=MathUtils.lerp(baseStep,length*Math.sin(pitch),greet);
      const r=Math.sqrt(length*length-dy*dy);
      const next=vec(r*Math.sin(turn),dy,r*Math.cos(turn)).add(p);
      // The idle clip also curls the tip. Leave room for touch without
      // stacking two full tail lifts on top of one another.
      bones[tail[i]].quaternion.slerp(neutral,.64*active*w);
      link(tail[i],tail[i+1],p,next);
      p=next;
    }
    place(tail.at(-1),p,alignment);
    drape((1+.10*sit)*(1-MathUtils.smoothstep(hips,.16,.9)),arch);
  }

  function limit(joint,anchor,length,weight=1){
    const d=joint.distanceTo(anchor),gap=length-d,soft=.009;
    if(gap>=soft)return;
    const excess=gap<=-soft?-gap:(soft-gap)**2/(4*soft);
    joint.lerp(anchor,weight*excess/d);
  }
  // Project the guided joint onto the bend circle of the two segments.
  // A soft correction retains some of the sliding motion under the coat.
  function flex(start,joint,end,a,b,weight,guide){
    const axis=end.clone().sub(start),d=axis.length();
    if(d<1e-6)return;
    axis.divideScalar(d);
    const along=(d*d+a*a-b*b)/(2*d);
    const center=start.clone().addScaledVector(axis,along);
    const pole=joint.clone().sub(start);
    // Carry the resting elbow around with the arm. Crossing the wrist's
    // axis must never flip a bent elbow to the other side in one frame.
    if(guide)pole.lerp(guide,.74);
    pole.addScaledVector(axis,-axis.dot(pole));
    const squared=a*a-along*along,band=.00044;
    const f=MathUtils.clamp(.5+.5*squared/band,0,1);
    const radius=squared>band?Math.sqrt(squared):Math.sqrt(band)*f*f*(2-f);
    joint.lerp(center.add(pole.setLength(radius)),weight);
  }
  return {apply,motion,deform,shape};
}
