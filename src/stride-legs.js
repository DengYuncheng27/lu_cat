import {MathUtils,Quaternion,Vector3} from 'three';

// The sleeping rig folds its feet flat under the body. The paw centres stay
// on the planned footprints while wrists and hocks roll up over them.
export function createLegs({bones,bind,rest,full,model,link,place,contact,forward,up}){
  const {clamp,lerp}=MathUtils;
  const across=new Vector3(forward.z,0,-forward.x);
  const axis=new Vector3(),pole=new Vector3(),local=new Vector3();
  const rotation=new Quaternion(),tilt=new Quaternion();
  function orient(yaw,pitch=0,turn=0){
    axis.copy(across).applyAxisAngle(up,turn);
    tilt.setFromAxisAngle(axis,pitch);
    return rotation.setFromAxisAngle(up,yaw).premultiply(tilt);
  }
  // Move the plane of flexion from the authored fold to the plane of the
  // stride. The elbow points back and the stifle points forward. Interpolating
  // the lengths only during rise/settle avoids stretching the planted leg.
  function hinge(root,joint,end,upperLength,lowerLength,direction){
    const upper=rest[root].distanceTo(rest[joint]),lower=rest[end].distanceTo(rest[joint]);
    const folded=rest[joint].clone().sub(rest[root]);
    axis.subVectors(rest[end],rest[root]).normalize();
    folded.addScaledVector(axis,-axis.dot(folded)).normalize();
    const upright=forward.clone().multiplyScalar(direction);
    return (base,tip,h)=>{
      const a=lerp(upper,upperLength,h),b=lerp(lower,lowerLength,h);
      axis.subVectors(tip,base);
      const reach=Math.max(.0001,axis.length());
      axis.divideScalar(reach);
      // Ease the shoulder or hip into a long reach before the limb locks.
      const excess=Math.max(0,reach-a-b+.018);
      const slide=h*(excess<.018?excess*excess/.036:excess-.009);
      base.addScaledVector(axis,slide);
      const d=Math.max(.0001,reach-slide);
      const along=(d*d+a*a-b*b)/(2*d);
      const width=Math.sqrt(Math.max(0,a*a-along*along));
      pole.lerpVectors(folded,upright,h);
      pole.addScaledVector(axis,-axis.dot(pole)).normalize();
      return base.clone().addScaledVector(axis,along).addScaledVector(pole,width);
    };
  }
  // Keep the carpus and hock closer to the trunk on the outside of a turn.
  function roll(name,foot,turn,angle,length,h,socket,gather){
    const inward=clamp(local.subVectors(socket,foot).dot(across)*.36/length,-.46,.46);
    axis.copy(forward).applyAxisAngle(up,turn*.32)
      .multiplyScalar(-Math.sin(angle)).addScaledVector(up,Math.cos(angle)).addScaledVector(across,inward).normalize();
    const offset=bind[name].clone().negate().normalize().lerp(axis,.55*h+.45*gather);
    return offset.setLength(lerp(bind[name].length(),length,h)).add(foot);
  }
  const sides=[1,-1].map(k=>{
    const side=k===1?'L':'R';
    const upper='foreUpper'+side,lower='foreLower'+side,wrist='pastern'+side,paw='paw'+side;
    const thigh='hindUpper'+side,knee='hindLower'+side,ankle='hindPastern'+side,back='hindPaw'+side;
    const fore=full&&hinge(upper,lower,wrist,k>0?.082:.080,k>0?.096:.094,-1);
    const hind=full&&hinge(thigh,knee,ankle,.084,.083,1);
    return {k,upper,lower,wrist,paw,thigh,knee,ankle,back,fore,hind};
  });
  return ({j,h,sway,bob,hipSway,standing,frontShift,rearShift})=>{
    for(const {k,upper,lower,wrist,paw,thigh,knee,ankle,back,fore,hind} of sides){
      const {foot,lift,turn}=contact(j,paw,.134,k*.063,.026);
      let elbow,heel;
      if(full){
        const shoulder=standing(upper,.097,(k>0?.065:-.047)+sway,(k>0?.206:.211)+bob+frontShift);
        const reach=clamp(axis.subVectors(foot,shoulder).dot(forward)-.036,-.08,.08);
        // A cat's scapula glides across the ribs as the leg swings through.
        shoulder.addScaledVector(across,.09*h*axis.dot(across))
          .addScaledVector(forward,.42*reach*h).addScaledVector(up,.004*lift*h);
        heel=roll(paw,foot,turn,.72+3.8*reach-.15*lift,k>0?.042:.039,h,shoulder,j.feet[paw].gather);
        elbow=fore(shoulder,heel,h);
        link(upper,lower,shoulder,elbow,.10*h);
      }else{
        // The public cat has a single rounded forearm and no shoulder joint.
        heel=foot.clone().sub(bind[paw].clone().applyAxisAngle(up,turn)).addScaledVector(up,.023*h);
        elbow=standing(lower,.061,.058*k+sway,.117+bob+frontShift);
        elbow.lerp(heel.clone().addScaledVector(up,.07).addScaledVector(forward,-.041),.38*h);
        heel.lerp(foot,.35*h);
        elbow.lerp(foot.clone().addScaledVector(up,.092).addScaledVector(forward,-.035),h*.72);
      }
      link(lower,wrist,elbow,heel);
      link(wrist,paw,heel,foot);
      const frontYaw=turn-(full?(k>0?.23:.51):.68)*j.feet[paw].gather;
      place(paw,foot,orient(frontYaw,lift*(.27-.40*j.feet[paw].blend),turn));
      // Remove the breathing clip's residual translation in the wrist frame.
      model.localToWorld(local.copy(foot));
      bones[paw].position.lerp(bones[wrist].worldToLocal(local),h);

      const rear=contact(j,back,-.104,.066*k,.024);
      if(full){
        const hip=standing(thigh,-.132,(k>0?.059:-.049)+hipSway,.215+rearShift);
        const reach=clamp(axis.subVectors(rear.foot,hip).dot(forward)-.029,-.08,.08);
        hip.addScaledVector(forward,.14*reach*h).addScaledVector(across,.11*h*axis.dot(across));
        const hock=roll(back,rear.foot,rear.turn,.36+4.8*reach+.13*rear.lift,.085,h,hip,j.feet[back].gather);
        const bend=hind(hip,hock,h);
        link(thigh,knee,hip,bend,.62*h);
        link(knee,ankle,bend,hock,.19*h);
        link(ankle,back,hock,rear.foot);
      }else{
        const bend=standing(knee,-.058,.071*k+hipSway,.114+rearShift);
        bend.lerp(rear.foot.clone().addScaledVector(up,.060).addScaledVector(forward,-.025),h);
        place(knee,bend,orient(-.68*h));
      }
      const rearYaw=rear.turn+(full?(k>0?.57:.49):-.68)*j.feet[back].gather;
      place(back,rear.foot,orient(rearYaw,rear.lift*(.19-.27*j.feet[back].blend),rear.turn));
    }
  };
}
