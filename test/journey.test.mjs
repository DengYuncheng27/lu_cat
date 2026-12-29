import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createJourney} from '../src/journey.js';

function checkSteps(j,target,dt,stopAt=Infinity){
  const s=j.state,sign=Math.sign(target-s.x),planted={},steps=new Set();
  let stopped=false;
  assert.equal(j.start(target),true);
  assert.equal(j.start(-target),false);
  const duration=s.duration;
  for(let i=0;i<=Math.ceil(duration/dt)&&s.active;i++){
    if(!stopped&&s.time>=stopAt){
      assert.ok(j.stop());
      assert.equal(j.stop(),false);
      assert.ok(s.duration<duration);
      stopped=true;
    }
    const {x,yaw}=s;
    j.update(dt);
    assert.ok((s.x-x)*sign>=-1e-9);
    assert.ok(Math.abs(s.x-x)<=dt*1.6);
    assert.ok(Math.abs(s.yaw-yaw)<=dt*3.1);
    assert.ok(s.lift>=0&&s.lift<=1);
    if(s.x!==x)assert.equal(s.lift,1);
    const free=[];
    for(const [name,foot] of Object.entries(s.feet)){
      if(foot.height>0){
        free.push(name);steps.add(name);
        delete planted[name];
        continue;
      }
      const anchor=foot.blend===1?foot.to:foot.from;
      const position=[anchor.x,anchor.yaw,anchor.pivot,foot.gather];
      if(planted[name])assert.deepEqual(position,planted[name]);
      planted[name]=position;
    }
    assert.ok(free.length<=2);
    assert.ok(!free.includes('pawR')||!free.includes('pawL'));
    assert.ok(!free.includes('hindPawR')||!free.includes('hindPawL'));
  }
  assert.equal(s.active,false);
  assert.equal(s.yaw,0);
  assert.equal(s.lift,0);
  assert.equal(steps.size,4);
  if(Number.isFinite(stopAt))assert.ok(stopped&&(target-s.x)*sign>0);
  else assert.ok(Math.abs(s.x-target)<1e-9);
  const x=s.x;
  assert.equal(j.update(5).x,x);
}

test('steps plant in world space through pivots, travel and settling',()=>{
  const j=createJourney();
  for(const x of [.7,0,-2.85,2.85,-2.85])checkSteps(j,x,1/60);
});

test('calling a halt preserves contacts and decelerates before lying down',()=>{
  for(const at of [.3,1.4,2.7,4.1]){
    const j=createJourney();
    j.jumpTo(-2.85);
    checkSteps(j,2.85,1/30,at);
  }
});

test('an immediate move clears the walk and stays inside the window seat',()=>{
  const j=createJourney();
  assert.equal(j.start(NaN),false);
  assert.equal(j.start(0),false);
  j.start(2);
  j.update(2);
  assert.equal(j.jumpTo(-10),true);
  const s=j.update(3);
  assert.equal(s.active,false);
  assert.equal(s.x,-2.85);
  assert.equal(s.yaw,0);
  assert.equal(s.lift,0);
  assert.equal(j.stop(),false);
  checkSteps(j,-1.2,1/24);
});
