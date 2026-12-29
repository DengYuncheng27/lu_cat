import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createPlay,contactTime,watchWindow} from '../src/play.js';
import {sampleVisit} from '../src/companion.js';

const paw={x:-.51,z:.76};
function until(play,goal,fps=60){
  for(let i=0;i<fps*17;i++){
    const s=play.update(1/fps);
    assert.ok(Math.abs(s.route.x)<=2.85);
    assert.ok(s.ball.height>=0&&Math.abs(s.ball.x)<4&&Math.abs(s.ball.z)<1.7);
    if(goal(s))return s;
  }
  assert.fail('did not finish '+play.state.phase);
}
const atRest=s=>s.phase==='rest';

test('the greeting keeps its new footholds when she folds down, even if interrupted',()=>{
  const play=createPlay(paw),life={heading:1,weight:1},route=play.state.route;
  let landing=0,last=0;
  for(let i=0;i<=1570;i++){
    life.pose=sampleVisit(i/100);
    play.approach(life,4.64);
    if(life.pose.backRight>0)assert.ok(life.step);
    assert.ok(route.z>=last&&route.z-last<.01);
    if(i===983)landing=route.z;
    if(i>=983)assert.equal(route.z,landing);
    last=route.z;
  }
  assert.ok(landing>.30);
  for(const weight of [.85,.25,0]){
    life.weight=weight;
    play.approach(life,4.64);
    assert.equal(route.z,landing);
  }
  play.goTo(-1.4);
  play.update(1/60);
  assert.equal(route.z,landing);
  assert.equal(until(play,atRest).route.z,0);
});

test('a nap offered mid-step keeps the distance already travelled',()=>{
  for(const t of [8.52,9.45]){
    const play=createPlay(paw),life={pose:sampleVisit(t),weight:1,heading:-.8};
    play.approach(life,4.64);
    const {x,z}=play.state.route;
    assert.ok(z>0&&z<.36);
    for(const weight of [.9,.36,0]){
      life.weight=weight;
      play.approach(life,4.64);
      assert.equal(play.state.route.x,x);
      assert.equal(play.state.route.z,z);
    }
  }
});

test('an unattended ball stays put until a passing paw brushes it',()=>{
  const play=createPlay(paw),b=play.state.ball,original={...b};
  play.goTo(2.5);
  play.nudge({x:0,y:.18,z:0});
  play.update(1);
  assert.deepEqual(b,original);
  play.nudge({x:b.x-.05,y:.15,z:b.z-.29});
  play.update(.16);
  assert.ok(b.z>original.z&&b.height>0);
  until(play,atRest);
  assert.equal(b.height,0);
});

test('stopping mid-swipe lowers the paw before resting and prevents a phantom strike',()=>{
  const play=createPlay(paw);
  play.chase();
  const s=until(play,s=>s.phase==='strike'&&s.age>.34),still={...s.ball};
  play.cancel();play.update(.1);
  assert.ok(s.swipe>0&&s.swipe<1);
  until(play,atRest);
  assert.deepEqual(s.ball,still);
});

test('waits for waking and grooming to finish before moving, and clamps both ends',()=>{
  const play=createPlay(paw);
  assert.equal(play.goTo(NaN),false);
  assert.equal(play.goTo(.1),false);
  assert.ok(play.goTo(8));
  for(let i=0;i<60;i++)assert.equal(play.update(.03,false).phase,'ready');
  assert.equal(play.state.route.x,0);
  assert.equal(until(play,atRest).route.x,2.85);
  assert.ok(play.goTo(-8));
  assert.equal(until(play,atRest).route.x,-2.85);
});

test('a new destination waits for the current steps, a nap cancels it',()=>{
  const play=createPlay(paw);
  play.goTo(2.82);
  const s=until(play,s=>s.route.x>.17);
  const x=s.route.x;
  play.goTo(-2);
  assert.equal(s.phase,'stop');
  assert.equal(s.route.x,x);
  assert.equal(until(play,atRest).route.x,-2);
  play.chase();
  until(play,s=>s.route.x>-.86);
  play.watch();play.cancel();
  until(play,atRest);
  assert.ok(s.route.x<2);
  assert.ok(!s.chasing&&!s.watching&&!s.route.active);
});

test('the ball waits by the paw, then rolls away after contact in both directions',()=>{
  for(const fps of [18,60]){
    const play=createPlay(paw);
    for(const sign of [1,-1]){
      assert.ok(play.chase());
      assert.equal(play.chase(),false);
      const s=until(play,s=>s.phase==='strike',fps);
      assert.equal(Math.sign(s.route.x),sign);
      const contact=s.ball.x;
      assert.ok(Math.abs(contact-s.route.x-paw.x)<.06);
      while(s.age<contactTime){
        assert.equal(s.ball.x,contact);
        play.update(1/fps);
      }
      play.update(1/fps);
      assert.ok(s.ball.height>0&&sign*(s.ball.x-contact)<0);
      until(play,atRest,fps);
      assert.equal(s.ball.height,0);
      assert.equal(Math.sign(s.ball.x),-sign);
    }
  }
});

test('the window visitor gets a seated reach distinct from licking or walking',()=>{
  const peak=watchWindow(5.5);
  assert.equal(peak.pose.sit,1);
  assert.equal(peak.pose.swat,1);
  for(let i=0;i<=100;i++){
    const {pose}=watchWindow(i/10);
    for(const key of ['wash','lick','tongue','stretch','stand'])assert.equal(pose[key],0);
    assert.ok(pose.swat<=pose.raise&&pose.raise<=pose.sit);
  }
  const play=createPlay(paw);
  play.watch();
  const s=until(play,s=>s.age>=5.5);
  assert.ok(s.lookout.weight>.99);
  play.goTo(-1.9);
  play.update(.20);
  assert.ok(s.lookout.weight>0&&s.lookout.weight<1);
  assert.equal(until(play,atRest).route.x,-1.9);
  assert.equal(s.lookout,null);
});

test('interrupting a swat draws the paw back before lowering the wrist',()=>{
  for(const age of [5.33,5.5,5.75]){
    assert.ok(watchWindow(age).pose.swat>0);
    const returning=watchWindow(age,.82).pose;
    assert.equal(returning.swat,0);
    assert.equal(returning.raise,1);
    assert.equal(watchWindow(age,.30).pose.raise,0);
  }
});

test('reduced motion reaches a destination without walking, bouncing or swatting',()=>{
  const play=createPlay(paw,true);
  play.goTo(2);
  assert.equal(play.update(.03).route.x,2);
  play.chase();
  const s=play.update(.03);
  assert.ok(!s.route.active&&s.route.x<0);
  assert.equal(s.ball.height,0);
  assert.equal(s.phase,'rest');
  play.watch();play.update(.04);
  assert.equal(s.lookout,null);
  until(play,atRest);
});
