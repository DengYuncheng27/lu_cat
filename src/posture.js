import {Vector3,Quaternion,Euler,Matrix4,MathUtils,Mesh,MeshStandardMaterial,SphereGeometry} from 'three';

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
  function landmark(along,side,height,x,pivot=0){
    // Make room to turn beside the pillows at the left end of the seat.
    const clearance=.04*MathUtils.smoothstep(-x,1.68,2.85);
    const shorten=along>0?pivot*(.029+.8*clearance):0;
    const widen=Math.sign(side)*pivot*.02;
    return vec(center.x,height,center.z).addScaledVector(forward,along+clearance-shorten).addScaledVector(across,side+widen);
  }
  function contact(j,name,along,side,height){
    const leg=j.feet[name];
    const c=Math.cos(j.yaw),s=Math.sin(j.yaw);
    function plant(frame){
      const x=(frame.x-j.x)/scale;
      return landmark(along,side,rest[name].y,frame.x,frame.pivot).sub(center).applyAxisAngle(up,frame.yaw-j.yaw)
        .add(center).add(vec(x*c,0,x*s));
    }
    const foot=plant(leg.from).lerp(plant(leg.to),leg.blend);
    foot.lerp(rest[name],1-leg.gather).addScaledVector(up,leg.height*height);
    return {foot,lift:leg.height,turn:MathUtils.lerp(leg.from.yaw,leg.to.yaw,leg.blend)-j.yaw};
  }
  function walk(j){
    const t=j.cycle*2*Math.PI,h=j.lift;
    const sway=.011*Math.sin(t-.31)*h,bob=-.006*Math.cos(2*t+.75)*h;
    const look=.88*j.steer+j.glance;
    const standing=(name,along,side,y)=>rest[name].clone().lerp(landmark(along,side,y,j.x),h);
    tuck?.(.91*h,h);
    if(full)place('root',standing('root',-.132,-.6*sway,.201-bob*.47),rot(0,-.11*j.steer*h,.31*sway));
    place('spine',standing('spine',-.045,-.18*sway,(full?.191:.182)+bob*.25),rot(0,-.05*h,0));
    place('chest',standing('chest',.071,sway,.188+bob),rot(0,(.11*j.steer-(full?0:.68))*h,-.45*sway));
    place('neck',standing('neck',.139,sway,.203+bob*.8),rot(0,(-.24+look*.47)*h,0));
    const head=standing('head',full?.193:.154,sway+.042*look,.253+bob*.54);
    place('head',head,rot(.108*h-.42*bob,-.68*h+look,-.056*look-.60*sway));
    // The idle clip still breathes under the walk. Include that motion in
    // the camera anchor, but keep it out of the planted forefeet.
    head.lerp(model.worldToLocal(bones.head.getWorldPosition(local)),h);
    motion.subVectors(head,rest.head).multiplyScalar(scale);
    for(const k of [1,-1]){
      const side=k===1?'L':'R';
      const upper='foreUpper'+side,lower='foreLower'+side,wrist='pastern'+side,paw='paw'+side;
      const {foot,lift,turn}=contact(j,paw,.134,k*.059,.034);
      const heel=foot.clone().sub(bind[paw].clone().applyAxisAngle(up,turn)).addScaledVector(up,.023*h);
      const shoulder=full?standing(upper,.093,.055*k+sway,.201+bob):null;
      const elbow=standing(lower,.061,.058*k+sway,.117+bob);
      elbow.lerp(heel.clone().addScaledVector(up,.07).addScaledVector(forward,-.041),.38*h);
      if(full){
        const length=elbow.distanceTo(heel);
        if(length<bind[wrist].length()*.89){
          elbow.sub(heel).setLength(bind[wrist].length()*.89).add(heel);
        }
        link(upper,lower,shoulder,elbow);
      }else{
        heel.lerp(foot,.92*h);
        elbow.lerp(foot.clone().addScaledVector(up,.092).addScaledVector(forward,-.035),h*.72);
      }
      link(lower,wrist,elbow,heel);
      link(wrist,paw,heel,foot);
      place(paw,foot,rot(-.23*lift,turn-(full?(k>0?.23:.51):.68)*j.feet[paw].gather,0));
      model.localToWorld(local.copy(foot));
      bones[paw].position.lerp(bones[wrist].worldToLocal(local),h);
      const thigh='hindUpper'+side,knee='hindLower'+side,ankle='hindPastern'+side,back='hindPaw'+side;
      const rear=contact(j,back,-.104,.063*k,.031);
      if(full){
        const hip=standing(thigh,-.133,.049*k-.7*sway,.215-bob*.47);
        const bend=standing(knee,-.093,.067*k-sway,.145-bob);
        const hock=standing(ankle,-.147,.065*k,.083);
        hock.lerp(rear.foot.clone().addScaledVector(up,.074).addScaledVector(forward,-.025),.48*h);
        hock.sub(rear.foot).setLength(bind[back].length()*(1-.16*h)).add(rear.foot);
        bend.addScaledVector(forward,.34*h*forward.dot(rear.foot.clone().sub(hip)));
        bend.addScaledVector(up,rear.lift*.019);
        link(thigh,knee,hip,bend,.66*h);
        link(knee,ankle,bend,hock,.19*h);
        link(ankle,back,hock,rear.foot);
      }else{
        const bend=standing(knee,-.058,.071*k-sway,.114-bob);
        bend.lerp(rear.foot.clone().addScaledVector(up,.060).addScaledVector(forward,-.025),h);
        place(knee,bend,rot(0,-.68*h,0));
      }
      place(back,rear.foot,rot(-.2*rear.lift,rear.turn+(full?(k>0?.57:1.14):-.68)*j.feet[back].gather,0));
    }
    let p=standing(tail[0],-.166,-.65*sway,full?.198:.173);
    const spring=MathUtils.smoothstep(-j.x,1.38,2.64)*MathUtils.smoothstep(j.yaw,.08,.55)*
      (1-MathUtils.smoothstep(j.yaw,.85,1.6));
    for(let i=0;i<lengths.length;i++){
      const u=i/lengths.length,{length,yaw,pitch}=lengths[i];
      const turn=MathUtils.lerp(yaw,2.23+.39*Math.sin(t*.4-3*u)*u,
        MathUtils.smoothstep(h,.43*u,.65+.35*u));
      const curl=.13+1.5*MathUtils.smoothstep(u,0,.47)+2.46*MathUtils.smoothstep(u,.39,.94)
        +(.62*spring+(full?0:.42))*MathUtils.smoothstep(u,.15,.62);
      const angle=MathUtils.lerp(pitch,curl+.87*spring*(1-u)**3+.08*Math.cos(t*.45-2*u),h);
      const r=length*Math.cos(angle),next=vec(r*Math.sin(turn),length*Math.sin(angle),r*Math.cos(turn)).add(p);
      link(tail[i],tail[i+1],p,next);
      p=next;
    }
    place(tail.at(-1),p,alignment);
  }
  function apply(life,heading=0,journey){
    const {pose:s,weight:w,progress:t}=life;
    tongue.visible=false;
    motion.set(0,0,0);
    if(journey?.active){walk(journey);return}
    tuck?.(w*(s.sit+.85*s.stand),0,(s.raise||0)*w);
    if(!w)return;
    const stretch=s.stretch*w,sit=s.sit*w,wash=s.wash*w,bow=s.bow*w;
    const step=s.stand*w,lick=s.lick*w,reach=s.forward*w,notice=s.notice*w,resting=s.rest*w;
    const lead=(s.left-s.right)*step;
    const shift=(s.liftR-s.liftL)*w;
    const raise=(s.raise||0)*w,swat=(s.swat||0)*w;
    const sway=.008*lead-.009*wash+.009*shift-.014*raise;
    const travel=vec(.018+.060*heading,0,.087);
    offset.copy(travel).multiplyScalar(reach);
    const stride=arc(s.left)+arc(s.right);
    const rise=.071*step+.023*stretch+.004*sit;
    const pelvis=vec(-.048-.046*heading,0,-.058).multiplyScalar(full?reach:0);
    if(full)place('root',at('root',0,rise,0).add(pelvis));
    place('spine',at('spine',.008*sit+sway*.38,rise+.019*sit,0).addScaledVector(pelvis,.53),spineAngle(.17*sit-.075*stretch));
    place('chest',at('chest',.050*sit+.011*step+sway,.084*sit+.085*step+.002*stretch-.006*stride*step,-.006*sit+.012*stretch+.019*step),
      spineAngle(.09*sit-.02*stretch-.035*step));
    place('neck',at('neck',.070*sit+.017*step+sway+.010*bow,.119*sit+.079*step-.023*stretch-.008*bow,-.030*sit+.031*stretch+.007*bow+.008*step),
      spineAngle(.11*sit-.12*stretch));
    const face=at('head',.088*sit+.018*step+.020*bow+sway-.013*stretch,
      .139*sit+.080*step-.039*stretch-.021*bow-.008*lick-.007*stride*step-.012*resting,
      -.038*sit+.057*stretch+.017*bow+.021*step+.008*resting);
    const view=rot(.21*stretch-.036*sit+.52*bow+.092*lick+.056*step-.067*notice+.112*resting,
      -.085*sit+.205*bow+heading*(.16*step+.31*notice),
      -.053*stretch-.095*bow+.031*sit+.03*lead-.093*notice*heading);
    place('head',face,view);
    model.localToWorld(motion.copy(face)).sub(model.localToWorld(origin.copy(rest.head)));
    // When interrupted she closes her mouth before putting her paw down.
    const tongueOut=s.tongue*MathUtils.smoothstep(w,.98,1);
    if(tongueOut>.018){
      tongue.visible=true;
      tongue.position.copy(lip).add(vec(.001,-.005*tongueOut,.003+.009*tongueOut));
      tongue.rotation.set(.43+.29*lick,.05,-.07);
      tongue.scale.set(.007*tongueOut,.008*tongueOut,.004+.011*tongueOut);
      bones.jaw.rotation.x+=.065*tongueOut;
    }
    for(const k of [1,-1]){
      const side=k===1?'L':'R',left=k===1;
      const upper='foreUpper'+side,lower='foreLower'+side,wrist='pastern'+side,paw='paw'+side;
      const progress=left?s.left:s.right,plant=left?s.plantL:s.plantR;
      const lift=(left?s.liftL:s.liftR)*w;
      const foot=rest[paw].clone().addScaledVector(travel,progress*w);
      const placed=plant*w;
      foot.add(vec((left?.090:.084)*placed-.018*stretch+(left?.032:.017)*progress*w,
        .029*lift,(left?-.050:-.022)*placed+.049*stretch+(left?-.028:.008)*progress*w));
      const elbow=at(lower,(left?.027:.080)*sit+sway-.012*stretch+(left?-.030:.018)*step,
        (left?.085:.077)*sit+(left?.077:.062)*step+.012*lift+.001*stretch,
        (left?-.026:.003)*sit+.035*stretch+(left?.032:.050)*step);
      const heel=foot.clone().sub(bind[paw]).addScaledVector(up,.024*sit+.021*step+.001*stretch);
      if(left&&raise){
        // Load the far shoulder, gather this paw, then extend it in an arc.
        const reach=face.clone().add(vec(.018-.044*swat,-.09+.069*swat,.121+.079*swat));
        foot.lerp(reach,raise);
        heel.lerp(reach.clone().add(vec(.017,-.021+.012*swat,-.033)),raise);
        elbow.add(vec(.018,.006+.02*swat,.046+.031*swat).multiplyScalar(raise));
      }
      if(full){
        const shoulder=at(upper,(left?.058:.075)*sit+(left?.003:.018)*step+sway,
          .085*sit+.076*step-.012*stretch-.006*stride*step,-.019*sit+.024*stretch+(left?.012:.023)*step);
        if(left){
          const target=face.clone().add(lip.clone().applyQuaternion(view)).add(vec(.008,-.030+.004*lick,.012));
          foot.lerp(target,wash);
          heel.lerp(target.clone().add(vec(.025,-.023,-.022)),wash);
          elbow.add(vec(.033,.001,-.015).multiplyScalar(wash));
        }
        link(upper,lower,shoulder,elbow);
      }else{
        elbow.y-=.032*sit;
        elbow.z+=.025*sit;
        elbow.x+=.025*k*sit;
        if(left){
          foot.lerp(face.clone().add(lip.clone().applyQuaternion(view)).add(vec(.006,-.033,.009)),wash);
          heel.lerp(foot.clone().add(vec(.008,-.015,-.013)),wash);
          elbow.lerp(foot.clone().add(vec(.010,-.062,-.063)),wash);
        }
      }
      link(lower,wrist,elbow,heel);
      link(wrist,paw,heel,foot);
      const curl=left?wash+.78*raise:0;
      place(paw,foot,rot(-.42*curl-.22*lift,.18*curl-(left?.27*swat:0),-.28*curl+k*.058*lift));
      const thigh='hindUpper'+side,knee='hindLower'+side,ankle='hindPastern'+side,back='hindPaw'+side;
      const rear=left?s.backLeft:s.backRight,high=arc(rear)*w;
      const hind=rest[back].clone().addScaledVector(up,.026*high);
      const bend=at(knee,0,.041*step+.008*stretch+.008*high,.012*step).add(pelvis);
      if(full){
        hind.addScaledVector(vec(.014*heading-(left?.017:.029),0,left?-.009:.072),rear*w);
        if(!left)bend.addScaledVector(vec(-.003,-.005,.015),step);
        const hip=at(thigh,(left?.021:-.009)*step,rise,left?0:.007*step).add(pelvis);
        const hock=at(ankle,(left?.006:-.010)*step,.054*step+.012*high,(left?-.043:.046)*step).add(pelvis);
        link(thigh,knee,hip,bend);
        link(knee,ankle,bend,hock);
        link(ankle,back,hock,hind);
      }else{
        hind.addScaledVector(travel,rear*w);
        bend.lerp(hind.clone().add(vec(-.015*k,.044,-.026)),step);
        place(knee,bend);
      }
      place(back,hind,rot(-.20*high,full?(left?.57:1.26)*rear*w:0,0));
    }
    // Unwind the tail from the hips outwards without shortening the tip.
    let p=at(tail[0],0,rise,0).add(pelvis);
    for(let i=0;i<lengths.length;i++){
      const u=i/lengths.length,{length,yaw,pitch}=lengths[i];
      const turn=yaw+.21*sit+(.32+.94*u+.10*Math.sin(3*t-4*u))*step;
      const angle=pitch+(-.083+.58*u*u)*step+.07*stretch*u*(1+Math.sin(t*5));
      const r=length*Math.cos(angle);
      const next=vec(r*Math.sin(turn),length*Math.sin(angle),r*Math.cos(turn)).add(p);
      link(tail[i],tail[i+1],p,next);
      p=next;
    }
    place(tail.at(-1),p,alignment);
  }
  return {apply,motion};
}
