import {Vector3} from 'three';

// World-space proxies are already deformed. Two perpendicular planes through
// the ray let us skip triangles entirely on one side of either plane.
export function contactRay(mesh){
  const {boundingBox:box,attributes,index}=mesh.geometry;
  const world=attributes.position.array;
  const sides=new Uint8Array(world.length/3),ids=index.array;
  const u=new Vector3(),v=new Vector3(),a=new Vector3(),b=new Vector3(),c=new Vector3(),point=new Vector3();
  return ({ray,near,far},hits)=>{
    if(!ray.intersectsBox(box))return;
    const d=ray.direction;
    if(Math.abs(d.x)>Math.abs(d.z))u.set(-d.y,d.x,0);
    else u.set(0,-d.z,d.y);
    v.crossVectors(d,u);
    const x0=u.dot(ray.origin),y0=v.dot(ray.origin);
    for(let i=0,k=0;i<sides.length;i++,k+=3){
      const x=world[k],y=world[k+1],z=world[k+2];
      const h=u.x*x+u.y*y+u.z*z-x0,t=v.x*x+v.y*y+v.z*z-y0;
      sides[i]=(h<-1e-9?1:h>1e-9?2:0)|(t<-1e-9?4:t>1e-9?8:0);
    }
    for(let i=0;i<ids.length;i+=3){
      const ia=ids[i],ib=ids[i+1],ic=ids[i+2];
      if(sides[ia]&sides[ib]&sides[ic])continue;
      if(!ray.intersectTriangle(a.fromArray(world,ia*3),b.fromArray(world,ib*3),c.fromArray(world,ic*3),false,point))continue;
      const distance=point.distanceTo(ray.origin);
      if(distance>=near&&distance<=far)hits.push({distance,point:point.clone(),object:mesh,face:{a:ia,b:ib,c:ic}});
    }
  };
}

// A small depth field for the palm and individual finger pads. Rasterise
// the animated picking meshes once, only while a hand is on screen. The
// coordinates are slopes of camera rays (x/-z, y/-z), independent of DPR.
export function contactSurface(rig,camera,h=224){
  const edge=8;
  const meshes=rig.pickers.map(({geometry:g})=>({
    xyz:g.attributes.position.array,ids:g.index.array,
    view:new Float32Array(g.attributes.position.array.length)
  }));
  let w=0,cx=0,cy=h*.5+edge,scale=1,depth;
  function update(){
    rig.syncContacts();
    const width=Math.min(1024,Math.ceil(h*camera.aspect))+edge*2;
    if(w!==width){
      w=width;cx=w*.5;
      depth=new Float32Array(w*(h+2*edge));
    }
    depth.fill(0);
    const m=camera.matrixWorldInverse.elements;
    scale=camera.projectionMatrix.elements[5]*h*.5;
    for(const {xyz,ids,view:v} of meshes){
      for(let i=0;i<xyz.length;i+=3){
        const x=xyz[i],y=xyz[i+1],z=xyz[i+2];
        const iz=-1/(m[2]*x+m[6]*y+m[10]*z+m[14]);
        v[i]=cx+scale*(m[0]*x+m[4]*y+m[8]*z+m[12])*iz;
        v[i+1]=cy+scale*(m[1]*x+m[5]*y+m[9]*z+m[13])*iz;
        v[i+2]=iz;
      }
      for(let i=0;i<ids.length;i+=3){
        const a=3*ids[i],b=3*ids[i+1],c=3*ids[i+2];
        const x=v[a],xb=v[b],xc=v[c];
        const x0=Math.max(0,Math.ceil(Math.min(x,xb,xc))),x1=Math.min(w-1,Math.max(x,xb,xc));
        if(x0>x1)continue;
        const y=v[a+1],yb=v[b+1],yc=v[c+1];
        const y0=Math.max(0,Math.ceil(Math.min(y,yb,yc))),y1=Math.min(h+edge*2-1,Math.max(y,yb,yc));
        if(y0>y1)continue;
        const ux=xb-x,uy=yb-y,vx=xc-x,vy=yc-y,det=ux*vy-uy*vx;
        if(Math.abs(det)<.0001)continue;
        const z=v[a+2],du=vy/det,dv=-uy/det,dz1=v[b+2]-z,dz2=v[c+2]-z;
        for(let j=y0;j<=y1;j++){
          let u=((x0-x)*vy-(j-y)*vx)/det,t=((j-y)*ux-(x0-x)*uy)/det;
          for(let k=x0;k<=x1;k++,u+=du,t+=dv){
            if(u<0||t<0||u+t>1)continue;
            const n=w*j+k,iz=z+dz1*u+dz2*t;
            if(iz>depth[n])depth[n]=iz;
          }
        }
      }
    }
  }
  function at(x,y){
    const px=x*scale+cx,py=y*scale+cy;
    if(px<0||px>=w-1||py<0||py>=h+2*edge-1)return Infinity;
    const i=px|0,j=py|0,n=j*w+i;
    const a=depth[n],b=depth[n+1],c=depth[n+w],d=depth[n+w+1];
    if(!a||!b||!c||!d)return 1/depth[Math.round(py)*w+Math.round(px)];
    const u=px-i,v=py-j;
    return 1/((1-v)*(a+(b-a)*u)+v*(c+(d-c)*u));
  }
  // Signed separation of a round finger pad and the visible surface.
  // Sample the sides too, so a pad can rest against a sloping cheek.
  function gap(p,r){
    const f=-1/p.z,x=p.x*f,y=p.y*f,s=.75*r*f,t=.53*r*f;
    const flank=Math.min(at(x+s,y),at(x-s,y),at(x,y+s),at(x,y-s),
      at(x+t,y+t),at(x-t,y+t),at(x+t,y-t),at(x-t,y-t));
    return Math.min(at(x,y)-r,flank-.66*r)+p.z;
  }
  return {update,at,gap};
}
