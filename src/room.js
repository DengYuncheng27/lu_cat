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
function plant(p,x,z,scale){
  const g=new T.Group();g.position.set(x,-.76,z);g.scale.setScalar(scale);p.add(g);
  const pot=material('#b77c52');cylinder(g,.235,.17,.36,pot,0,.18,0);
  cylinder(g,.247,.23,.04,pot,0,.36,0);cylinder(g,.218,.218,.012,material('#413c2b'),0,.384,0);
  const leafMats=['#40593d','#536549','#718158'].map(c=>material(c,{side:T.DoubleSide}));
  const stalk=material('#6d6545');
  for(let i=0;i<11;i++){
    const a=i*2.399,rad=.27+.13*Math.sin(i*1.8),height=.82+.43*Math.sin(i*.85);
    const o=new T.Vector3(0,.37,0),mid=new T.Vector3(Math.cos(a)*rad*.38,height*.84,Math.sin(a)*rad*.38);
    const end=new T.Vector3(Math.cos(a)*rad,height,Math.sin(a)*rad);
    const path=new T.QuadraticBezierCurve3(o,mid,end);
    const stem=new T.Mesh(new T.TubeGeometry(path,7,.008,4,false),stalk);g.add(stem);
    const side=new T.Vector3(-Math.sin(a),0,Math.cos(a)),dir=new T.Vector3(Math.cos(a),0,Math.sin(a));
    const values=[],idx=[];
    for(let j=0;j<=8;j++){
      const t=j/8,w=Math.sin(t*Math.PI)*(.058+(i%3)*.012);
      const center=end.clone().addScaledVector(dir,.35*t);center.y+=.075*Math.sin(Math.PI*t)-.10*t*t;
      for(const k of [-1,0,1]){const v=center.clone().addScaledVector(side,k*w);v.y+=k?-.032*Math.sin(Math.PI*t):0;values.push(...v.toArray())}
      if(j<8){const l=j*3;idx.push(l,l+3,l+1,l+1,l+3,l+4,l+1,l+4,l+2,l+2,l+4,l+5)}
    }
    const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(values,3));geo.setIndex(idx);geo.computeVertexNormals();
    const leaf=new T.Mesh(geo,leafMats[i%3]);leaf.castShadow=true;g.add(leaf);
  }
}

export async function furnish(scene,showRoom=true,options={}) {
  const g=new T.Group();scene.add(g);
  const linen=textile(),grain=timber(),wall=material('#d8c8b7'), trim=material('#c4af96'),wood=material('#d6bd96',{map:grain});
  if(showRoom)block(g,0,-.80,0,16,.08,16,wood);
  const rug=material('#b2a18e',{map:linen});
  if(showRoom)block(g,0,-.749,.07,5.9,.023,4.5,rug,.01);
  const swatch=options.fabricUrl?await realLinen(options.fabricUrl,options.fabricNormalUrl):null;
  const couch=swatch?material('#ffffff',{map:swatch.map,normalMap:swatch.normal,normalScale:new T.Vector2(.32,.32),roughness:.96}):
    material('#d8c4a8',{map:linen,bumpMap:linen,bumpScale:.009});
  const spec=options.rigProfile?.cushion||{},w=spec.width??3.80,d=spec.depth??2.88;
  const seat=new T.Group();seat.position.set(spec.x||0,0,spec.z||0);seat.rotation.y=spec.yaw||0;g.add(seat);
  block(seat,0,-.41,0,w-.12,.43,d-.11,couch,.11);
  const top=new T.Mesh(pillow(w,d),couch);top.castShadow=top.receiveShadow=true;seat.add(top);
  seam(seat,w*1.003,d*1.003,-.172,.21,material('#9b8773'));
  for(const x of [-w*.395,w*.395])for(const z of [-d*.37,d*.37])cylinder(seat,.085,.065,.16,wood,x,-.68,z);
  if(!showRoom)return g;

  // Furnish the whole room; the view remains coherent behind the cat.
  for(const [x,z,w,d] of [[0,-4.6,12,.12],[0,5.1,12,.12],[-5.7,.25,.12,9.8],[5.7,.25,.12,9.8]]){
    block(g,x,1.9,z,w,5.3,d,wall);
    block(g,x,-.66,z,w+(w<1?.05:0),.19,d+(d<1?.05:0),trim);
  }
  const moss=material('#9b9e86',{map:linen}), throwFabric=material('#d7b99d',{map:linen});
  block(g,-1.44,-.20,-3.32,3.52,.66,1.23,moss,.16);
  block(g,-1.44,.26,-3.77,3.44,.91,.35,moss,.14);
  for(const x of [-3.05,.17])block(g,x,.08,-3.31,.29,.67,1.25,moss,.14);
  for(const x of [-2.14,-.74])block(g,x,.145,-3.26,1.36,.19,.92,moss,.082);
  const cushion=block(g,-2.52,.42,-3.50,.57,.57,.22,throwFabric,.12);cushion.rotation.set(-.17,.08,-.19);
  plant(g,1.55,-3.65,1.60);
  const frame=material('#956e51'), mat=material('#eae0cc');
  for(const [x,y,w,h] of [[-1.96,1.56,.86,1.10],[-.83,1.57,.70,.88]]){
    block(g,x,y,-4.47,w,h,.055,frame,.01);block(g,x,y,-4.43,w-.045,h-.045,.03,mat);
    const piece=block(g,x-.025,y-.04,-4.409,w*.61,h*.56,.008,material(x<-1?'#ab9b7a':'#9eaa9c'));piece.rotation.z=x<-1?.05:-.04;
  }
  block(g,2.30,.03,2.8,1.18,.085,.71,wood,.035);
  for(const x of [1.82,2.78])for(const z of [2.56,3.04])block(g,x,-.36,z,.055,.79,.055,wood);
  const books=['#aa8a72','#c8bd9f','#77847a'].map(c=>material(c));
  for(let i=0;i<3;i++)block(g,2.25,.10+i*.057,2.77,.45-i*.023,.052,.31,books[i],.009).rotation.y=i*.10;
  plant(g,-3.55,2.7,1.18);
  // A bright window with a wooden sash on the eastern wall.
  const glass=new T.MeshBasicMaterial({color:'#e3e5cf'});
  block(g,5.60,1.68,.05,.06,2.40,3.42,wood);block(g,5.55,1.68,.05,.04,2.28,3.29,glass);
  block(g,5.51,1.68,.05,.05,2.30,.055,wood);block(g,5.51,1.56,.05,.05,.045,3.3,wood);
  block(g,5.49,.45,.05,.28,.08,3.53,wood);
  return g;
}
