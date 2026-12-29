import {Vector3,Quaternion,Euler,Matrix4,MathUtils,Mesh,MeshStandardMaterial,SphereGeometry} from 'three';
import {createLegs} from './stride-legs.js';
import {contactTime} from './play.js';

const vec=(x=0,y=0,z=0)=>new Vector3(x,y,z);
const rot=(x,y,z)=>new Quaternion().setFromEuler(new Euler(x,y,z,'YXZ'));
const arc=p=>4*p*(1-p);
const up=vec(0,1,0);

// A separate soft, tapered tongue can disappear behind the closed lip without
// stretching the portrait texture. Dimensions here and in the rig are metres.
function makeTongue(head){
  const mesh=new Mesh(new SphereGeometry(1,24,12),new MeshStandardMaterial({
    color:0xdf7a83,roughness:.44,metalness:0
  }));
  const p=mesh.geometry.attributes.position;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i);
    p.setXYZ(i,x*(1+.16*z),p.getY(i)*.34-.22*z*z-.10*Math.exp(-x*x*40),z);
  }
  mesh.geometry.computeVertexNormals();
  mesh.name='GroomingTongue';mesh.visible=false;
  head.add(mesh);
  return mesh;
}

// With the foreleg folded, part of the left shoulder was bound to the wrist
// side of the elbow. Transfer that influence once, before the picker and
// the groom copy the weights. This leaves the original bind pose unchanged.
function bindShoulder(mesh,upper,lower){
  const {position,skinIndex:index,skinWeight:weight}=mesh.geometry.attributes;
  for(let i=0;i<position.count;i++){
    const y=position.getY(i);
    if(y<=.039||y>.15)continue;
    let from=-1,to=-1,empty=-1;
    for(let j=0;j<4;j++){
      if(!weight.getComponent(i,j))empty=j;
      else if(index.getComponent(i,j)===lower)from=j;
      else if(index.getComponent(i,j)===upper)to=j;
    }
    if(to<0)to=empty;
    if(from<0||to<0)continue;
    const before=weight.getComponent(i,from);
    const moved=before*.94*MathUtils.smoothstep(y,.039,.094);
    index.setComponent(i,to,upper);
    weight.setComponent(i,from,before-moved);
    // Read the stored value back so quantized weights retain the exact sum.
    weight.setComponent(i,to,weight.getComponent(i,to)+before-weight.getComponent(i,from));
  }
}

// In the lying pose the bib spreads flat over the cushion. Draw it back
// between the shoulders as she rises, without scaling the neck or the legs.
// The same bone palette drives the skin, coat and contact surfaces.
function foldedCoat(skin,bones){
  const shape=new Matrix4();
  function bind(bone){
    const inverse=skin.boneInverses[skin.bones.indexOf(bone)],rest=inverse.clone();
    return ()=>inverse.multiplyMatrices(shape,rest);
  }
  const chest=bind(bones.chest),left=bind(bones.foreLowerL),right=bind(bones.foreLowerR);
  const back=bind(bones.root),waist=bind(bones.spine);
  const hips=[bind(bones.hindUpperL),bind(bones.hindUpperR)];
  const knees=[bind(bones.hindLowerL),bind(bones.hindLowerR)];
  const leftHock=bind(bones.hindPasternL),rightHock=bind(bones.hindPasternR);
  let last=0,standing=0,raised=0;
  return (f,h=0,lift=0)=>{
    if(last===f&&standing===h&&raised===lift)return;
    last=f;raised=lift;
    shape.set(1-.28*f,-.28*f,0,-.014*f,
              0,1-.19*f,.095*f,.004*f,
              0,.30*f,1-.25*f,.002*f,
              0,0,0,1);
    chest();
    // Ease the elbow tufts into the forelegs when they rotate upright.
    shape.makeScale(1-.13*f,1-.38*f,1-.08*f).setPosition(0,-.006*f,-.004*f);
    right();
    if(lift)shape.makeScale(1-.13*f+.11*lift,1-.38*f+.19*lift,1-.08*f+.06*lift)
      .setPosition(0,-.006*f,-.004*f);
    left();
    if(h===standing)return;
    standing=h;
    // In the resting mesh the haunches spread across the seat. Gather the
    // coat around the upright hind legs without scaling the planted feet.
    shape.makeScale(1-.095*h,1-.115*h,1-.095*h);
    back();waist();
    shape.makeScale(1-.26*h,1-.08*h,1-.23*h);
    for(const hip of hips)hip();
    shape.makeScale(1-.53*h,1-.51*h,1-.52*h).setPosition(.011*h,.009*h,-.009*h);
    for(const knee of knees)knee();
    // The two folded hocks have different bind axes. The right one lies
    // nearly along X, with the long inner fringe spread out along Z.
    shape.makeScale(1-.16*h,1-.46*h,1-.25*h).setPosition(0,0,.006*h);
    leftHock();
    shape.makeScale(1-.21*h,1-.43*h,1-.67*h).setPosition(0,0,.002*h);
    rightHock();
  };
}

