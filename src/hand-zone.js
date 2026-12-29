import {MathUtils, Plane, Raycaster, Vector2, Vector3} from 'three';

const clamp=MathUtils.clamp;
const facialParts=new Set(['head','nose','chin','cheekL','cheekR']);

// The reach zone is anchored to the resting muzzle, so that leaning into an
// offered hand never drags the target along with the head that is pursuing it.
export function createHandZone(canvas,camera,model,profile,hit,head,motion) {
  const t=profile.targets;
  if(!t?.cheekL||!t.cheekR||!t.nose)return {probe:()=>null,restPoint:()=>null};
  const world=point=>model.localToWorld(new Vector3(...point));
  const left=world(t.cheekL),right=world(t.cheekR),nose=world(t.nose);
  const center=left.clone().lerp(right,.5).lerp(nose,.38);
  const width=left.distanceTo(right)*.50;
  const headCenter=head?.worldToLocal(center.clone());
  const headLeft=head?.worldToLocal(left.clone()),headRight=head?.worldToLocal(right.clone());
  const headRadius=headLeft?headLeft.distanceTo(headRight)*.50:1;
  const cheekAxis=headLeft?.sub(headRight).normalize(),surfacePoint=new Vector3();
  const forward=new Vector3(...(profile.forward||[0,0,1])).transformDirection(model.matrixWorld);
  const up=new Vector3(0,1,0),lateral=up.clone().cross(forward).normalize();
  const direction=new Vector3(),ray=new Raycaster(),ndc=new Vector2(),plane=new Plane();
  const point=new Vector3(),offset=new Vector3(),cameraRight=new Vector3(),camUp=new Vector3();
  const projected=new Vector3(),rim=new Vector3();
  const resting=center.clone();
  function metrics(){
    center.copy(resting).add(motion);
    const rect=canvas.getBoundingClientRect();
    cameraRight.setFromMatrixColumn(camera.matrixWorld,0);
    camUp.setFromMatrixColumn(camera.matrixWorld,1);
    direction.copy(camera.position).sub(center).normalize();
    if(direction.dot(forward)<-.18)return null;
    projected.copy(center).project(camera);
    if(projected.z < -1 || projected.z > 1)return null;
    rim.copy(center).addScaledVector(cameraRight,width).project(camera);
    const pixelWidth=Math.abs(rim.x-projected.x)*rect.width*.5;
    if(pixelWidth<3)return null;
    return {rect,pixelWidth,cx:rect.left+(projected.x+1)*rect.width*.5,cy:rect.top+(1-projected.y)*rect.height*.5};
  }
  function probe(x,y,surfaceHit) {
    if(surfaceHit&&!facialParts.has(surfaceHit.part))return null;
    const m=metrics();
    if(!m||!Number.isFinite(x)||!Number.isFinite(y))return null;
    const {rect,pixelWidth}=m;
    if(x<rect.left||x>rect.right||y<rect.top||y>rect.bottom)return null;
    ndc.set((x-rect.left)/rect.width*2-1,1-(y-rect.top)/rect.height*2);
    ray.setFromCamera(ndc,camera);
    camera.getWorldDirection(direction);
    plane.setFromNormalAndCoplanarPoint(direction,center);
    if(!ray.ray.intersectPlane(plane,point))return null;
    // Express the pointer in head widths, independent of the current zoom.
    offset.copy(point).sub(center).multiplyScalar(1/width);
    const horizontal=offset.dot(cameraRight),vertical=offset.dot(camUp);
    const distance=Math.hypot(horizontal,vertical*1.24);
    if(distance>2.13||vertical>1.55||vertical< -1.42)return null;
    direction.copy(camera.position).sub(center).normalize();
    let side=offset.dot(lateral)+direction.dot(lateral)*.48;
    if(surfaceHit&&head){
      // After the cat has leaned across the original target, contact with its
      // opposite cheek is still identifiable in the moving head's own space.
      surfacePoint.fromArray(surfaceHit.point);
      head.worldToLocal(surfacePoint).sub(headCenter);
      side=surfacePoint.dot(cheekAxis)/headRadius;
    }
    side=clamp(side,-1.45,1.45);
    return {side,depth:-point.applyMatrix4(camera.matrixWorldInverse).z,height:clamp(offset.dot(up),-1,1),horizontal,vertical,
      reach:clamp((2.13-distance)/.88,0,1),speedScale:rect.height/pixelWidth,
      faceScale:pixelWidth,contact:!!surfaceHit};
  }
  function restPoint(preferred=1){
    const m=metrics();if(!m)return null;
    let fallback=null;
    // Stay on the visitor's side if either the cheek or the space by the
    // whiskers is reachable. A shoulder may be behind one cheek.
    for(const side of preferred<0?[-1,1]:[1,-1]){
      for(const [dx,dy] of [[1.48,.36],[1.36,-.08],[1.18,.08],[1,.26]]){
        const x=m.cx+side*dx*m.pixelWidth,y=m.cy+dy*m.pixelWidth;
        const surface=hit(x,y),near=probe(x,y,surface);
        if(!near)continue;
        if(!surface)return {x,y};
        if(!fallback)fallback={x,y};
      }
      if(fallback)return fallback;
    }
    return null;
  }
  return {probe,restPoint};
}
