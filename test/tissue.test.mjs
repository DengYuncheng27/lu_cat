import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Bone,Matrix4,Skeleton,Vector3} from 'three';
import {bindSurface} from '../src/surface.js';

const pack=(values,Type=Uint16Array)=>Buffer.from(Type.from(values).buffer).toString('base64');
const near=(a,b,eps=1e-7)=>assert.ok(Math.abs(a-b)<eps,`${a} ≠ ${b}`);

// A single triangle, in metres, with three independent deformation samples.
function patch(extra={}){
  const bone=new Bone();
  bone.name='support';
  const skin=new Skeleton([bone],[new Matrix4()]);
  const links=pack(Array(3).fill([1,0,65535,0,0,0]).flat()),none=pack(Array(9).fill(0));
  const field={
    count:3,controls:[bone.name],links,stride:links,
    correctives:{rest:none,sit:none,wash:none,stretch:none,swat:none},
    normals:{vertices:pack([0,0,0, .01,0,0, 0,.01,0],Float32Array),faces:pack([0,1,2])},
    tissue:{
      anchors:[[0,5,10,0,10]],states:{walk:2},rank:1,
      centers:pack([1,1,0,2],Float32Array),mix:pack([.25],Float32Array),
      modes:pack([0,0,0, 0,0,-40, 0,0,0],Int8Array),inertia:[],...extra
    }
  };
  const solve=bindSurface(skin,[],field);
  function move(x,walk=1,dt=0,world=new Matrix4()){
    bone.matrixWorld.makeTranslation(x,0,0).premultiply(world);
    solve({walk,hips:0,stretch:0,sit:0,stand:0,swat:0,wash:0},world,dt);
    return skin.bones.slice(1).map(b=>new Vector3().setFromMatrixPosition(b.matrixWorld));
  }
  return {move,map:solve.normals};
}

test('tissue landmarks are in model space and signed displacements follow scale and yaw once',()=>{
  const {move}=patch();
  const world=new Matrix4().makeRotationY(Math.PI/2).scale(new Vector3(2,2,2)).setPosition(7,8,9);
  for(let i=0;i<3;i++){
    const [a,b]=move(.005,1,1/60,world);
    near(a.z,8.99);near(a.x,7);
    near(b.x,6.98);near(b.y,8);near(b.z,8.99);
  }
  const [,b]=move(.015,.5);
  const r=1.32*Math.SQRT2;
  near(b.z,-.01*(1+r)*Math.exp(-r));
});

test('multiple tissue modes accumulate along all three axes of the same point',()=>{
  const {move}=patch({
    rank:2,mix:pack([.25,-.5],Float32Array),
    modes:pack([8,0,12, 0,8,0, -4,0,0,  2,0,0, -4,0,6, 0,6,0],Int8Array)
  });
  for(let i=0;i<2;i++){
    const [a,b,c]=move(.005);
    near(a.x,.006);near(a.y,0);near(a.z,.003);
    near(b.x,.007);near(b.y,.002);near(b.z,-.003);
    near(c.x,.004);near(c.y,-.003);near(c.z,0);
  }
});

test('soft-tissue response is stable across sample rates, fades on a fold and resets across jumps',()=>{
  const motion=rate=>{
    const {move}=patch({inertia:[{bone:0,at:[0,0,0],hz:4,damping:.68,limit:.003,mask:pack([255,0,0],Uint8Array)}]});
    move(0);
    let response;
    for(let i=1;i<=rate/10;i++){
      const x=.2*i/rate,[loose,pad]=move(x,1,1/rate);
      response=loose.x-x;
      near(pad.x,x);
    }
    assert.ok(response<0&&response>-.003);
    near(move(.03,0,1/rate)[0].x,.03);
    near(move(1,1,1/rate)[0].x,1);
    return response;
  };
  near(motion(30),motion(120));
});

test('bending a patch relights the coat without changing normals on the original bones',()=>{
  const {move,map}=patch();
  move(.005);
  const data=map.image.data;
  assert.deepEqual([...data.slice(0,4)],[0,0,0,0]);
  for(let i=4;i<16;i+=4){
    near(data[i],Math.SQRT1_2);near(data[i+1],0);near(data[i+2],Math.SQRT1_2-1);
  }
  move(.005,1,0,new Matrix4().makeRotationY(Math.PI/2).setPosition(2,0,1));
  near(data[4],Math.SQRT1_2-1,1e-5);near(data[6],-Math.SQRT1_2,1e-5);
  map.dispose();
});

test('reject damaged basis or attachment data before sampling',()=>{
  assert.throws(()=>patch({rank:2}),/basis/);
  assert.throws(()=>patch({mix:pack([NaN],Float32Array)}),/basis/);
  assert.throws(()=>patch({states:{missing:1}}),/channel/);
  assert.throws(()=>patch({anchors:[[1,0,0,0,10]]}),/landmark/);
  assert.throws(()=>patch({inertia:[{bone:0,at:[0,0,0],mask:pack([])}]}),/attachment/);
});
