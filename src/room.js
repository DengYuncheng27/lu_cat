import {softGoods} from './blanket.js';
import {fabricMap} from './sunlight.js';
import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';

// Small repeatable fabric and timber samples keep the room offline and let the
// material catch the light from any camera angle.
function textile() {
  const n=256, canvas=document.createElement('canvas');
  canvas.width=canvas.height=n;
  const ctx=canvas.getContext('2d'), im=ctx.createImageData(n,n);
  let seed=843;
  function noise(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
  const rows=Array.from({length:64},()=>noise()), cols=Array.from({length:64},()=>noise());
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const wx=x%4,wy=y%4, warp=((x>>2)+(y>>2))%2===0;
    const thread=warp?Math.sin((wx+.5)*Math.PI/4):Math.sin((wy+.5)*Math.PI/4);
    const tone=191+thread*28+(rows[y>>2]-.5)*11+(cols[x>>2]-.5)*9+noise()*12;
    const i=(y*n+x)*4;
    im.data[i]=tone;im.data[i+1]=tone-4;im.data[i+2]=tone-12;im.data[i+3]=255;
  }
  ctx.putImageData(im,0,0);
  const tex=new T.CanvasTexture(canvas);
  tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.repeat.set(13,9);
  tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;return tex;
}
function timber(){
  const c=document.createElement('canvas'); c.width=512;c.height=128;
  const g=c.getContext('2d'),d=g.createImageData(512,128);
  for(let y=0;y<128;y++)for(let x=0;x<512;x++){
    const phase=2*Math.PI*x/512,grain=y+.95*Math.sin(phase*2+y*.035)+.42*Math.sin(phase*5+y*.07);
    const value=4*Math.sin(grain*.49)+2.4*Math.sin(grain*1.31)+3*Math.sin(y*.126)+((x*13+y*17)%11)*.2;
    const i=(y*512+x)*4;d.data[i]=155+value;d.data[i+1]=111+value*.8;d.data[i+2]=74+value*.6;d.data[i+3]=255;
  }
  g.putImageData(d,0,0);const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;
  t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(3,7);t.anisotropy=4;return t;
}
const material=(color,extra={})=>new T.MeshStandardMaterial({color,roughness:.88,...extra});
function block(parent,x,y,z,w,h,d,mat,r=0) {
  const geo=r?new RoundedBoxGeometry(w,h,d,3,Math.min(r,w*.45,h*.45,d*.45)):new T.BoxGeometry(w,h,d);
  const mesh=new T.Mesh(geo,mat);mesh.position.set(x,y,z);
  mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);return mesh;
}
function seam(parent,w,d,y,r,mat) {
  const p=new T.Shape();p.moveTo(-w/2+r,-d/2);p.lineTo(w/2-r,-d/2);p.quadraticCurveTo(w/2,-d/2,w/2,-d/2+r);
  p.lineTo(w/2,d/2-r);p.quadraticCurveTo(w/2,d/2,w/2-r,d/2);
  p.lineTo(-w/2+r,d/2);p.quadraticCurveTo(-w/2,d/2,-w/2,d/2-r);
  p.lineTo(-w/2,-d/2+r);p.quadraticCurveTo(-w/2,-d/2,-w/2+r,-d/2);
  const curve=new T.CatmullRomCurve3(p.getSpacedPoints(95).slice(0,-1).map(q=>new T.Vector3(q.x,y,q.y)),true,'centripetal');
  const line=new T.Mesh(new T.TubeGeometry(curve,135,.009,5,true),mat);line.receiveShadow=true;parent.add(line);
}
function pillow(width,depth) {
  // Lofts follow a rounded perimeter. The top stays level under the cat and
  // slopes down into the side seam instead of meeting a box-shaped edge.
  const points=[],uv=[],indices=[],segments=112;
  const shape=new T.Shape(),x=width/2,z=depth/2,r=.21;
  shape.moveTo(-x+r,-z);shape.lineTo(x-r,-z);shape.quadraticCurveTo(x,-z,x,-z+r);
  shape.lineTo(x,z-r);shape.quadraticCurveTo(x,z,x-r,z);shape.lineTo(-x+r,z);shape.quadraticCurveTo(-x,z,-x,z-r);
  shape.lineTo(-x,-z+r);shape.quadraticCurveTo(-x,-z,-x+r,-z);
  const rim=shape.getSpacedPoints(segments);
  const levels=[[.001,0],[.40,0],[.70,-.002],[.84,-.009],[.93,-.027],[.979,-.063],[1,-.11],
    [1.002,-.155],[1.002,-.18],[1,-.224],[.989,-.276],[.965,-.312],[.90,-.336],[.02,-.342]];
  for(let j=0;j<levels.length;j++)for(let i=0;i<=segments;i++){
    const [k,y]=levels[j],p=rim[i],t=i/segments;
    const loosen=(.0030*Math.cos(t*Math.PI*16)+.002*Math.sin(t*Math.PI*28))*Math.pow(k,8);
    points.push(p.x*(k+loosen),y,p.y*(k+loosen));
    if(j<=6)uv.push(p.x*k/width+.5,p.y*k/depth+.5);
    else uv.push(t*(width+depth)/width*2, y/depth);
    if(i<segments&&j<levels.length-1){
      const a=j*(segments+1)+i,b=a+1,c=a+segments+1,d=c+1;
      indices.push(a,c,b,b,c,d);
    }
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(points,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(indices);
  // The shape above is traced in XZ; its winding is clockwise as seen from +Y.
  for(let i=0;i<indices.length;i+=3){const tmp=indices[i];indices[i]=indices[i+1];indices[i+1]=tmp}
  g.setIndex(indices);g.computeVertexNormals();return g;
}
async function realLinen(url,normalUrl){
  const loader=new T.TextureLoader(),[albedo,normal]=await Promise.all([loader.loadAsync(url),normalUrl?loader.loadAsync(normalUrl):null]);
  // The source swatch is blue. Dye its luminance warm flax while keeping
  // the photographed thread-to-thread variation and the matching normal map.
  const img=albedo.image,c=document.createElement('canvas');c.width=img.width;c.height=img.height;
  const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0);
  const data=ctx.getImageData(0,0,c.width,c.height),px=data.data;
  let avg=0;for(let i=0;i<px.length;i+=4)avg+=px[i]*.2126+px[i+1]*.7152+px[i+2]*.0722;avg/=px.length/4;
  for(let i=0;i<px.length;i+=4){const v=(px[i]*.2126+px[i+1]*.7152+px[i+2]*.0722-avg)*2.6;
    px[i]=182+v;px[i+1]=160+v*.94;px[i+2]=133+v*.90;}
  ctx.putImageData(data,0,0);const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
  for(const texture of [map,normal])if(texture){texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.repeat.set(2.8,2.2);texture.anisotropy=8}
  albedo.dispose();return {map,normal};
}
function cylinder(p,top,base,h,mat,x,y,z) {
  const m=new T.Mesh(new T.CylinderGeometry(top,base,h,24),mat);m.position.set(x,y,z);
  m.castShadow=m.receiveShadow=true;p.add(m);return m;
}
export function softShade(parent,x,y,z,w,d,amount=.35,r=0){
  const map=fabricMap(128,128,c=>{
    const g=c.createRadialGradient(64,64,1,64,64,64);
    g.addColorStop(0,'#1e120a');g.addColorStop(.45,'#281711b3');g.addColorStop(1,'#3d210700');
    c.fillStyle=g;c.fillRect(0,0,128,128);
  });
  const shadow=new T.Mesh(new T.PlaneGeometry(w,d),new T.MeshBasicMaterial({
    map,transparent:true,opacity:amount,depthWrite:false,toneMapped:false
  }));
  shadow.rotation.order='YXZ';shadow.rotation.set(-Math.PI/2,r,0);
  shadow.position.set(x,y,z);parent.add(shadow);
  return shadow;
}

export const bench={width:8.90,depth:3.92,floor:-1.68};

export async function furnish(scene,light,options) {
  const seat=new T.Group();seat.name='Window seat';scene.add(seat);
  const {width:w,depth:d,floor}=bench;
  const swatch=options.fabricUrl?await realLinen(options.fabricUrl,options.fabricNormalUrl):null;
  const couch=light.receive(swatch?
    material('#f7efed',{map:swatch.map,normalMap:swatch.normal,normalScale:new T.Vector2(.31,.31),roughness:.96}):
    material('#d8c4a8',{map:textile()}));
  if(swatch)for(const map of Object.values(swatch))if(map)map.repeat.set(6.4,2.9);
  const seatBase=light.receive(material('#b9a893',{map:couch.map}));
  block(seat,0,-.46,0,w-.08,.48,d-.10,seatBase,.116);
  const top=new T.Mesh(pillow(w,d),couch);top.receiveShadow=true;seat.add(top);
  const piping=material('#97775a');
  seam(seat,w*1.003,d*1.003,-.172,.21,piping);
  seam(seat,w-.19,d-.2,-.633,.2,piping);
  const wood=light.receive(material('#efe5d6',{map:timber(),roughness:.61}));
  block(seat,0,-.747,0,w-.1,.15,d-.15,wood,.052);
  block(seat,0,-.864,0,w-.49,.17,d-.52,wood,.015);
  const brass=material('#b98d4e',{metalness:.69,roughness:.41});
  for(const x of [-3.82,3.82])for(const z of [-1.37,1.37]){
    const leg=cylinder(seat,.154,.102,.81,wood,x,-1.24,z);
    leg.rotation.z=Math.sign(x)*.115;leg.rotation.x=-Math.sign(z)*.092;
    cylinder(seat,.106,.101,.091,brass,x+Math.sign(x)*.045,floor+.076,z+Math.sign(z)*.036);
  }
  const cushions=softGoods(seat,light);
  const contacts=[
    softShade(seat,-3.30,.002,-1.13,2.33,1.36,.76,-.12),
    softShade(seat,-3.76,.002,-.74,1.31,.77,.72,.24),
    softShade(seat,-3.07,.002,-.88,1.91,1.13,.38,-.28)
  ];
  const strengths=contacts.map(o=>o.material.opacity);
  softShade(seat,3.21,.002,1.58,2.45,.71,.42);
  return (x,view)=>{
    const visibility=cushions(x,view);
    contacts.forEach((shade,i)=>{shade.material.opacity=strengths[i]*visibility});
  };
}
