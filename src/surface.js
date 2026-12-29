import {Bone,BufferAttribute,MathUtils,Matrix4} from 'three';
import {createTissue} from './tissue.js';
import {coatNormals} from './coat-normals.js';

// Three coordinates on a lower-resolution skin drive a fine vertex. Hair
// roots use the same triangles. Keep ordinary bone bindings for the face,
// tail and any guides which aren't on the body.
function unpack(text,Type=Uint16Array){
  const bytes=atob(text),buffer=new ArrayBuffer(bytes.length),view=new Uint8Array(buffer);
  for(let i=0;i<view.length;i++)view[i]=bytes.charCodeAt(i);
  return new Type(buffer);
}

function attach(mesh,text,first,count){
  const g=mesh.geometry,{skinIndex:joints,skinWeight:weights}=g.attributes;
  const step=mesh.name==='Mikan_Groom'?4:1;
  const map=unpack(text),idx=new Uint16Array(joints.count*4),w=new Uint16Array(idx.length);
  if(map.length*step!==joints.count*6)throw new Error('Unexpected surface binding length');
  for(let i=0;i<joints.count;i+=step){
    const a=6*(i/step);
    if(map[a]===65535){
      for(let k=0;k<4;k++){
        idx[4*i+k]=joints.getComponent(i,k);
        w[4*i+k]=Math.round(65535*weights.getComponent(i,k));
      }
    }else{
      for(let k=0;k<3;k++){
        if(map[a+k]>=count)throw new Error('Unknown surface point');
        idx[4*i+k]=first+map[a+k];
        w[4*i+k]=map[a+k+3];
      }
    }
    for(let j=1;j<step;j++){
      idx.copyWithin((i+j)*4,4*i,4*i+4);
      w.copyWithin((i+j)*4,4*i,4*i+4);
    }
  }
  g.setAttribute('skinIndex',new BufferAttribute(idx,4));
  g.setAttribute('skinWeight',new BufferAttribute(w,4,true));
}

// For each surface point, a count followed by [bone, weight, dx, dy, dz].
// The offsets are the response to a surface-gradient solve done at authoring
// time. Each offset rotates with its bone before the influences are summed.
function unpackLinks(text,count,controls){
  const data=unpack(text),signed=new Int16Array(data.buffer);
  const coeff=new Float32Array(data.length),names=[];
  let cursor=0;
  for(let i=0;i<count;i++){
    const n=data[cursor++];
    if(!n||cursor+5*n>data.length)throw new Error('Invalid surface links');
    names.push(controls[data[cursor]]);
    for(let j=0;j<n;j++,cursor+=5){
      if(data[cursor]>=controls.length)throw new Error('Invalid surface controller');
      coeff[cursor+1]=data[cursor+1]/65535;
      for(let k=2;k<5;k++)coeff[cursor+k]=signed[cursor+k]/1024000;
    }
  }
  if(cursor!==data.length)throw new Error('Unexpected surface links');
  return {data,coeff,names};
}

