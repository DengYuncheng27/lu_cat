import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {sampleVisit} from '../src/companion.js';
import {settlePaw,settleHindPaw} from '../src/settle-paws.js';

const rest=new Vector3(.05,.015,.025);
function sample(s,w,left,dx=.081,dz=-.044){
  const raw=(left?s.liftL:s.liftR)*w;
  const foot=rest.clone().add(new Vector3(w*dx,.027*raw,w*dz));
  return {foot,...settlePaw(s,w,left,rest,foot)};
}

test('redirecting the greeting keeps the supporting paw on its original mark',()=>{
  // When the actor stops partway through a greeting, a planted forefoot
  // may still be well ahead of the resting position in this frame.
  for(const [time,left] of [[8.40,true],[9.15,false]]){
    const pose=sampleVisit(time);
    for(const dx of [-.046,.081]){
      const original=sample(pose,1,left,dx).foot;
      for(const w of [.98,.83,.63,.50]){
        const p=sample(pose,w,left,dx);
        assert.ok(p.foot.distanceTo(original)<1e-10);
        assert.equal(p.lift,0);
      }
      assert.ok(sample(pose,.25,left,dx).lift>.5);
      assert.deepEqual(sample(pose,0,left,dx).foot,rest);
    }
  }
});

test('the grooming wrist leaves the muzzle before the support arm lifts',()=>{
  const pose=sampleVisit(5.5);
  assert.equal(sample(pose,1,true).pawWash,1);
  const middle=sample(pose,.75,true).pawWash;
  assert.ok(middle>0&&middle<.5);
  assert.equal(sample(pose,.5,true).pawWash,0);
  assert.ok(sample(pose,.5,true).foot.distanceTo(rest)<1e-10);
  assert.equal(sample(pose,.5,false).lift,0);
  assert.ok(sample(pose,.25,false).lift>0);
});

test('an airborne paw continues on the first frame after a redirect',()=>{
  const pose=sampleVisit(9.15),t=1/(60*1.37);
  const a=sample(pose,1,true),b=sample(pose,1-t*t*(3-2*t),true);
  const d=b.foot.distanceTo(a.foot);
  assert.ok(d>.001&&d<.006);
});

test('after a cancellation each moving paw clears the cushion before translating',()=>{
  for(const t of [1.42,2.12,3.3,4.02,5.5,7.9,8.4,8.88,9.15,9.55]){
    const s=sampleVisit(t);
    let prev;
    for(let i=0;i<=120;i++){
      const w=1-i/120;
      const pair=[sample(s,w,true),sample(s,w,false)];
      assert.ok(pair.some(p=>p.lift===0&&p.pawWash===0));
      if(prev)pair.forEach(({foot,lift,pawWash},j)=>{
        const d=foot.clone().sub(prev[j].foot);
        if(Math.hypot(d.x,d.z)>1e-8){
          assert.ok(lift+pawWash>0||prev[j].lift+prev[j].pawWash>0);
        }
      });
      prev=pair;
    }
  }
});

test('uninterrupted visits and the separate visitor fade keep their own motion',()=>{
  const s=sampleVisit(8.4);
  for(const [pose,w] of [[s,1],[{...s,raise:.2},.63]]){
    const foot=new Vector3(.079,.051,-.02),before=foot.clone();
    const {lift}=settlePaw(pose,w,false,rest,foot);
    assert.equal(lift,pose.liftR*w);
    assert.deepEqual(foot,before);
  }
});

const travel=new Vector3(.012,0,.077);
function hind(t,w,left,full=true){
  const s=sampleVisit(t),rear=left?s.backLeft:s.backRight;
  const foot=rest.clone().addScaledVector(travel,(rear-s.forward)*w);
  const landing=full?rest.clone().add(new Vector3(left?-.047:.075,0,-.061)):null;
  return {foot,...settleHindPaw(s,t,w,left,rest,foot,landing)};
}

test('an interrupted rear step keeps the opposite support fixed until toe-off',()=>{
  for(const full of [true,false]){
    const original=hind(8.4,1,true,full).foot;
    assert.ok(original.distanceTo(rest)>.01);
    for(const w of [.93,.78,.65,.5]){
      const p=hind(8.4,w,true,full);
      assert.ok(p.foot.distanceTo(original)<1e-10);
      assert.equal(p.lift,0);
    }
    assert.ok(hind(8.4,.25,true,full).foot.y>rest.y);
    assert.deepEqual(hind(8.4,0,true,full).foot,rest);
  }
});

test('redirecting a stretch or greeting tucks the last planted toes before the belly settles',()=>{
  const leftLast=[1.8,2.04,2.26,2.85,3.43,3.69,9.5,9.95,11.68,13.41];
  const rightLast=[8.5,8.83,9.16,13.47,13.94];
  for(const t of [...leftLast,...rightLast]){
    const side=leftLast.includes(t),planted=hind(t,1,side).foot;
    let peak=0;
    for(let i=0;i<=60;i++){
      const w=1-i/100;
      const first=hind(t,w,!side),last=hind(t,w,side);
      if(first.lift>0)assert.ok(last.foot.distanceTo(planted)<1e-10);
      if(last.lift>0)assert.ok(first.foot.distanceTo(rest)<1e-10);
      peak=Math.max(peak,last.foot.y-rest.y);
    }
    assert.ok(peak>.006&&peak<.011,`toe clearance at ${t}`);
    const settled=hind(t,.4,side);
    assert.ok(settled.foot.distanceTo(rest)<1e-10);
    assert.equal(settled.yaw,0);
  }
});

test('a hind paw stays down throughout rising, the greeting, and the return',()=>{
  for(let i=0;i<=1570;i++){
    const t=i/100;
    const a=hind(t,1,true),b=hind(t,1,false);
    assert.ok(a.lift===0||b.lift===0,`no rear contact at ${t}`);
  }
  for(const t of [1.45,2.18,2.68,3.48,7.96,8.4,8.55,9.12,10.7,13.8,14.04,14.43]){
    for(let i=0;i<=80;i++){
      const w=1-i/80,a=hind(t,w,true),b=hind(t,w,false);
      assert.ok(a.lift===0||b.lift===0,`no rear contact at ${t}, fade ${w}`);
      if(w===0)for(const foot of [a,b]){
        assert.deepEqual(foot.foot,rest);
        assert.equal(foot.yaw,0);
      }
    }
  }
});

test('the window sit does not inherit a hind step from the stretching timeline',()=>{
  const s={...sampleVisit(4.6),raise:.8};
  for(const left of [true,false]){
    const foot=rest.clone();
    const p=settleHindPaw(s,2.6,.6,left,rest,foot,new Vector3());
    assert.deepEqual(foot,rest);
    assert.equal(p.lift,0);
    assert.equal(p.yaw,0);
  }
});
