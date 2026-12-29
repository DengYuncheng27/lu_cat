import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createJourney} from '../src/journey.js';

function checkSteps(j,target,dt,stopAt=Infinity){
  const s=j.state,sign=Math.sign(target-s.x),planted={},steps=new Set();
  const maxSpeed=Math.abs(target-s.x)>3.2?2.2:1.6;
  let stopped=false;
  assert.equal(j.start(target),true);
  assert.equal(j.start(-target),false);
  const duration=s.duration,strides={};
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
    assert.ok(Math.abs(s.x-x)<=dt*maxSpeed);
    assert.ok(Math.abs(s.yaw-yaw)<=dt*3.1);
    assert.ok(s.lift>=0&&s.lift<=1);
    if(s.x!==x)assert.equal(s.lift,1);
    const free=[];
    for(const [name,foot] of Object.entries(s.feet)){
      if(foot.height>0){
        free.push(name);steps.add(name);
        if(foot.from.pivot<.24&&foot.to.pivot<.24){
          const span=Math.abs(foot.to.x-foot.from.x);
          strides[name]=Math.max(strides[name]||0,span);
        }
        delete planted[name];
        continue;
      }
      const anchor=foot.blend===1?foot.to:foot.from;
      const position=[anchor.x,anchor.z,anchor.yaw,anchor.pivot,anchor.opening,foot.gather];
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
  return strides;
}

test('steps plant in world space through pivots, travel and settling',()=>{
  const j=createJourney();
  for(const x of [.7,0,-2.85,2.85,-2.85])checkSteps(j,x,1/60);
  j.jumpTo(.19,.36);
  checkSteps(j,2.26,1/60);
  assert.equal(j.state.z,0);
});

test('long straight strides bring each hind paw near the print its forepaw just left',()=>{
  for(const sign of [-1,1]){
    const j=createJourney(),s=j.state;
    j.jumpTo(-2.85*sign);
    j.start(2.85*sign);
    const planted={},swinging={},touches=new Set();
    while(s.active){
      j.update(1/180);
      for(const side of ['L','R']){
        const fore=s.feet['paw'+side],hind=s.feet['hindPaw'+side];
        if(fore.height===0)planted[side]=s.time;
        const landed=swinging[side]&&hind.height===0;
        swinging[side]=hind.height>0;
        if(!landed||Math.abs(s.x)>.7)continue;
        // At full scale the paw centres are about 1.10 seat units apart.
        const advance=sign*(hind.to.x-fore.from.x);
        const delay=s.time-planted[side];
        assert.ok(advance>.95&&advance<1.15);
        assert.ok(delay>.10&&delay<.15);
        touches.add(side);
      }
    }
    assert.equal(touches.size,2);
  }
});

test('toe curl precedes reach and the loaded shoulder rolls over fixed paws',()=>{
  const j=createJourney(),s=j.state;
  j.jumpTo(2.85);
  j.start(-2.85);
  const phases={};
  while(s.active){
    j.update(1/180);
    if(Math.abs(s.x)>1)continue;
    for(const [name,foot] of Object.entries(s.feet)){
      const p=phases[name]??=new Set();
      if(!foot.height){
        assert.ok(!foot.curl);
        if(foot.press>.85)p.add('load');
        if(foot.push>.94)p.add('push');
      }else{
        if(foot.curl>.6&&foot.blend<.35)p.add('curl');
        if(foot.curl<-.08&&foot.blend>.55)p.add('open');
      }
    }
  }
  for(const name of Object.keys(s.feet))assert.equal(phases[name].size,4,name);
});

test('short corrections stay planted and a full pass opens into longer strides',()=>{
  const j=createJourney();
  for(const x of [.32,-.38,.32,0])checkSteps(j,x,1/60);
  j.jumpTo(2.26);
  for(const target of [-2.14,2.26]){
    const strides=checkSteps(j,target,1/60);
    for(const name of Object.keys(j.state.feet)){
      // Compare the anchors along the seat, excluding the turns.
      assert.ok(strides[name]>1.38&&strides[name]<1.64,name);
    }
  }
});

test('the turn carries the body forward and the head leads the shoulders',()=>{
  for(const x of [2.26,-2.14]){
    const j=createJourney(),s=j.state;
    j.start(x);
    while(s.cycle<-.2)j.update(1/60);
    const face=s.yaw+s.glance-.68*s.lift;
    assert.ok(x*face>0&&s.yaw===0);
    while(s.cycle<.7)j.update(1/60);
    assert.ok(x*s.x>0&&s.z>0&&x*s.yaw>0);
    assert.ok(x*s.steer>0&&x*s.trail<0);
    assert.ok(Math.abs(s.yaw)<1.6);
  }
});

test('calling a halt preserves contacts and decelerates before lying down',()=>{
  for(const at of [.3,1.4,2.7,4.1]){
    const j=createJourney();
    j.jumpTo(-2.85);
    checkSteps(j,2.85,1/30,at);
  }
});

test('stopping before the first step does not pull her away from the hand',()=>{
  const j=createJourney();
  j.jumpTo(.18,.36);
  checkSteps(j,2.26,1/60,.26);
  assert.equal(j.state.x,.18);
  assert.equal(j.state.z,.36);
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

test('a hind paw clears the cushion before crossing a long stride',()=>{
  for(const sign of [-1,1]){
    const j=createJourney();
    j.jumpTo(-2.85*sign);
    j.start(2.85*sign);
    const steps=new Set(),landings=new Set();
    while(j.state.active){
      const s=j.update(1/240);
      if(Math.abs(s.x)>.95)continue;
      for(const name of ['hindPawL','hindPawR']){
        const p=s.feet[name];
        if(p.height>.45&&p.height<.58&&p.curl>0){
          assert.ok(p.blend>.04&&p.blend<.11);
          steps.add(name);
        }
        // With a few millimetres still to travel, the pad should stay
        // just above the cushion and finish the step moving down.
        if(p.blend>.985&&p.blend<.996){
          assert.ok(p.height>.018&&p.height<.08);
          landings.add(name);
        }
      }
    }
    assert.equal(steps.size,2);
    assert.equal(landings.size,2);
  }
});
