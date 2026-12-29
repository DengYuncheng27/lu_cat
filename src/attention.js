import {Vector3, Quaternion, Euler, MathUtils} from 'three';

const {damp,clamp,smoothstep}=MathUtils;

// Track in world space. The body can turn under the head as the hind feet
// catch up. A minimum sight distance prevents a sudden turn when the ball
// passes directly beneath the chin.
export function followBall({head,neck,earL,earR}){
  const point=new Vector3(),angles=new Euler(0,0,0,'YXZ');
  const headWorld=new Quaternion(),target=new Quaternion(),parent=new Quaternion();
  const correction=new Quaternion(),partial=new Quaternion();
  let yaw=0,pitch=0,weight=0,following=false;
  return (dt,play,look,awake)=>{
    const chasing=play?.chasing&&play.phase!=='stop';
    const release=play?.phase==='strike'?smoothstep(2.24-play.age,0,.84):1;
    const begin=chasing&&!following;
    following=chasing;
    weight=damp(weight,chasing?awake*release:0,chasing?9:12,dt);
    if(!play||weight<.001){weight=0;following=false;return}
    const {route,ball}=play;
    head.getWorldPosition(point);
    head.getWorldQuaternion(headWorld);
    angles.setFromQuaternion(headWorld,'YXZ');
    if(begin){yaw=angles.y;pitch=angles.x}
    const dx=ball.x-point.x,dz=ball.z-point.z;
    const azimuth=Math.atan2(dx,Math.max(.49,dz));
    const down=Math.atan2(point.y-.20-ball.height,Math.max(.52,Math.hypot(dx,dz)));
    // Her shoulders are still facing the toy as she pushes up, even if
    // the haunches are opening out from a diagonal sleeping position.
    const axis=route.yaw-.68*route.lift*smoothstep(route.cycle??0,0,1.39);
    const pan=axis+clamp((azimuth-axis)*.91,-.99,1.04);
    yaw+=clamp(damp(yaw,pan,10,dt)-yaw,-3.24*dt,3.24*dt);
    pitch+=clamp(damp(pitch,clamp(.84*down,.025,.77),8,dt)-pitch,-2.15*dt,2.15*dt);
    // A third of the correction goes into the neck. This lets the muzzle
    // travel on an arc as the remaining rotation settles at the skull.
    target.setFromEuler(angles.set(pitch,yaw,.43*angles.z-.045*(yaw-axis)));
    target.slerp(headWorld,1-weight);
    correction.copy(target).multiply(headWorld.invert());
    partial.identity().slerp(correction,.35);
    neck.parent.getWorldQuaternion(parent);
    partial.multiply(parent).premultiply(parent.invert());
    neck.quaternion.premultiply(partial);
    head.parent.getWorldQuaternion(parent);
    head.quaternion.copy(parent.invert().multiply(target));
    const ear=clamp(azimuth-axis,-1,1)*weight;
    earL.rotateY(ear*(ear>0?.21:.08));
    earR.rotateY(ear*(ear<0?.21:.08));
    look.weight=Math.max(look.weight,weight);
    look.x=MathUtils.lerp(look.x,.54*(azimuth-yaw)+.067*ear,weight);
    look.y=MathUtils.lerp(look.y,.54*(pitch-down)-.033,weight);
  };
}

// Resolve the fingertip against a plane just in front of the resting muzzle.
// Use one stable reference for all the motors so the eyes never chase their
// own movement. The hand can be interesting even before it touches the coat.
export function attention(model,quiet,motion=new Vector3()){
  const rest=model.localToWorld(new Vector3(0,.166,.051)),origin=rest.clone();
  const scale=model.getWorldScale(new Vector3()).x;
  const camDir=new Vector3(),screen=new Vector3(),up=new Vector3(),side=new Vector3(),look=new Vector3();
  let pointX=0,pointY=0,strength=0,arrived=-10;
  let azimuth=0,elevation=0,interest=0,pan=0,tilt=0,ears=0;
  const pose={pan:0,tilt:0,x:0,y:0,turnEar:0,weight:0};
  function frame(camera){
    origin.addVectors(rest,motion);
    camDir.copy(camera.position).sub(origin).normalize();
    azimuth=clamp(Math.atan2(camDir.x,Math.max(.15,camDir.z)),-1.1,1.1);
    elevation=clamp(Math.asin(camDir.y),-.51,.60);
  }
  function sample(pointer,camera,time){
    if(!pointer?.within||!camera){strength=0;return}
    const {x,y}=pointer;
    const range=camera.position.distanceTo(origin)/scale;
    const halfHeight=range*Math.tan(camera.fov*Math.PI/360);
    screen.copy(origin).project(camera);
    const tx=(2*x-1-screen.x)*halfHeight*camera.aspect;
    const ty=(1-2*y-screen.y)*halfHeight;
    side.setFromMatrixColumn(camera.matrixWorld,0);
    up.setFromMatrixColumn(camera.matrixWorld,1);
    look.copy(camDir).multiplyScalar(.067).addScaledVector(side,tx).addScaledVector(up,ty);
    const distance=Math.hypot(tx,ty);
    pointX=clamp(Math.atan2(look.x,Math.max(.085,look.z)),-.96,.96);
    pointY=clamp(Math.atan2(look.y-.012,.114),-.81,.68);
    const visible=smoothstep(camDir.z,-.4,.18);
    strength=visible*(1-smoothstep(distance,.093,.235))*(1-.55*smoothstep(pointer.speed||0,1.,4.));
    arrived=time;
  }
  function update(dt,time,call,nap,affection,comfort,lift){
    const engaged=affection.attention;
    const scale=(quiet?.43:1)*(1.-nap);
    const attention=strength*(1-smoothstep(time-arrived,.27,.87))*(1-.88*engaged);
    interest=damp(interest,Math.max(attention,call)*scale,attention>.01?10:4.9,dt);
    const available=scale*(1-.72*comfort)*(1.-.84*lift);
    const reach=available*(1.-.89*engaged);
    const focusX=pointX*attention*(1-call)+azimuth*call;
    const focusY=pointY*attention*(1-call)+elevation*call;
    // Eyes lead the ear on the near side, followed by the neck and chin.
    const yaw=focusX*reach;
    const pitch=focusY*reach;
    ears=damp(ears,.31*yaw,10,dt);
    pan=damp(pan,(.24+.23*call)*yaw,4.8,dt);
    tilt=damp(tilt,.21*pitch,4.3,dt);
    pose.pan=pan;
    pose.tilt=tilt;
    pose.turnEar=ears;
    pose.x=clamp(.37*yaw-pan*.31,-.231,.231);
    pose.y=clamp(.265*pitch-tilt*.42,-.178,.146);
    pose.weight=interest;
    return pose;
  }
  return {frame,sample,update,pose};
}
