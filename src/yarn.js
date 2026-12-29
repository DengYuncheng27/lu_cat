import * as T from 'three';

const tau=2*Math.PI;
const width=512,height=width/2;
const vector=(...xyz)=>new T.Vector3(...xyz);

// Each bundle winds around a different spindle. Evaluate the outermost
// visible turn at a point on the sphere, including where two runs cross.
function windingMaps(){
  const bundles=[
    [-.59,.79,.24,5],[.71,.56,-.43,6],[.86,-.19,.51,5],
    [-.24,.87,-.42,5],[.97,.16,-.16,6],[.05,.57,.81,6],
    [.47,-.58,.69,5],[.58,.77,.21,7],[-.11,.2,.97,7],
    [1,0,0,12],[0,1,0,12],[0,0,1,12]
  ].map(([x,y,z,count],i)=>{
    const axis=vector(x,y,z).normalize();
    const side=axis.clone().cross(vector(.31,1,.51)).normalize();
    const along=axis.clone().cross(side);
    const pitch=.108+.006*Math.sin(5.7*i);
    return {axis,side,along,pitch,half:count*pitch*.5};
  });
  const pixels=new Uint8Array(width*height*4);
  const relief=new Float32Array(width*height);
  const normals=new Uint8Array(pixels.length);
  let seed=75255;
  for(let row=0;row<height;row++){
    const phi=Math.PI*(row+.5)/height,y=-Math.cos(phi),ring=Math.sin(phi);
    for(let col=0;col<width;col++){
      const theta=tau*(col+.5)/width,x=-ring*Math.cos(theta),z=ring*Math.sin(theta);
      const dot=a=>x*a.x+y*a.y+z*a.z;
      const i=row*width+col;
      let shade=1;
      for(let k=0;k<bundles.length;k++){
        const {axis,side,along,pitch,half}=bundles[k];
        const d=dot(axis);
        if(Math.abs(d)>half+.13)continue;
        const angle=Math.atan2(dot(along),dot(side));
        const offset=d+.044*Math.sin(angle*2+k)+.016*Math.sin(angle*3-k)+.0025*Math.sin(angle*9+k);
        const edge=Math.abs(offset)-half;
        if(edge>0){
          shade=Math.min(shade,.65+edge*5);
          continue;
        }
        const turn=(offset+half)/pitch;
        const strand=Math.floor(turn),u=turn-strand;
        const curve=Math.sqrt(4*u*(1-u));
        const ply=Math.sin(angle*84+u*8+strand);
        const twist=Math.sin(angle*22+u*41+ply*.83);
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        const nap=seed/4294967296-.5;
        const dye=1-.018*k+.047*Math.sin(strand*4.58+k*3.5);
        const tone=shade*dye*(.46+.54*curve+.049*ply+.05*twist+.22*nap);
        pixels[4*i]=Math.min(255,218*tone);
        pixels[4*i+1]=Math.min(255,73*tone);
        pixels[4*i+2]=Math.min(255,77*tone);
        pixels[4*i+3]=255;
        relief[i]=.030*curve+.002*ply+.0018*twist+.005*nap-.004*Math.min(k,4);
        break;
      }
    }
  }
  // Differentiate in the sphere's tangent frame, compensating for the
  // shorter distance between meridians near the poles.
  for(let y=0;y<height;y++){
    const invStep=width/(2*tau),invX=invStep/Math.max(.16,Math.sin(Math.PI*(y+.5)/height));
    for(let x=0;x<width;x++){
      const i=y*width+x;
      const a=(relief[x?i-1:i+width-1]-relief[x<width-1?i+1:i-width+1])*invX;
      const b=(relief[y?i-width:i]-relief[y<height-1?i+width:i])*invStep;
      const s=127.5/Math.sqrt(1+a*a+b*b);
      normals[4*i]=127.5+a*s;
      normals[4*i+1]=127.5+b*s;
      normals[4*i+2]=127.5+s;
      normals[4*i+3]=255;
    }
  }
  function texture(data,colorSpace){
    const map=new T.DataTexture(data,width,height);
    map.colorSpace=colorSpace;
    map.wrapS=T.RepeatWrapping;
    map.magFilter=T.LinearFilter;
    map.minFilter=T.LinearMipmapLinearFilter;
    map.generateMipmaps=true;
    map.anisotropy=4;
    map.needsUpdate=true;
    return map;
  }
  return {map:texture(pixels,T.SRGBColorSpace),normalMap:texture(normals,T.NoColorSpace),relief};
}

// Tapered fibres share the sphere's material and lighting. Keeping them in
// this mesh avoids a transparent pass and a second hit target while rolling.
function woundSurface(radius,relief){
  const shell=new T.SphereGeometry(1,64,40);
  const pos=Array.from(shell.attributes.position.array);
  const normals=Array.from(shell.attributes.normal.array);
  const uv=Array.from(shell.attributes.uv.array);
  const index=Array.from(shell.index.array);
  function surface(u,v){
    const x=(width+Math.floor(u*width))%width;
    const y=Math.min(height-1,Math.floor(v*height));
    return .98+.52*relief[y*width+x];
  }
  for(let i=0;i<uv.length/2;i++){
    const [u,v]=[uv[2*i],uv[2*i+1]];
    // Weld the geometry at the UV seam and poles, even for a ray aimed
    // directly along the winding axis.
    if(v===0||v===1){
      pos[3*i]=pos[3*i+2]=0;
      pos[3*i+1]=v===0 ? -.986 : .986;
      continue;
    }
    if(u===0||u===1)pos[3*i+2]=0;
    const r=surface(u,v);
    for(let j=0;j<3;j++)pos[3*i+j]*=r;
  }
  let seed=1431;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  for(let i=0;i<940;i++){
    const p=vector().setFromSphericalCoords(1,Math.acos(2*random()-1),tau*random());
    const length=.024+.052*random(),lift=.01+.017*random();
    const along=p.clone().cross(vector(random()-.5,random()-.5,random()-.5)).normalize();
    const across=p.clone().cross(along);
    const u=Math.atan2(p.z,-p.x)/tau,v=.5+Math.asin(p.y)/Math.PI;
    const start=pos.length/3;
    const r=surface(u,v);
    for(const [x,y] of [[0,-.006],[1,0],[0,.006]]){
      const q=p.clone().multiplyScalar(r-.008+lift*x);
      q.addScaledVector(along,x*length).addScaledVector(across,y).clampLength(0,1);
      pos.push(q.x,q.y,q.z);
      normals.push(p.x,p.y,p.z);
      uv.push(u+x*.006,v+y*.3);
    }
    index.push(start,start+1,start+2);
  }
  const shape=new T.BufferGeometry();
  shape.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  shape.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  shape.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  shape.setIndex(index);
  shape.scale(radius,radius,radius);
  shape.boundingSphere=new T.Sphere(vector(),radius);
  return shape;
}

export function createYarn(radius){
  const yarn=new T.Group();
  yarn.name='Wound yarn';
  const {map,normalMap,relief}=windingMaps();
  const wool=new T.MeshPhysicalMaterial({
    map,normalMap,roughness:.96,specularIntensity:.22,
    sheen:.46,sheenColor:'#ef9179',sheenRoughness:.92
  });
  const ball=new T.Mesh(woundSurface(radius,relief),wool);
  yarn.add(ball);
  return yarn;
}
