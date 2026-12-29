import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Bone,BufferAttribute,BufferGeometry,Matrix4,Skeleton,SkinnedMesh,Vector3} from 'three';
import {bindSurface} from '../src/surface.js';

const pack=values=>Buffer.from(Uint16Array.from(values).buffer).toString('base64');
const zero={walk:0,hips:0,sit:0,stand:0,stretch:0,wash:0,swat:0};
function close(v,x,y,z){
  assert.ok(v.distanceTo(new Vector3(x,y,z))<1e-7,`${v.toArray()} ≠ ${[x,y,z]}`);
}

// A three-point patch plus a vertex left on its original joint. The second
// controller has a non-identity inverse bind so a raw world matrix won't do.
function fixture(){
  const a=new Bone(),b=new Bone();
  a.name='a';b.name='b';
  a.matrixWorld.makeTranslation(.5,1,0);
  b.matrixWorld.makeRotationZ(Math.PI/2).setPosition(2,.75,3);
  const skin=new Skeleton([a,b],[new Matrix4(),new Matrix4().makeTranslation(-.25,0,0)]);
  function make(name,n){
    const g=new BufferGeometry();
    g.setAttribute('position',new BufferAttribute(new Float32Array(n*3),3));
    const idx=new Uint8Array(n*4),weight=new Uint8Array(n*4);
    for(let i=0;i<n;i++){idx[4*i]=1;weight[4*i]=255}
    g.setAttribute('skinIndex',new BufferAttribute(idx,4));
    g.setAttribute('skinWeight',new BufferAttribute(weight,4,true));
    const obj=new SkinnedMesh(g);
    obj.name=name;obj.bind(skin,new Matrix4());
    return obj;
  }
  const body=make('body',2),hair=make('Mikan_Groom',8),face=make('face',1);
  const map=pack([0,1,2,26214,13107,26214,65535,0,0,0,0,0]);
  const pose=(x,y,z)=>pack([x,y,z,0,0,0,0,0,0]);
  const field={
    controls:['a','b'],count:3,
    links:pack([1,0,65535,0,0,0, 1,1,65535,0,0,0, 2,0,39321,-1024,0,0,1,26214,0,1024,0]),
    stride:pack([1,1,65535,0,0,0, 1,1,65535,0,0,0, 1,0,65535,0,0,0]),
    bindings:{body:map,Mikan_Groom:map},
    correctives:{
      rest:pose(0,0,-512),sit:pose(512,0,0),wash:pose(0,512,0),
      stretch:pose(-512,0,0),swat:pose(0,-512,0)
    }
  };
  const solve=bindSurface(skin,[body,hair,face],field);
  const update=(pose={},world=new Matrix4())=>solve({...zero,...pose},world);
  const at=(i,x=0)=>new Vector3(x,0,0).applyMatrix4(skin.bones[2+i].matrixWorld);
  return {skin,body,hair,face,update,at};
}

test('surface and hair share a skin patch without changing unbound regions',()=>{
  const {skin,body,hair,face,update,at}=fixture();
  update({hips:1});
  skin.update();
  assert.equal(skin.boneMatrices.length,5*16);
  assert.equal(skin.bones[3].name,'b');
  close(at(2),1.098,.8,1.2);
  const read=(mesh,i)=>mesh.getVertexPosition(i,new Vector3());
  close(read(body,0),1.0392,.82,1.08);
  close(read(body,1),2,.5,3);
  close(read(face,0),2,.5,3);
  for(let i=0;i<8;i++)assert.ok(read(hair,i).distanceTo(read(body,i>>2))<1e-7);
});

test('a partial stride blends bone positions and directions without accumulating motion',()=>{
  const {at,update}=fixture();
  update({walk:1});close(at(0,1),2,1.5,3);
  for(let i=0;i<3;i++){
    update({walk:.655,hips:.345});close(at(0,1),1.75,1.25,1.5);
  }
  update({hips:1});close(at(0,1),1.5,1,0);
});

test('posture offsets follow model orientation and scale, never world translation',()=>{
  const {at,update}=fixture();
  const world=new Matrix4().makeRotationZ(Math.PI/2).scale(new Vector3(2,3,4)).setPosition(20,30,40);
  update({},world);close(at(0),.5,1,-.004);
  update({sit:.5,stand:.25,wash:1},world);close(at(0),.497,1.0015,-.001);
  update({stretch:1},world);close(at(0),.5,.998,0);
  update({swat:.5},world);close(at(0),.5015,1,-.004);
  update({walk:1},world);close(at(0),2,.5,3);
});
