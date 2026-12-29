import {MathUtils,Quaternion,Vector3} from 'three';

// The sleeping rig folds its feet flat under the body. The paw centres stay
// on the planned footprints while wrists and hocks roll up over them.
export function createLegs({bones,bind,full,model,link,place,contact,forward,up,fore,hind}){
  const across=new Vector3(forward.z,0,-forward.x);
  const axis=new Vector3(),local=new Vector3();
  const rotation=new Quaternion(),tilt=new Quaternion(),neutral=new Quaternion();
  function orient(yaw,pitch=0,turn=0){
    axis.copy(across).applyAxisAngle(up,turn);
    tilt.setFromAxisAngle(axis,pitch);
    return rotation.setFromAxisAngle(up,yaw).premultiply(tilt);
  }
  const sides=[1,-1].map(k=>{
    const side=k===1?'L':'R';
    const upper='foreUpper'+side,lower='foreLower'+side,wrist='pastern'+side,paw='paw'+side;
    const thigh='hindUpper'+side,knee='hindLower'+side,ankle='hindPastern'+side,back='hindPaw'+side;
    return {k,upper,lower,wrist,paw,thigh,knee,ankle,back,side};
  });
  return ({j,h,sway,bob,hipSway,standing,shoulderRoll,hipRoll,frontShift,rearShift})=>{
    // On the first and final steps the metacarpus is still folded against
    // the cushion. Give the toes room to curl only after the chest rises.
    const roll=MathUtils.smoothstep(h,.13,.79);
    for(const {k,upper,lower,wrist,paw,thigh,knee,ankle,back,side} of sides){
      const {foot,lift,turn}=contact(j,paw,.134,k*.063,.026);
      let elbow,heel;
      if(full){
        const shoulder=standing(upper,.097,(k>0?.065:-.047)+sway,(k>0?.206:.211)+bob+frontShift+k*shoulderRoll);
        const arm=fore.walk(k,{j,h,shoulder,foot,lift,turn});
        heel=arm.wrist;
        place(upper,arm.shoulder,rotation.slerpQuaternions(arm.upperRotation,neutral,.10*h));
        place(lower,arm.elbow,arm.forearmRotation);
      }else{
        // The public cat has a single rounded forearm and no shoulder joint.
        heel=foot.clone().sub(bind[paw].clone().applyAxisAngle(up,turn)).addScaledVector(up,.023*h);
        elbow=standing(lower,.061,.058*k+sway,.117+bob+frontShift);
        elbow.lerp(heel.clone().addScaledVector(up,.07).addScaledVector(forward,-.041),.38*h);
        heel.lerp(foot,.35*h);
        elbow.lerp(foot.clone().addScaledVector(up,.092).addScaledVector(forward,-.035),h*.72);
        link(lower,wrist,elbow,heel);
      }
      link(wrist,paw,heel,foot);
      const frontYaw=turn-(full?(k>0?.23:.51):.68)*j.feet[paw].gather;
      place(paw,foot,orient(frontYaw,(full?1.06*roll:.5)*j.feet[paw].curl,turn));
      // Remove the breathing clip's residual translation in the wrist frame.
      model.localToWorld(local.copy(foot));
      bones[paw].position.lerp(bones[wrist].worldToLocal(local),h);

      // Low gathering steps leave room under the folded haunch.
      // On an open stride lift the pad before it travels forwards.
      const step=j.feet[back];
      const pivot=Math.min(1,Math.abs(step.from.yaw-step.to.yaw));
      const clearance=.012+(.012-.004*pivot)*roll;
      const walking=j.cycle>0&&j.remaining>0;
      const liftPad=walking?.008*(1-step.height):0;
      const rear=contact(j,back,-.104,.066*k,full?clearance+liftPad:.024);
      if(full){
        const hip=standing(thigh,-.132,(k>0?.059:-.049)+hipSway,.226+rearShift+k*hipRoll);
        const reach=.094*Math.tanh((axis.subVectors(rear.foot,hip).dot(forward)-.029)/.094);
        hip.addScaledVector(forward,.14*reach*h).addScaledVector(across,.11*h*axis.dot(across));
        const leg=hind[side]({hip,toes:rear.foot,weight:h,turn:rear.turn,lift:rear.lift,phase:step.blend,stride:step.gather});
        place(thigh,leg.hip,leg.thighRotation);
        place(knee,leg.stifle,leg.shinRotation);
        place(ankle,leg.hock,leg.pasternRotation);
      }else{
        const bend=standing(knee,-.058,.071*k+hipSway,.114+rearShift);
        bend.lerp(rear.foot.clone().addScaledVector(up,.060).addScaledVector(forward,-.025),h);
        place(knee,bend,orient(-.68*h));
      }
      const rearYaw=rear.turn+(full?(k>0?.57:.49):-.68)*step.gather;
      const curl=.62*step.curl+(walking?0:.16*step.height*step.push);
      const pitch=full?roll*(clearance/.024)*curl:.4*step.curl;
      place(back,rear.foot,orient(rearYaw,pitch,rear.turn));
    }
  };
}
