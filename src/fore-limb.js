import {MathUtils,Quaternion,Vector3} from 'three';

const {clamp,lerp}=MathUtils;
const up=new Vector3(0,1,0),front=new Vector3(0,0,1);
const vec=()=>new Vector3();
const bladeLength=Math.hypot(.059,.021),restAngle=Math.atan2(.021,.059);

// Shoulder girdle and foreleg in model metres. The paw is an input, never a
// result of IK. L/R expose stable, reusable points for the skin, with rotation
// deltas relative to their folded bind pose.
export function createForeLimb({rest,forward}){
  const resting=forward.clone().lerp(front,.55).normalize();
  const axis=vec(),pole=vec(),dir=vec(),side=vec(),delta=vec(),roll=vec();
  function limb(k){
    const suffix=k>0?'L':'R';
    const shoulder=rest['foreUpper'+suffix],elbow=rest['foreLower'+suffix];
    const wrist=rest['pastern'+suffix],paw='paw'+suffix;
    const arm=elbow.clone().sub(shoulder),fore=wrist.clone().sub(elbow);
    const hand=wrist.clone().sub(rest[paw]);
    const a=arm.length(),b=fore.length();
    axis.subVectors(wrist,shoulder).normalize();
    const fold=arm.clone().addScaledVector(axis,-arm.dot(axis)).normalize();
    const blade=up.clone().multiplyScalar(.059).addScaledVector(resting,-.021)
      .addScaledVector(vec().crossVectors(up,resting),-.011*k).normalize();
    const bind={shoulder,elbow,wrist,paw,a,b,fold,arm:arm.normalize(),
      fore:fore.normalize(),hand,blade};
    return {k,bind,shoulder:vec(),elbow:vec(),wrist:vec(),blade:vec(),
      deltoid:vec(),triceps:vec(),forearm:vec(),load:0,
      bladeRotation:new Quaternion(),upperRotation:new Quaternion(),forearmRotation:new Quaternion()};
  }
  const L=limb(1),R=limb(-1);
  function frame(facing,amount=1,turn=0){
    dir.copy(resting).lerp(facing,amount).normalize().applyAxisAngle(up,turn);
    side.set(dir.z,0,-dir.x);
  }
  function skin(s,angle,load,abduct=0){
    const {k,bind,shoulder,elbow,wrist}=s;
    // The broad vertebral border rides closer to the spine than the socket.
    axis.copy(up).multiplyScalar(Math.cos(angle)).addScaledVector(dir,-Math.sin(angle))
      .multiplyScalar(bladeLength).addScaledVector(side,-k*(.011+abduct));
    s.blade.copy(shoulder).add(axis);
    s.bladeRotation.setFromUnitVectors(bind.blade,axis.normalize());
    s.upperRotation.setFromUnitVectors(bind.arm,axis.subVectors(elbow,shoulder).normalize());
    s.forearmRotation.setFromUnitVectors(bind.fore,axis.subVectors(wrist,elbow).normalize());
    s.load=s.extension=load;
    s.deltoid.lerpVectors(shoulder,elbow,.22).addScaledVector(side,k*(.002*load+abduct*.35));
    s.triceps.lerpVectors(shoulder,elbow,.57).addScaledVector(dir,-.0035*load)
      .addScaledVector(side,k*.002*load);
    s.forearm.lerpVectors(elbow,wrist,.34).addScaledVector(side,k*.0016*load);
    return s;
  }
  function follow(k,{shoulder,elbow,wrist,load=0}){
    const s=k>0?L:R;
    frame(resting);
    s.shoulder.copy(shoulder);
    s.elbow.copy(elbow);
    s.wrist.copy(wrist);
    return skin(s,restAngle,clamp(load,0,1));
  }
  function reset(){
    for(const s of [L,R])follow(s.k,s.bind);
  }
  reset();

  // A rearward elbow pole gradually unfolds from the asymmetric sleeping
  // pose. Give the scapular sling some travel before the elbow locks, instead
  // of scaling a bone or dragging the toes across the cushion.
  function elbowIK(s,rise,abduct){
    const {bind,shoulder,elbow,wrist,k}=s;
    const a=lerp(bind.a,.082,rise),b=lerp(bind.b,.094,rise);
    axis.subVectors(wrist,shoulder);
    const d=axis.length();
    if(d<1e-7)axis.set(0,-1,0);
    else axis.divideScalar(d);
    const excess=Math.max(0,d-a-b+.012);
    const slide=excess<.016?excess*excess/.032:excess-.008;
    const reach=Math.max(Math.abs(a-b)+.003,d-slide);
    shoulder.addScaledVector(axis,d-reach);
    // The elbow flexes in the sagittal plane. A projected backward vector
    // reverses when the raised wrist crosses shoulder height during a swat.
    pole.crossVectors(side,axis).addScaledVector(side,k*(.095+abduct));
    pole.lerp(bind.fold,1-rise).addScaledVector(axis,-pole.dot(axis));
    if(pole.lengthSq()<1e-10){
      // A sideways reach can put the wrist exactly on the flexion axis.
      pole.copy(Math.abs(axis.y)<.9?up:dir).negate().addScaledVector(axis,-pole.dot(axis));
    }
    pole.normalize();
    const along=(reach*reach+a*a-b*b)/(2*reach);
    const width=Math.sqrt(Math.max(0,a*a-along*along));
    elbow.copy(shoulder).addScaledVector(axis,along).addScaledVector(pole,width);
  }
  function carpus(s,foot,tilt,length){
    const inward=clamp(delta.subVectors(s.shoulder,foot).dot(side)*.35/length,-.44,.44);
    roll.copy(dir).multiplyScalar(-Math.sin(tilt)).addScaledVector(up,Math.cos(tilt))
      .addScaledVector(side,inward).setLength(length);
  }
  function walk(k,{j,h,shoulder,foot,lift,turn}){
    const s=k>0?L:R,leg=j.feet[s.bind.paw];
    frame(forward,h,turn*.32*h);
    delta.subVectors(foot,shoulder);
    const reach=Math.tanh((delta.dot(dir)-.036)/.071);
    const travel=h*leg.gather;
    // Rahmati et al., J Physiol, doi:10.1113/JP287448, supplement 4.
    // In CL12 the dorsal marker glides ~8 mm fore/aft while the shoulder
    // marker covers 34-44 mm. Scale the arc to the shorter cushion stride.
    const early=lift*(1-leg.blend),swing=.28*reach+.17*early;
    const base=lerp(restAngle,.203,h),angle=base+swing*travel;
    const load=h*(1-lift)**2*(1-.46*reach*reach);
    const glide=.0048*reach*travel;
    const protract=bladeLength*(Math.sin(angle)-Math.sin(base));
    const outward=.004*lift;
    const {push=0,press=0,curl=0}=leg;
    // Yield into the braking paw, then extend over it as the torso passes.
    // The shoulder centres sit a little ahead of the rib landmarks.
    const yieldHeight=travel*(.004*reach+.006*push-.004*press);
    s.shoulder.copy(shoulder).addScaledVector(dir,.010*h+glide+protract+.006*push*travel)
      .addScaledVector(side,.10*h*delta.dot(side)+k*outward)
      .addScaledVector(up,.004*load-.004*lift-.006*h+yieldHeight);
    // The wrist trails at toe-off, folds forward of the paw in early swing
    // and opens again before contact. Preserve the actual metacarpal length.
    const length=lerp(s.bind.hand.length(),.040,h);
    carpus(s,foot,.255+.46*reach-.61*curl*h-.105*press*travel,length);
    s.wrist.copy(s.bind.hand).lerp(roll,.55*h+.45*leg.gather).setLength(length).add(foot);
    elbowIK(s,h,.10*lift);
    skin(s,angle,load,outward);
    // The long head of the triceps starts working in late swing, before
    // ground reaction force builds. Do not use its tension as paw contact.
    const braking=MathUtils.smoothstep(leg.blend,.54,.95)*lift;
    s.extension=clamp(load+.68*travel*braking,0,1);
    return s;
  }
  function pose(k,{shoulder,elbow,wrist,foot,sit=0,step=0,stretch=0,extend=0,
    lift=0,raise=0,wash=0,swat=0}){
    const s=k>0?L:R,rise=clamp(sit+step,0,1);
    const curl=k>0?Math.max(raise,wash):0;
    const lifted=Math.max(curl,lift);
    frame(front,.85*rise);
    // A reaching foreleg protracts first. The contralateral arm supports
    // the chest; the folded wrist at the muzzle keeps its authored target.
    const reach=Math.tanh((delta.subVectors(foot,shoulder).dot(dir)-.072)/.065);
    const angle=restAngle-.105*rise+.16*extend+.095*stretch+.13*lift+.20*curl;
    const load=(1-lifted)**2*clamp(.89*rise+.65*extend+.17*stretch,0,1);
    const outward=.004*lifted;
    s.shoulder.copy(shoulder).addScaledVector(dir,.011*extend+.005*lift+.007*reach*rise*(1-curl))
      .addScaledVector(side,k*outward-(k>0?.008:.003)*step).addScaledVector(up,.004*load-.004*lift);
    carpus(s,foot,.63+.40*reach-.35*lift,.040);
    s.wrist.subVectors(wrist,foot).lerp(roll,.86*rise*(1-curl))
      .setLength(lerp(s.bind.hand.length(),.040,rise)).add(foot);
    if(extend){
      // Reach with a low wrist before dropping the sternum between the paws.
      carpus(s,foot,1.27,.040);
      s.wrist.sub(foot).lerp(roll,extend).setLength(lerp(s.bind.hand.length(),.040,Math.max(rise,extend))).add(foot);
    }
    const unfold=Math.max(rise,extend),abduct=.14*lift+.38*curl-(k>0?.21*swat+.15*step:0);
    elbowIK(s,unfold,abduct);
    // A low, half-retracted paw can put the elbow through the cushion.
    // Yield at the scapula, then solve again with both link lengths intact.
    const depth=Math.min(.030,s.bind.elbow.y)-s.elbow.y;
    if(depth>0){
      s.shoulder.y+=depth*depth/(depth+.001);
      elbowIK(s,unfold,abduct);
    }
    shoulder.copy(s.shoulder);
    elbow.copy(s.elbow);
    wrist.copy(s.wrist);
    return skin(s,angle,load,outward);
  }
  return {L,R,reset,walk,pose,follow};
}
