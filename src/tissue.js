import {MathUtils,Matrix3,Matrix4,Vector3} from 'three';

// A moving attachment drives an underdamped spring. Integrate exactly over
// the straight segment between samples. Velocity stays in world space so
// rounding a corner produces a small outward motion of the loose skin.
function suspension({at,hz,damping,limit,mask},frame,count,unpack){
  const weights=unpack(mask,Uint8Array);
  if(!frame||weights.length!==count||at.length!==3||!at.every(Number.isFinite)||
     !(hz>0&&damping>0&&damping<1&&limit>0))throw Error('Invalid tissue attachment');
  const anchor=new Vector3(...at);
  const omega=2*Math.PI*hz,drag=damping*omega,frequency=Math.sqrt(omega*omega-drag*drag);
  const position=new Vector3(),last=new Vector3(),speed=new Vector3();
  const offset=new Vector3(),velocity=new Vector3(),local=new Vector3();
  let ready=false;
  return (out,dt,inverse,strength)=>{
    position.copy(anchor).applyMatrix4(frame);
    speed.subVectors(position,last);
    last.copy(position);
    if(!ready||dt<=0||dt>.15||local.copy(speed).applyMatrix3(inverse).lengthSq()>.08**2){
      ready=true;
      offset.set(0,0,0);
      velocity.set(0,0,0);
      return;
    }
    speed.divideScalar(dt);
    const decay=Math.exp(-drag*dt),a=decay*Math.cos(frequency*dt),b=decay*Math.sin(frequency*dt)/frequency;
    local.copy(offset);
    velocity.sub(speed);
    offset.multiplyScalar(a+drag*b).addScaledVector(velocity,b);
    velocity.multiplyScalar(a-drag*b).addScaledVector(local,-omega*omega*b).add(speed);
    if(!strength)return;
    local.copy(offset).applyMatrix3(inverse);
    local.multiplyScalar(strength*1000/Math.sqrt(1+local.lengthSq()/(limit*limit)));
    for(let i=0,j=0;i<count;i++,j+=3){
      const w=weights[i]/255;
      out[j]+=w*local.x;
      out[j+1]+=w*local.y;
      out[j+2]+=w*local.z;
    }
  };
}

// Sample the deformation solved offline for a set of flexed poses. A
// Matérn (3/2) radial basis blends their principal components. All lengths
// in the pose space and displacement field are in model millimetres.
export function createTissue(field,count,frames,unpack){
  const {anchors,states,rank}=field;
  const centers=unpack(field.centers,Float32Array),mix=unpack(field.mix,Float32Array);
  const packed=unpack(field.modes,Int8Array),keys=Object.entries(states);
  const sample=new Float64Array(anchors.length*3+keys.length);
  const rows=centers.length/sample.length,stride=3*count;
  if(!(rank>0&&rows>0&&Number.isInteger(rows)&&Number.isInteger(rank))||
     !mix.every(Number.isFinite)||!centers.every(Number.isFinite)||
     mix.length!==rows*rank||packed.length!==rank*stride)throw Error('Invalid tissue basis');
  const channels=['walk','sit','stand','hips','stretch','wash','swat'];
  if(keys.some(([name,w])=>!channels.includes(name)||!Number.isFinite(w)))throw Error('Invalid tissue channel');
  const probes=anchors.map(([bone,x,y,z,scale])=>{
    if(!frames[bone]||!(scale>0)||![x,y,z,scale].every(Number.isFinite))throw Error('Invalid tissue landmark');
    return {frame:frames[bone],point:new Vector3(x,y,z).multiplyScalar(.001),scale:1000/scale};
  });
  const springs=field.inertia.map(a=>suspension(a,frames[a.bone],count,unpack));
  // Store the modes for one point together. Its three coordinates can then
  // stay in registers instead of writing the whole surface for every mode.
  const modes=new Int8Array(packed.length);
  for(let i=0,k=0;i<stride;i+=3){
    for(let j=i;j<packed.length;j+=stride){
      modes[k++]=packed[j];
      modes[k++]=packed[j+1];
      modes[k++]=packed[j+2];
    }
  }
  const coeff=new Float64Array(rank),result=new Float32Array(stride);
  const inverse=new Matrix4(),linear=new Matrix3(),v=new Vector3();
  return (shape,world,dt)=>{
    inverse.copy(world).invert();
    let index=0;
    for(const {point,frame,scale} of probes){
      v.copy(point).applyMatrix4(frame).applyMatrix4(inverse).multiplyScalar(scale);
      sample[index++]=v.x;
      sample[index++]=v.y;
      sample[index++]=v.z;
    }
    for(const [key,w] of keys)sample[index++]=shape[key]*w;
    coeff.fill(0);
    for(let i=0,k=0,c=0;i<rows;i++){
      let distance=0;
      for(let j=0;j<sample.length;j++){
        const d=sample[j]-centers[k++];
        distance+=d*d;
      }
      const r=1.32*Math.sqrt(distance),weight=(1+r)*Math.exp(-r);
      for(let j=0;j<rank;j++)coeff[j]+=weight*mix[c++];
    }
    for(let i=0,k=0;i<stride;i+=3){
      let x=0,y=0,z=0;
      for(let j=0;j<rank;j++){
        const w=coeff[j];
        x=Math.fround(x+w*modes[k++]);
        y=Math.fround(y+w*modes[k++]);
        z=Math.fround(z+w*modes[k++]);
      }
      result[i]=x;result[i+1]=y;result[i+2]=z;
    }
    // The fur, paws and folded limbs stay registered in contact poses.
    const strength=MathUtils.smoothstep(shape.walk+shape.hips,.38,.96);
    linear.setFromMatrix4(inverse);
    for(const advance of springs)advance(result,dt,linear,strength);
    return result;
  };
}
