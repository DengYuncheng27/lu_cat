import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Bone,Group,Vector3} from 'three';
import {createPosture} from '../src/posture.js';
import {contactTime,watchWindow} from '../src/play.js';

// A synthetic folded rig with both elbow joints, independent of the GLB.
function reach(){
  const actor=new Group(),unit=new Group(),model=new Group(),bones={},rest={};
  actor.add(unit);unit.add(model);
  unit.scale.setScalar(4.6);
  function joint(name,parent,x,y,z){
    const bone=bones[name]=new Bone();
    bone.name=name;
    (bones[parent]||model).add(bone);
    rest[name]=new Vector3(x,y,z);
    bone.position.copy(rest[name]).sub(rest[parent]||new Vector3());
  }
  joint('root',null,0,.095,-.15);
  joint('spine','root',0,.088,-.1);
  joint('chest','spine',0,.106,-.055);
  joint('neck','chest',-.024,.135,-.015);
  joint('head','neck',-.054,.157,.025);
  joint('tail','root',0,.09,-.17);
  for(const [s,k] of [['L',1],['R',-1]]){
    joint('foreUpper'+s,'chest',k*.055,.105,-.055);
    joint('foreLower'+s,'foreUpper'+s,k*.071,.039,-.043);
    joint('pastern'+s,'foreLower'+s,k*.047,.020,.024);
    joint('paw'+s,'pastern'+s,k*.023,.015,.056);
    joint('hindUpper'+s,'root',k*.048,.108,-.145);
    joint('hindLower'+s,'hindUpper'+s,k*.074,.073,-.078);
    joint('hindPastern'+s,'hindLower'+s,k*.089,.034,-.164);
    joint('hindPaw'+s,'hindPastern'+s,k*.101,.018,-.097);
  }
  const posture=createPosture(model,bones,{tailBones:['tail'],targets:{nose:[-.07,.14,.07]}});
  const bind=Object.values(bones).map(b=>[b,b.position.clone()]);
  return (age,direction=0)=>{
    for(const [b,p] of bind){b.position.copy(p);b.quaternion.identity()}
    if(direction)posture.apply({weight:0},0,{phase:'strike',age,direction,swipe:1,route:{active:false}});
    else posture.apply(watchWindow(age));
    const point=name=>model.worldToLocal(bones[name].getWorldPosition(new Vector3()));
    return {head:point('head'),foot:point('pawL'),wrist:point('pasternL'),support:point('pawR')};
  };
}

test('the butterfly reach keeps the lifted wrist outside the bib on both passes',()=>{
  const pose=reach(),base=pose(4.45);
  for(const age of [5.19,5.94]){
    const {wrist,head,foot,support}=pose(age);
    assert.ok(wrist.x-head.x>.05&&wrist.z-head.z>.09);
    assert.ok(Math.abs(wrist.distanceTo(foot)-.04)<1e-7);
    assert.ok(support.distanceTo(base.support)<1e-7);
  }
  const target=new Vector3(-.33,1.25,1.14);
  assert.ok(pose(5.5).foot.multiplyScalar(4.6).distanceTo(target)<1e-7);
  assert.ok(pose(6.8).foot.distanceTo(base.foot)<1e-7);
});

test('a leftward ball windup tucks the wrist and releases before impact',()=>{
  const pose=reach(),wind=pose(.38,-1),contact=pose(contactTime,-1);
  assert.ok(wind.wrist.y<wind.foot.y-.01);
  assert.ok(Math.abs(wind.wrist.distanceTo(wind.foot)-contact.wrist.distanceTo(contact.foot))<1e-7);
  const other=pose(contactTime,1);
  assert.ok(contact.foot.z>pose(0,-1).foot.z+.017);
  assert.ok(wind.head.y>pose(0,-1).head.y+.016);
  assert.ok(contact.head.y>other.head.y+.012);
  assert.ok(Math.abs(contact.foot.y-other.foot.y)<1e-7);
  assert.ok(Math.abs(contact.wrist.y-other.wrist.y)<1e-7);
  assert.ok(pose(1.7,-1).foot.distanceTo(pose(0,-1).foot)<1e-7);
  assert.ok(pose(1.7,-1).head.distanceTo(pose(0,-1).head)<1e-7);
});

test('the seated lift and return keep the paws under the descending chest',()=>{
  const pose=reach(),start=pose(0);
  for(const [a,b] of [[.25,1.6],[8.4,9.85]]){
    let left=0,right=0;
    for(let t=a;t<=b;t+=1/60){
      const {foot,support}=pose(t);
      const l=foot.y-start.foot.y,r=support.y-start.support.y;
      left=Math.max(l,left);right=Math.max(r,right);
      assert.ok(Math.min(l,r)<1e-7);
    }
    for(const peak of [left,right])assert.ok(peak>.015&&peak<.018);
  }
});
