import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Quaternion,Vector3} from 'three';
import {createForeLimb} from '../src/fore-limb.js';

const v=(x,y,z)=>new Vector3(x,y,z);
const close=(value,target)=>assert.ok(Math.abs(value-target)<1e-8,`${value} ≠ ${target}`);
function fixture(){
  const rest={},forward=v(0,0,1);
  for(const [k,side] of [[1,'L'],[-1,'R']]){
    rest['foreUpper'+side]=v(k*.055,.104,0);
    rest['foreLower'+side]=v(k*.068,.034,-.009);
    rest['pastern'+side]=v(k*.044,.018,.077);
    rest['paw'+side]=v(k*.042,.015,.116);
  }
  return {rest,fore:createForeLimb({rest,forward})};
}
function stride(fore,k,z,lift=0,turn=0,blend=.45,step={}){
  const shoulder=v(k*.056,.206,0),foot=v(k*.063,.015+.026*lift,z),original=foot.clone();
  const leg={gather:1,blend,...step};
  const j={feet:{pawL:leg,pawR:leg}};
  const arm=fore.walk(k,{j,h:1,shoulder,foot,lift,turn});
  close(foot.distanceTo(original),0);
  close(arm.shoulder.distanceTo(arm.elbow),.082);
  close(arm.elbow.distanceTo(arm.wrist),.094);
  close(arm.wrist.distanceTo(foot),.040);
  return arm;
}

test('folded shoulders and all skin anchors return exactly to bind',()=>{
  const {fore,rest}=fixture();
  const points=['blade','deltoid','triceps','forearm'];
  const initial=points.map(key=>fore.L[key].clone());
  stride(fore,1,.078);
  fore.reset();
  for(const side of ['L','R']){
    const arm=fore[side];
    close(arm.shoulder.distanceTo(rest['foreUpper'+side]),0);
    close(arm.elbow.distanceTo(rest['foreLower'+side]),0);
    close(arm.wrist.distanceTo(rest['pastern'+side]),0);
    for(const key of ['bladeRotation','upperRotation','forearmRotation']){
      close(arm[key].angleTo(new Quaternion()),0);
    }
  }
  points.forEach((key,i)=>close(fore.L[key].distanceTo(initial[i]),0));
});

test('the scapular border glides less than the socket as the paw rolls over',()=>{
  const {fore}=fixture();
  for(const k of [1,-1]){
    const arm=stride(fore,k,-.025);
    const start=arm.shoulder.z,border=arm.blade.z,angle=arm.bladeRotation.clone();
    assert.ok(arm.wrist.z>-.025);
    stride(fore,k,.097);
    assert.ok(arm.wrist.z<.097);
    const glide=arm.blade.z-border,travel=arm.shoulder.z-start;
    assert.ok(glide>.003&&glide<.011);
    assert.ok(travel>.023&&travel<.045&&travel>3*glide);
    assert.ok(arm.bladeRotation.angleTo(angle)>.3);
    const support=stride(fore,k,.036).blade.y;
    assert.ok(arm.load>.9);
    stride(fore,k,.036,1);
    assert.ok(arm.blade.y<support-.005);
    close(arm.load,0);
  }
});

test('the triceps prepares for landing before the paw carries weight',()=>{
  const {fore}=fixture();
  for(const k of [1,-1]){
    const arm=stride(fore,k,.047,.72,0,.2);
    const {load,extension}=arm;
    close(load,extension);
    stride(fore,k,.047,.72,0,.93);
    close(arm.load,load);
    assert.ok(arm.extension>extension+.4);
  }
});

test('the wrist folds ahead of the paw, opens, then yields under load',()=>{
  const {fore}=fixture();
  for(const k of [1,-1]){
    const curl=stride(fore,k,.025,.8,0,.2,{curl:.72});
    assert.ok(curl.wrist.z>.025);
    const reach=stride(fore,k,.075,.6,0,.7,{curl:-.12});
    assert.ok(reach.wrist.z<.056);
    const weight=stride(fore,k,.01,0,0,1,{press:1}).shoulder.clone();
    const push=stride(fore,k,.01,0,0,1,{push:1}).shoulder;
    assert.ok(push.y>weight.y+.006&&push.z>weight.z+.004);
  }
});

test('the shoulder gives a low elbow clearance without stretching either bone',()=>{
  const {fore,rest}=fixture();
  const shoulder=v(.055,.099,0),elbow=v(),wrist=v(.044,.021,.088),foot=v(.042,.015,.128);
  const a=rest.foreUpperL.distanceTo(rest.foreLowerL),b=rest.foreLowerL.distanceTo(rest.pasternL);
  fore.pose(1,{shoulder,elbow,wrist,foot,extend:.52});
  assert.ok(shoulder.y>.099&&elbow.y>.028);
  close(shoulder.distanceTo(elbow),a+.52*(.082-a));
  close(elbow.distanceTo(wrist),b+.52*(.094-b));
  close(foot.distanceTo(v(.042,.015,.128)),0);
});

test('inside and outside turns keep paw targets and elbow bend under reach limits',()=>{
  const {fore}=fixture();
  for(const k of [1,-1])for(const turn of [-1.1,0,1.1]){
    for(const z of [-.095,.033,.181]){
      const arm=stride(fore,k,z,0,turn);
      const angle=arm.shoulder.clone().sub(arm.elbow).angleTo(arm.wrist.clone().sub(arm.elbow));
      assert.ok(angle>1.42&&angle<2.82);
    }
  }
});

test('the elbow stays below the shoulder as a swat crosses shoulder height',()=>{
  const {fore}=fixture();
  let previous;
  for(let i=-40;i<=40;i++){
    const shoulder=v(.055,.18,0),elbow=v(),wrist=v(.03,.18+i*.001,.112);
    const foot=wrist.clone().add(v(-.014,.016,.035)),original=foot.clone();
    fore.pose(1,{shoulder,elbow,wrist,foot,sit:1,raise:1,swat:.5});
    close(foot.distanceTo(original),0);
    close(wrist.distanceTo(foot),.040);
    close(fore.L.load,0);
    assert.ok(elbow.y<shoulder.y-.017);
    if(previous)assert.ok(elbow.distanceTo(previous)<.002);
    previous=elbow;
  }
});

test('a paw reaching directly sideways still has a bent elbow',()=>{
  const {fore}=fixture();
  const shoulder=v(.055,.18,0),elbow=v(),wrist=v(.155,.18,0);
  const foot=wrist.clone().add(v(0,0,.040));
  fore.pose(1,{shoulder,elbow,wrist,foot,sit:1,raise:1});
  close(shoulder.distanceTo(elbow),.082);
  close(elbow.distanceTo(wrist),.094);
  assert.ok(elbow.y<shoulder.y);
});
