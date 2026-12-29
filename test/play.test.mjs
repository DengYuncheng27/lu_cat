import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createPlay,contactTime,watchWindow} from '../src/play.js';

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
