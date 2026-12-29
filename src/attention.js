import {Vector3, MathUtils} from 'three';

const {damp,clamp,smoothstep}=MathUtils;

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
