import {test} from 'node:test';
import assert from 'node:assert/strict';
import {BoxGeometry,DoubleSide,Mesh,MeshBasicMaterial,Raycaster,Vector3} from 'three';
import {mobileBudget} from '../src/render-budget.js';
import {contactRay} from '../src/hand-surface.js';

test('resolution follows sustained load, with slower recovery and a pixel limit',()=>{
  const budget=mobileBudget(),ratio=()=>budget.pixelRatio(390,844,3);
  const run=(frames,ms)=>{for(let i=0;i<frames;i++)budget.sample(ms)};
  assert.equal(ratio(),1.5);
  assert.equal(budget.pixelRatio(390,844,1),1);
  assert.ok(budget.pixelRatio(1024,1366,3)**2*1024*1366<=850001);
  run(1,1500);run(88,16);
  assert.equal(ratio(),1.5);
  run(30,50);
  assert.equal(ratio(),1.25);
  run(90,50);
  assert.equal(ratio(),1);
  run(3*69,22);
  assert.equal(ratio(),1);
  run(69,22);
  assert.equal(ratio(),1.25);
});

test('shadow passes yield to contact work but both keep refreshing under load',()=>{
  const budget=mobileBudget();
  assert.equal(budget.shadow(0),'sun');
  assert.equal(budget.shadow(16,true),undefined);
  assert.equal(budget.shadow(32),'seat');
  assert.equal(budget.shadow(48),undefined);
  const passes=Array.from({length:30},(_,i)=>budget.shadow(60+i*40,true));
  for(const name of ['sun','seat'])assert.ok(passes.filter(pass=>pass===name).length>=6);
});

test('touch picking matches the two-sided mesh from each axis and near edges',()=>{
  const geometry=new BoxGeometry(2,2,2,6,6,6);
  geometry.computeBoundingBox();
  const mesh=new Mesh(geometry,new MeshBasicMaterial({side:DoubleSide}));
  const fast=contactRay(mesh);
  const ray=new Raycaster();
  for(const origin of [[0,0,4],[0,-4,0],[4,0,0],[-2,3,-5]]){
    for(const x of [-1.01,-1,-.125,0,1,1.01]){
      ray.ray.origin.fromArray(origin);
      ray.ray.lookAt(new Vector3(x,.25,.5));
      const expected=ray.intersectObject(mesh),actual=[];
      fast(ray,actual);
      actual.sort((a,b)=>a.distance-b.distance);
      assert.equal(actual.length,expected.length);
      for(let i=0;i<actual.length;i++){
        assert.ok(actual[i].point.distanceTo(expected[i].point)<1e-8);
        for(const k of ['a','b','c'])assert.equal(actual[i].face[k],expected[i].face[k]);
      }
    }
  }
});
