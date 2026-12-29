import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCompanion,sampleVisit} from '../src/companion.js';

function click(cat,side=1){
  cat.touch({gesture:'press'},side);
  cat.update(.08);
  cat.touch({gesture:'tap'},side);
}

test('three contacts wake her, not the release or a hand held still',()=>{
  const cat=createCompanion();
  assert.equal(cat.state.phase,'sleep');
  cat.touch({gesture:'hover'},1);
  assert.equal(cat.update(.1).ear,0);
  click(cat,-1);
  assert.equal(cat.state.earSide,-1);
  assert.ok(cat.state.ear>.9);
  for(let i=0;i<36;i++){
    cat.touch({gesture:'hold'},1);
    cat.update(.08);
  }
  assert.equal(cat.state.touches,1);
  click(cat);
  assert.equal(cat.state.touches,2);
  assert.ok(cat.state.asleep);
  click(cat);
  assert.equal(cat.state.phase,'wake');
});

test('slow strokes accumulate distance, small tremors and old touches do not',()=>{
  const cat=createCompanion();
  const brush=(count,dx)=>{
    for(let i=0;i<count;i++){
      cat.update(.025);
      cat.touch({gesture:'stroke',dx},1);
    }
  };
  click(cat);
  cat.update(6);
  brush(20,.0003);
  assert.equal(cat.state.touches,0);
  brush(12,.0025);
  brush(45,.007);
  assert.equal(cat.state.touches,1);
  brush(24,-.007);
  assert.equal(cat.state.touches,2);
  brush(24,.007);
  assert.equal(cat.state.phase,'wake');
});

test('a press followed by a drag is one stroke, a new short pass is a second',()=>{
  const cat=createCompanion();
  cat.touch({gesture:'press'},1);
  for(let i=0;i<25;i++){
    cat.update(.04);
    cat.touch({gesture:'stroke',dx:.011},1);
  }
  assert.equal(cat.state.touches,1);
  cat.update(.5);
  cat.touch({gesture:'stroke',dx:.05},1);
  assert.equal(cat.state.touches,2);
});

test('a visit runs once, keeps one forepaw down, then restores ordinary play',()=>{
  for(const rate of [10,60]){
    const cat=createCompanion(),seen=new Set();
    cat.wake();
    let licks=0,out=false;
    for(let i=0;i<17*rate;i++){
      const s=cat.update(1/rate);
      seen.add(s.phase);
      const p=s.pose;
      if(p.tongue>.2&&!out)licks++;
      out=p.tongue>.2;
      if(out)assert.ok(p.wash>.95);
      assert.ok(!(p.liftR&&(p.liftL||p.wash)));
      assert.ok(p.sit+p.stand<=1.000001);
      assert.ok(Object.values(p).every(Number.isFinite));
      if(s.phase==='wash')assert.equal(cat.wake(),false);
    }
    assert.deepEqual([...seen],['wake','stretch','sit','wash','walk','approach','greet','settle','idle']);
    assert.equal(licks,3);
    assert.ok(cat.state.attentive);
    assert.equal(cat.state.weight,0);
    cat.update(90);
    cat.interest();
    assert.equal(cat.update(15).phase,'idle');
    assert.equal(cat.update(86).phase,'sleep');
  }
});

test('each stretched paw stays out until its own lift and does not slide back',()=>{
  const first=sampleVisit(1.8);
  assert.ok(first.extendL>first.extendR);
  for(let i=100;i<=255;i++){
    const p=sampleVisit(i/100);
    for(const side of ['L','R']){
      const extension=p['extend'+side];
      if(extension>0&&extension<1)assert.ok(p['lift'+side]>0);
    }
  }
  assert.ok(sampleVisit(1.4).brace>.9);
  assert.ok(sampleVisit(2.6).arch>.9);
  for(const t of [2.6,2.9,3.15]){
    const p=sampleVisit(t);
    assert.equal(p.extendL,1);
    assert.equal(p.extendR,1);
  }
  const between=sampleVisit(3.8);
  assert.equal(between.plantL,1);
  assert.equal(between.extendR,1);
  assert.equal(between.liftL+between.liftR,0);
  for(let i=0;i<=380;i++){
    const p=sampleVisit(2.6+i/200);
    for(const side of ['L','R']){
      const plant=p['plant'+side];
      assert.equal(p['extend'+side]+plant,1);
      if(plant>0&&plant<1)assert.ok(p['lift'+side]>0);
    }
  }
});

test('grooming leads with the chin, then the tongue, then the wrist',()=>{
  const chin=sampleVisit(5.47),lick=sampleVisit(5.55),roll=sampleVisit(5.68);
  assert.ok(chin.lick>chin.tongue&&chin.tongue>chin.dab);
  assert.ok(lick.tongue>.95&&lick.dab<.4);
  assert.ok(roll.dab>.95&&roll.tongue<.6);
});

test('the hips follow the chest up and fold first without retracing the greeting',()=>{
  const up=sampleVisit(8.28),down=sampleVisit(14.3);
  assert.ok(up.stand>up.hips&&up.hips>0);
  assert.ok(down.stand>down.hips&&down.hips>0);
  assert.equal(sampleVisit(14.7).hips,0);
  const channels=['sit','stand','hips','stretch','arch','brace','bow','wash','rest'];
  const travel=['forward','follow','left','right','backLeft','backRight'];
  const midStep=x=>x>0&&x<1;
  let prev=sampleVisit(0);
  for(let i=1;i<=1570;i++){
    const p=sampleVisit(i/100);
    assert.ok(!midStep(p.backLeft)||!midStep(p.backRight));
    for(const key of channels)assert.ok(Math.abs(p[key]-prev[key])<.03,key+' changed too quickly');
    for(const key of travel){
      assert.ok(p[key]>=prev[key],key+' reversed');
      if(i>=980)assert.equal(p[key],1);
    }
    // Stay planted throughout the greeting. On the way down, move each
    // forepaw to its resting spot before the chest reaches the cushion.
    if(i>=980&&i<=1403)assert.equal(p.liftL+p.liftR,0);
    if(i>=1403){
      assert.equal(p.liftL*p.liftR,0);
      for(const side of ['L','R']){
        const braced=p['braced'+side];
        assert.ok(braced<=prev['braced'+side]);
        assert.equal(midStep(braced),p['lift'+side]>0);
      }
    }
    if(i>=815&&i<=955)assert.ok(p.follow<=p.forward);
    prev=p;
  }
  for(const key of channels)assert.equal(prev[key],0);
  assert.equal(prev.bracedL+prev.bracedR+prev.liftL+prev.liftR,0);
});

test('sleep interrupts any visit smoothly, without replaying an old greeting',()=>{
  for(const t of [1.9,4,5.6,8.4,9.55,11.7,14.8]){
    const cat=createCompanion();
    cat.wake();
    cat.update(t);
    cat.sleep();
    const s=cat.update(.2);
    assert.equal(s.phase,'sleep');
    assert.ok(s.weight>0&&s.weight<1);
    assert.deepEqual(s.pose,sampleVisit(t));
    cat.update(1.5);
    assert.equal(s.weight,0);
    assert.equal(s.progress,0);
    assert.ok(cat.wake());
    assert.equal(s.phase,'wake');
  }
});

test('reduced motion and the explicit hand shortcut skip the large movements',()=>{
  for(const quiet of [true,false]){
    const cat=createCompanion(quiet);
    cat.wake(!quiet);
    assert.equal(cat.update(5.4).phase,'idle');
    assert.equal(cat.state.weight,0);
    assert.ok(cat.state.attentive);
  }
});