// Layer character-space landmarks on top of gaze, breath and touch.
// The shoulder can move independently of a planted foot. The endpoints are
// explicit so fur, skin, shadow and the picker all see the same skeleton.
export function createPosture(model,bones,profile,skin){
  const bind={},rest={},joint={},inverse={},neutral=new Quaternion();
  for(const [name,b] of Object.entries(bones)){
    bind[name]=b.position.clone();
    rest[name]=model.worldToLocal(b.getWorldPosition(vec()));
    joint[name]=rest[name].clone();
    inverse[name]=new Quaternion();
  }
  const full=!!bones.foreUpperL;
  if(full){
    const upper=skin.bones.indexOf(bones.foreUpperL),lower=skin.bones.indexOf(bones.foreLowerL);
    for(const name of ['MittenL','Mikan_Groom'])bindShoulder(model.getObjectByName(name),upper,lower);
  }
  const tuck=full?foldedCoat(skin,bones):null;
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
  const strideLegs=createLegs({bones,bind,rest,full,model,link,place,contact,forward,up});
  function walk(j,pursuit){
    const t=j.cycle*2*Math.PI,h=j.lift;
    // Transfer weight onto the supporting side just before the other paw
    // lifts. The hips run a little over a fifth of a stride ahead of the ribs.
    const sway=.008*Math.cos(t+.89)*j.drive,hipSway=.0065*Math.cos(t+2.27)*j.drive;
    const bob=.0044*Math.cos(2*t+1.26)*j.drive,hipRise=.0036*Math.cos(2*t+4.01)*j.drive;
    const stalk=pursuit*(.42+.58*MathUtils.smoothstep(3-j.remaining,0,2.78));
    const look=j.glance,lead=.49*j.steer,lag=.37*j.trail;
    // The chest pushes up before the hips and lowers first on the last step.
    // Keep the head quieter than the shoulders as weight changes feet.
    const shift=.014*arc(h)*(2*j.arrival-1);
    // The front half of the spine follows the next footprint, the rear
    // half is still over the previous pair. Bend around the rib cage.
    const standing=(name,along,side,y)=>{
      const arc=Math.min(.13,Math.max(-.14,along));
      const bend=(arc>0?lead:lag)*arc;
      return rest[name].clone().lerp(landmark(along,side+bend,y,j.x),h);
    };
    tuck?.(.91*h,h);
    if(full)place('root',standing('root',-.132,hipSway,.201+hipRise+shift),rot(0,lag*h,-3.3*hipSway));
    const spine=standing('spine',-.045,.45*hipSway+.25*sway,(full?.191:.182)+hipRise*.5-.004*stalk);
    place('spine',spine,rot(0,(.45*lag-.05)*h,-1.6*hipSway));
    const chest=standing('chest',.071,sway,.188+bob-.012*stalk-shift);
    const neck=standing('neck',.139,sway,.203+bob*.72-.021*stalk-shift);
    const head=standing('head',full?.193:.154,.65*sway+.024*look,.253+bob*.31-.045*stalk-shift);
    if(full){
      const a=bind.neck.length(),b=bind.head.length();
      limit(head,chest,.974*(a+b),h);
      flex(chest,neck,head,a,b,.83*h);
    }
    place('chest',chest,rot(0,(lead-(full?0:.68))*h,-3*sway));
    place('neck',neck,rot(0,(-.24+look*.47)*h,0));
    place('head',head,rot((.108+.21*j.arrival)*h-.42*bob,-.68*h+look,-.056*look-.60*sway));
    // The idle clip still breathes under the walk. Include that motion in
    // the camera anchor, but keep it out of the planted forefeet.
    head.lerp(model.worldToLocal(bones.head.getWorldPosition(local)),h);
    motion.subVectors(head,rest.head).multiplyScalar(scale);
    strideLegs({j,h,sway,bob,hipSway,standing,frontShift:-.012*stalk-shift,rearShift:shift+hipRise});
    // Peel the tail off the cushion from the base. The tip trails the
    // pelvis through a turn and comes back round the outside of the haunch.
    let p=standing(tail[0],-.166,hipSway,(full?.198:.173)+hipRise+.6*shift);
    const sweep=new Quaternion();
    // Raise the base before rounding the cushions at the left end. On the
    // return, tuck the tip sooner so it doesn't sweep through the window.
    const pillow=j.right?MathUtils.smoothstep(-j.x,.87,2.52):0;
    const edge=MathUtils.smoothstep(j.x,1.54,2.92);
    const rear=MathUtils.smoothstep(Math.cos(j.yaw-.68),.28,1);
    const clearance=MathUtils.lerp(.54*rear+.77*edge*(1-.65*rear),1.25,pillow);
    for(let i=0;i<lengths.length;i++){
      const u=i/lengths.length,{length,yaw,pitch}=lengths[i];
      const loose=MathUtils.smoothstep(j.cycle,-1.6+.37*u,.79+.64*u)*
        MathUtils.smoothstep(j.remaining,-1.6+.36*u,1.05+1.11*u);
      const wave=.27*Math.sin(t*.28-3.3*u)+.65*j.trail;
      const turn=MathUtils.lerp(yaw,2.46+wave*u-.41*u*u,loose);
      const curl=-.26+1.09*MathUtils.smoothstep(u,.13,.65)+1.30*MathUtils.smoothstep(u,.56,.96)
        +.15*Math.sin(t*.24-3*u+.7)+clearance*(1-MathUtils.smoothstep(u,.27,.78))
        -.48*pillow*MathUtils.smoothstep(u,.25,.58);
      const angle=MathUtils.lerp(pitch,curl-.44*j.arrival*MathUtils.smoothstep(u,0,.52),h);
      const r=length*Math.cos(angle),next=vec(r*Math.sin(turn),length*Math.sin(angle),r*Math.cos(turn)).add(p);
      // Preserve the local roll even when a folded segment opens by 180°.
      sweep.copy(rot(-angle,turn,0)).multiply(rot(-pitch,yaw,0).invert());
      place(tail[i],p,sweep);
      p=next;
    }
    place(tail.at(-1),p,sweep);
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
    place('neck',rest.neck.clone().add(shift));
    const head=rest.head.clone().add(shift).add(vec(-.004*side*across,-.005*out,.005*out));
    place('head',head,rot(.04*out,0,-.074*wind*side));
    motion.subVectors(head,rest.head).multiplyScalar(scale);
    const foot=rest.pawL.clone().add(vec(side*(.041*wind-.031*across),
      .045*raised+.003*out,.022*out-.010*wind));
    const wrist=foot.clone().sub(bind.pawL.clone().applyQuaternion(rot(-.25*raised,-.18*side*across,0)));
    const elbow=rest.foreLowerL.clone().add(vec(side*(.018*wind-.014*across),.02*raised,.021*out));
    if(full){
      const shoulder=rest.foreUpperL.clone().addScaledVector(shift,.75);
      const a=bind.foreLowerL.length(),b=bind.pasternL.length();
      limit(shoulder,wrist,.98*(a+b));
      flex(shoulder,elbow,wrist,a,b,1);
      link('foreUpperL','foreLowerL',shoulder,elbow);
    }else limit(elbow,wrist,bind.pasternL.length()*1.15);
    link('foreLowerL','pasternL',elbow,wrist);
    link('pasternL','pawL',wrist,foot);
    place('pawL',foot,rot(.21*raised+.065*out,-.19*side*across,.12*side*wind));
  }
  function apply(life,heading=0,play){
    const {pose:s,weight:w,progress:t}=life;
    tongue.visible=false;
    motion.set(0,0,0);
    if(play?.route.active){walk(play.route,play.pursuit);return}
    if(!w){
      tuck?.(0);
      if(play?.phase==='strike')bat(play);
      return;
    }
    const stretch=s.stretch*w,sit=s.sit*w,wash=s.wash*w,bow=s.bow*w;
    const step=s.stand*w,hips=s.hips*w,lick=s.lick*w,dab=s.dab*w,notice=s.notice*w,resting=s.rest*w;
    const watching=s.raise!==undefined,raise=(s.raise||0)*w,swat=(s.swat||0)*w;
    const brace=s.brace*w,arch=watching?0:s.arch*w;
    tuck?.(sit+.79*step,.79*hips+.12*arch,raise+.78*wash);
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
    const rise=(full?.048:.057)*hips+.034*arch-.004*Math.abs(rearShift);
    const pelvis=travel.clone().multiplyScalar((s.follow-s.forward)*w);
    pelvis.add(vec(.005*arch-.34*sway+.008*rearShift,0,-.008*arch));
    if(full)place('root',at('root',0,rise,0).add(pelvis));
    const back=at('spine',(full?.005:0)*sit+.31*sway-.004*arch,
      .65*rise+.022*arch+.020*sit+.025*step+.007*brace,-.004*sit);
    back.addScaledVector(pelvis,.71);
    place('spine',back,spineAngle(.21*sit-.12*arch));
    // Shoulder blades move over the rib cage. Keep the neck between the
    // chest and the skull when the head dips to wash or follows a visitor.
    const lean=.011*swat+.005*raise;
    const bounce=-.007*stride+.0023*Math.sin(t*3.25)*(sit+step);
    const chest=at('chest',(full?.035:.006)*sit-(full?.012:0)*step+.010*stretch+sway,
      .077*sit+.065*step+.016*brace-.006*stretch+bounce,-.013*sit+.008*stretch+.012*step+lean);
    const neck=at('neck',(full?.053:.007)*sit-(full?.008:0)*step+sway+.009*bow,
      .109*sit+.070*step+.013*brace-.018*stretch-.009*bow+bounce,-.024*sit+.024*stretch+.009*bow+.006*step+lean);
    // Work across the paw over successive strokes, from the outside toes
    // towards the wrist. The muzzle returns before the wrist unrolls.
    const brush=bow*(1-2*MathUtils.smoothstep(t,5.45,6.83));
    const face=at('head',(full?.067:.012)*sit-(full?.006:0)*step+.017*bow+sway-.013*stretch+.003*dab+.003*brush,
      (full?.123:.094)*sit+.068*step+.011*brace-.042*stretch-.020*bow-.007*lick+.002*dab+bounce-.014*resting,
      (full?-.036:-.017)*sit+.022*bow+.045*stretch+.002*step+lean);
    const neckLength=bind.neck.length(),headLength=bind.head.length();
    const active=MathUtils.smoothstep(brace+stretch+sit+step+resting,0,.22);
    limit(face,chest,(neckLength+headLength)*.973,active);
    if(full)flex(chest,neck,face,neckLength,headLength,.92*active);
    else neck.lerp(chest.clone().lerp(face,neckLength/(neckLength+headLength)),active);
    place('chest',chest,spineAngle(.14*sit+.043*stretch-.027*step));
    place('neck',neck,spineAngle(.17*sit-.10*stretch-.13*bow));
    const view=rot(.19*stretch-.014*sit+.51*bow+.075*lick-.020*dab+.048*step-.052*notice+.105*resting,
      -.062*sit+.20*bow+.076*brush+heading*(.16*step+.27*notice),
      -.045*stretch-.084*bow-.045*dab+.021*sit+.024*lead-.070*notice*heading-.054*brush);
    place('head',face,view);
    model.localToWorld(motion.copy(face)).sub(model.localToWorld(origin.copy(rest.head)));
    // When interrupted she closes her mouth before putting her paw down.
    const tongueOut=s.tongue*MathUtils.smoothstep(w,.98,1);
    if(tongueOut>.018){
      tongue.visible=true;
      const spread=Math.sqrt(tongueOut);
      tongue.position.copy(lip).add(vec(.001-.001*dab,-.003*tongueOut,.002+.011*tongueOut));
      tongue.rotation.set(.26+.21*lick+.10*dab,.05-.15*brush,-.07);
      tongue.scale.set(.007*spread,.008*spread,.004+.011*tongueOut);
      bones.jaw.rotation.x+=.065*tongueOut;
    }
    for(const k of [1,-1]){
      const side=k===1?'L':'R',left=k===1;
      const upper='foreUpper'+side,lower='foreLower'+side,wrist='pastern'+side,paw='paw'+side;
      const progress=(left?s.left:s.right)*w,placed=(left?s.plantL:s.plantR)*w;
      const lift=(left?s.liftL:s.liftR)*w,extend=watching?0:(left?s.extendL:s.extendR)*w;
      const foot=rest[paw].clone().addScaledVector(travel,progress-moved);
      const seatX=full?(left?.081:.071):.006,seatZ=full?(left?-.044:-.018):-.037;
      foot.add(vec(seatX*placed-.014*extend+.006*k*lift,.027*lift,seatZ*placed+.044*extend));
      const elbow=at(lower,(left?.025:.071)*sit+sway-.012*stretch+(left?-.024:.022)*step,
        (left?.075:.069)*sit+(left?.064:.051)*step+.012*lift,
        (left?-.024:.003)*sit+.030*stretch+(left?.021:.034)*step);
      const heel=foot.clone().sub(bind[paw]).addScaledVector(up,.021*sit+.020*step+.008*lift);
      if(full&&left)heel.add(vec(-.016,.007,-.006).multiplyScalar(step));
      if(left&&raise){
        // Gather at the chest, then unfold toward the same point in the room
        // on both rigs. The wrist leads the paw on the way down.
        const target=face.clone().add(vec(.016,-.081,.101));
        target.lerp(vec(center.x-.33/scale,1.25/scale,center.z+1.14/scale),s.swat);
        foot.lerp(target,raise);
        heel.lerp(target.clone().add(vec(.013,-.025+.012*s.swat,-.034)),raise);
        elbow.add(vec(.016,.003+.039*s.swat,.041+.046*s.swat).multiplyScalar(raise));
      }
      if(left&&wash){
        // Keep the pad steady under the chin. The rolled wrist follows
        // through after the tongue has started to withdraw.
        const target=face.clone().add(lip.clone().applyQuaternion(view))
          .add(vec(.007-.006*dab-.005*brush,-.052+.009*lick,.011+.004*dab));
        foot.lerp(target,wash);
        heel.lerp(target.clone().add(vec(.021,-.023,-.022)),wash);
        elbow.add(vec(.025,.004,-.008).multiplyScalar(wash));
      }
      if(full){
        const shoulder=at(upper,(left?.047:.066)*sit+(left?-.041:-.010)*step+sway,
          .079*sit+.064*step+.015*brace-.003*stretch+bounce,
          -.019*sit+.020*stretch+.038*step+.014*k*lead);
        if(left)shoulder.add(vec(-.024*swat,.014*swat,.015*raise+.045*swat));
        const arm=bind[lower].length(),forearm=bind[wrist].length();
        limit(shoulder,heel,1.045*(arm+forearm));
        const axis=bind[lower].clone().add(bind[wrist]).normalize();
        const direction=heel.clone().sub(shoulder).normalize();
        const guide=bind[lower].clone().applyQuaternion(alignment.setFromUnitVectors(axis,direction));
        guide.lerp(vec(left?-.031:0,-.050,-.042),.85*step);
        flex(shoulder,elbow,heel,arm,forearm,.86,guide);
        elbow.y+=(left?.002:.004)*extend;
        link(upper,lower,shoulder,elbow);
      }else{
        // The example rig has no upper-arm joint, so keep its cuff directly
        // beneath the bib and bend the white sock around the wrist.
        elbow.copy(at(lower,.007*sit+sway,.043*sit+.044*step,.012*stretch+.007*step));
        if(left)elbow.lerp(foot.clone().add(vec(.007,-.063,-.062)),wash+.66*raise);
        heel.lerp(foot,.64*(sit+step));
        limit(elbow,heel,bind[wrist].length()*1.26);
      }
      link(lower,wrist,elbow,heel);
      link(wrist,paw,heel,foot);
      const curl=left?wash+.80*raise:0;
      place(paw,foot,rot(-.42*curl-.21*lift+(left?.125*dab:0),.18*curl-(left?.27*swat:0),-.25*curl+k*.055*lift));
      const thigh='hindUpper'+side,knee='hindLower'+side,ankle='hindPastern'+side,rearPaw='hindPaw'+side;
      const rear=left?s.backLeft:s.backRight,high=arc(rear)*w;
      const hind=rest[rearPaw].clone().addScaledVector(travel,rear*w-moved).addScaledVector(up,.024*high);
      const bend=at(knee,(left?.004:0)*hips,.026*hips+.018*arch+.010*high,(left?-.007:.002)*hips).add(pelvis);
      if(full){
        const hip=at(thigh,(left?-.005:-.006)*hips,rise,-.007*hips).add(pelvis);
        const hock=rest[ankle].clone().addScaledVector(travel,rear*w-moved);
        hock.add(vec((left?-.043:-.015)*hips,.021*hips+.019*arch+.017*high,(left?.011:0)*hips));
        limit(hock,hind,bind[rearPaw].length()*1.035,active);
        flex(hip,bend,hock,bind[knee].length(),bind[ankle].length(),.33*hips+.54*arch);
        link(thigh,knee,hip,bend,.30*hips);
        link(knee,ankle,bend,hock,.12*hips);
        link(ankle,rearPaw,hock,hind,.32*hips);
      }else{
        bend.lerp(hind.clone().add(vec(-.015*k,.06,-.059)),hips*.57);
        place(knee,bend);
      }
      place(rearPaw,hind,rot(-.18*high,k*.12*high,0));
    }
    // The tail root follows the pelvis. The bend dies out toward the seat
    // so a lifted rump never pulls the whole length clear of the cushion.
    let p=at(tail[0],0,rise,0).add(pelvis);
    for(let i=0;i<lengths.length;i++){
      const u=(i+1)/lengths.length,{length,yaw}=lengths[i];
      const tip=MathUtils.smoothstep(u,.54,1);
      const turn=yaw+.095*sit+(.19+.32*u)*step+.10*tip*Math.sin(2.55*t-4*u)*(sit+step+stretch);
      const ripple=tip*(.006+.005*Math.sin(3.43*t-3*u))*(sit+step+stretch);
      const target=rest[tail[i+1]].y+rise*(1-MathUtils.smoothstep(u,0,.73))+.009*hips*Math.sin(u*Math.PI)*(1-u)**2+ripple-.003*hips*tip;
      const dy=MathUtils.clamp(target-p.y,-.89*length,.89*length);
      const r=Math.sqrt(length*length-dy*dy);
      const next=vec(r*Math.sin(turn),dy,r*Math.cos(turn)).add(p);
      // The idle clip also curls the tip. Leave room for touch without
      // stacking two full tail lifts on top of one another.
      bones[tail[i]].quaternion.slerp(neutral,.64*active*w);
      link(tail[i],tail[i+1],p,next);
      p=next;
    }
    place(tail.at(-1),p,alignment);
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
  return {apply,motion};
}