// These matrices share the existing Three.js skin palette. They are not a
// second hierarchy. The picker, shadow pass, undercoat and hair all receive
// the same deformation, including the off-axis motion of a bent joint.
export function bindSurface(skin,meshes,field){
  const {controls,count}=field,first=skin.bones.length;
  const control=controls.map(name=>skin.bones.findIndex(b=>b.name===name));
  if(control.includes(-1)||!(count>0&&count+first<=65535))throw new Error('Invalid surface skeleton');
  const frames=control.map(()=>new Matrix4());
  const tissue=field.tissue&&createTissue(field.tissue,count,frames,unpack);
  const soft=unpackLinks(field.links,count,controls),stride=unpackLinks(field.stride,count,controls);
  function response(name){
    const offsets=new Int16Array(unpack(field.correctives[name]).buffer);
    if(offsets.length!==count*3)throw new Error('Invalid surface pose');
    return Float32Array.from(offsets,x=>x/512000);
  }
  const rest=response('rest'),sit=response('sit'),wash=response('wash');
  const stretch=response('stretch'),swat=response('swat');
  const points=soft.names.map(name=>{
    const point=new Bone();
    point.name=name;
    skin.bones.push(point);
    skin.boneInverses.push(new Matrix4());
    return point.matrixWorld.elements;
  });
  skin.init();
  const normals=field.normals&&coatNormals(field.normals,points,first,unpack);
  for(const mesh of meshes){
    const map=field.bindings[mesh.name];
    if(map)attach(mesh,map,first,count);
  }
  function solve({data,coeff},mix){
    let j=0;
    for(const e of points){
      let xx=0,xy=0,xz=0,yx=0,yy=0,yz=0,zx=0,zy=0,zz=0,tx=0,ty=0,tz=0;
      const end=j+1+5*data[j];
      for(j++;j<end;j+=5){
        const m=frames[data[j]].elements,w=coeff[j+1],x=coeff[j+2],y=coeff[j+3],z=coeff[j+4];
        xx+=m[0]*w;xy+=m[1]*w;xz+=m[2]*w;
        yx+=m[4]*w;yy+=m[5]*w;yz+=m[6]*w;
        zx+=m[8]*w;zy+=m[9]*w;zz+=m[10]*w;
        tx+=m[12]*w+m[0]*x+m[4]*y+m[8]*z;
        ty+=m[13]*w+m[1]*x+m[5]*y+m[9]*z;
        tz+=m[14]*w+m[2]*x+m[6]*y+m[10]*z;
      }
      if(mix<1){
        const keep=1-mix;
        xx=xx*mix+e[0]*keep;xy=xy*mix+e[1]*keep;xz=xz*mix+e[2]*keep;
        yx=yx*mix+e[4]*keep;yy=yy*mix+e[5]*keep;yz=yz*mix+e[6]*keep;
        zx=zx*mix+e[8]*keep;zy=zy*mix+e[9]*keep;zz=zz*mix+e[10]*keep;
        tx=tx*mix+e[12]*keep;ty=ty*mix+e[13]*keep;tz=tz*mix+e[14]*keep;
      }
      e[0]=xx;e[1]=xy;e[2]=xz;
      e[4]=yx;e[5]=yy;e[6]=yz;
      e[8]=zx;e[9]=zy;e[10]=zz;
      e[12]=tx;e[13]=ty;e[14]=tz;
    }
  }
  function correct(d,weight,m){
    if(!weight)return;
    for(let i=0,k=0;i<count;i++,k+=3){
      const x=d[k],y=d[k+1],z=d[k+2],e=points[i];
      e[12]+=weight*(m[0]*x+m[4]*y+m[8]*z);
      e[13]+=weight*(m[1]*x+m[5]*y+m[9]*z);
      e[14]+=weight*(m[2]*x+m[6]*y+m[10]*z);
    }
  }
  function update(shape,world,dt=0){
    for(let i=0;i<control.length;i++){
      const j=control[i];
      frames[i].multiplyMatrices(skin.bones[j].matrixWorld,skin.boneInverses[j]);
    }
    // Skin slides farther over deeply folded legs. When striding, narrow
    // that region to keep the wrist and hock clearly articulated.
    const travel=MathUtils.smoothstep(shape.walk,.38,.93);
    if(travel<1)solve(soft,1);
    if(travel>0)solve(stride,travel);
    const tucked=Math.max(0,1-shape.walk-shape.hips-shape.stretch);
    const seated=tucked*Math.min(1,shape.sit+shape.stand),m=world.elements;
    correct(rest,tucked-seated,m);
    correct(sit,seated,m);
    correct(wash,shape.wash,m);
    correct(stretch,shape.stretch,m);
    correct(swat,shape.swat,m);
    if(tissue)correct(tissue(shape,world,dt),.001,m);
    normals?.update();
  }
  update.normals=normals?.map;
  return update;
}
