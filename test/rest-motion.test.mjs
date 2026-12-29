import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Bone,Quaternion,Vector3} from 'three';
import {createRestMotion} from '../src/rest-motion.js';

function restingCat(random=.25){
  const bones={};
  function bone(name,parent,x=0,y=0,z=0){
    const b=bones[name]=new Bone();
    b.name=name;b.position.set(x,y,z);bones[parent]?.add(b);
  }
  bone('spine',null,0,.083);
  bone('chest','spine',0,.004,.06);
  bone('neck','chest',0,.028,.026);
  bone('head','neck',0,.041,.029);
  for(const side of ['L','R']){
    bone('ear'+side,'head');
    bone('foreLower'+side,'chest');
    bone('hindLower'+side,'spine');
  }
  for(let i=0;i<6;i++)bone('tail'+i,i?'tail'+(i-1):'spine',.035);
  const update=createRestMotion(bones,()=>random);
  const rest=Object.values(bones).map(b=>[b,b.position.clone()]);
  function step(input={}){
    // rig restores local translation and rotation from the mixer each frame.
    for(const [b,p] of rest){b.position.copy(p);b.quaternion.identity()}
    update(.025,{still:true,nap:0,recent:10,quiet:false,attention:0,...input});
    bones.spine.updateMatrixWorld(true);
  }
  return {bones,step};
}

test('breath passes from chest to flank without lifting the underside or scaling paws',()=>{
  const {bones,step}=restingCat();
  let inhale=false,exhale=false;
  for(let i=0;i<106;i++){
    step();
    const chest=bones.chest.getWorldScale(new Vector3()).y,belly=bones.spine.scale.y;
    if(chest>belly+.001)inhale=true;
    if(chest<belly-.001)exhale=true;
    for(const [name,height] of [['spine',.083],['chest',.087]])
      assert.ok(Math.abs(bones[name].localToWorld(new Vector3(0,-height,0)).y)<1e-9);
    for(const name of ['foreLowerL','hindLowerR','head'])
      assert.ok(Math.abs(bones[name].getWorldScale(new Vector3()).y-1)<1e-9);
  }
  assert.ok(inhale&&exhale);
});

test('a single ear flick or a tip lift is brief and gives way to interaction',()=>{
  for(const seed of [.25,.8]){
    const {bones,step}=restingCat(seed);
    const turn=()=>bones.earR.quaternion.angleTo(new Quaternion());
    const tip=()=>bones.tail5.getWorldPosition(new Vector3()).y-.083;
    let flick=0,raise=0;
    for(let i=0;i<220;i++){
      step();
      flick=Math.max(flick,turn());raise=Math.max(raise,tip());
      assert.equal(bones.earL.quaternion.w,1);
    }
    assert.equal(flick>.04,seed<.5);
    assert.equal(raise>.003,seed>.5);
    for(let i=0;i<250;i++){
      step({recent:0});
      assert.ok(turn()<1e-6&&Math.abs(tip())<1e-6);
    }
  }
});

test('walks ease out the rest layer and reduced motion immediately restores scale',()=>{
  for(const quiet of [false,true]){
    const {bones,step}=restingCat();
    for(let i=0;i<35;i++)step();
    const high=bones.spine.scale.y;
    step({quiet,still:false});
    assert.ok(bones.spine.scale.y<high);
    if(!quiet){
      assert.ok(bones.spine.scale.y>1);
      for(let i=0;i<10;i++)step({still:false});
    }
    for(const b of Object.values(bones))assert.deepEqual(b.scale.toArray(),[1,1,1]);
  }
});
