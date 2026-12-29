import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {createHindLimb} from '../src/hind-limb.js';

const up=new Vector3(0,1,0),forward=new Vector3(0,0,1);
const length=[.090,.096,.062];
const joints=['hip','stifle','hock','toes'];
const rotation=['thighRotation','shinRotation','pasternRotation'];

// Asymmetric synthetic folds exercise both knee planes without a GLB.
function limb(k){
  const side=k>0?'L':'R';
  const rest={
    ['hindUpper'+side]:new Vector3(k*.050,.105,-.118),
    ['hindLower'+side]:new Vector3(k*.075,.072,k>0?-.042:-.069),
    ['hindPastern'+side]:new Vector3(k*.091,.033,k>0?-.125:-.148),
    ['hindPaw'+side]:new Vector3(k*.105,.018,k>0?-.034:-.078)
  };
  const bind=Object.values(rest);
  const solve=createHindLimb({rest,forward,up,side});
  function check(pose,weight){
    for(let i=0;i<3;i++){
      const from=bind[i+1].clone().sub(bind[i]);
      const to=pose[joints[i+1]].clone().sub(pose[joints[i]]);
      const target=from.length()*(1-weight)+length[i]*weight;
      assert.ok(Math.abs(to.length()-target)<1e-8);
      assert.ok(from.normalize().applyQuaternion(pose[rotation[i]]).distanceTo(to.normalize())<1e-8);
    }
  }
  return {bind,solve,check};
}

test('an asymmetric resting fold returns exactly after rising and stepping',()=>{
  for(const k of [1,-1]){
    const {bind,solve,check}=limb(k);
    for(let i=0;i<=160;i++){
      const weight=Math.min(i,160-i)/80;
      const hip=bind[0].clone().lerp(new Vector3(k*.052,.226,-.132),weight);
      const toes=bind[3].clone().lerp(new Vector3(k*.066,.018,-.104),weight);
      const pose=solve({hip,toes,weight});
      check(pose,weight);
      if(!weight)joints.forEach((name,n)=>assert.ok(pose[name].distanceTo(bind[n])<1e-9));
    }
  }
});

test('a planted hind paw stays fixed while the hip turns and the knee yields',()=>{
  for(const k of [1,-1]){
    const {solve,check}=limb(k);
    const paw=new Vector3(k*.07,.018,-.104);
    let last;
    for(let i=0;i<=120;i++){
      const t=i/120,turn=.50-t;
      const hip=new Vector3(k*(.047-.07*Math.sin(t*Math.PI)),.226,-.2+.118*t);
      const pose=solve({hip,toes:paw,weight:1,turn});
      check(pose,1);
      assert.ok(pose.toes.equals(paw));
      assert.ok(pose.stifle.z>pose.hock.z);
      assert.ok(pose.hock.z<paw.z-.012);
      assert.ok(pose.hock.y>paw.y+.035);
      if(last)assert.ok(last.angleTo(pose.shinRotation)<.06);
      last=pose.shinRotation.clone();
    }
  }
});

test('the walking hock rolls past planted toes before the leg swings',()=>{
  for(const k of [1,-1]){
    const {solve,check}=limb(k);
    const toes=new Vector3(k*.068,.018,-.14);
    let height;
    for(let i=0;i<=40;i++){
      const hip=new Vector3(k*.051,.226,-.202+i*.003);
      const leg=solve({hip,toes,weight:1,stride:1});
      check(leg,1);
      assert.ok(leg.toes.equals(toes)&&leg.stifle.z>leg.hock.z);
      if(i===0){
        height=leg.hock.y;
        assert.ok(leg.hock.z<toes.z-.032);
      }
      if(i===40)assert.ok(leg.hock.z>toes.z&&leg.hock.y>height+.01);
    }
  }
});

test('the first crouching step keeps the hock off the cushion and the toes unlocked',()=>{
  for(const k of [1,-1]){
    const {bind,solve,check}=limb(k);
    for(let i=0;i<=90;i++){
      const phase=i/90,lift=4*phase*(1-phase),weight=phase*phase;
      const hip=bind[0].clone().addScaledVector(up,.053*weight);
      const toes=bind[3].clone().addScaledVector(forward,.031*phase).addScaledVector(up,.024*lift);
      const target=toes.clone();
      const pose=solve({hip,toes,weight,lift,phase});
      assert.ok(pose.toes.equals(target));
      assert.ok(pose.hock.y>target.y+.005);
      check(pose,weight);
    }
  }
});

test('the heel rolls ahead of trailing toes without straightening the hock',()=>{
  for(const k of [1,-1]){
    const {solve,check}=limb(k);
    const hip=new Vector3(k*.050,.221,-.132);
    const toes=new Vector3(k*.074,.017,-.236);
    const leg=solve({hip,toes,weight:1,stride:1});
    check(leg,1);
    const shin=leg.stifle.clone().sub(leg.hock),foot=toes.clone().sub(leg.hock);
    assert.ok(leg.toes.equals(toes));
    assert.ok(leg.hock.z>toes.z&&leg.hock.y>toes.y+.055);
    assert.ok(shin.angleTo(foot)<150*Math.PI/180);
  }
});

test('the outside knee opens over a wide landing in a pivot',()=>{
  for(const k of [1,-1]){
    const {solve,check}=limb(k);
    const hip=new Vector3(k*.050,.226,-.132);
    const toes=new Vector3(k*.128,.018,-.066);
    const leg=solve({hip,toes,weight:1,stride:1,turn:k*.15});
    check(leg,1);
    assert.ok(leg.toes.equals(toes));
    const lateral=(leg.stifle.x-hip.x)/(toes.x-hip.x);
    assert.ok(lateral>.4&&lateral<.7);
    assert.ok(k*(leg.hock.x-leg.stifle.x)>0);
  }
});
