import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Bone,Group,Vector3} from 'three';
import {createForeLimb} from '../src/fore-limb.js';
import {createMuscles} from '../src/muscles.js';

const v=(x,y,z)=>new Vector3(x,y,z);
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} ≠ ${b}`);

// Synthetic rig, with the skin helpers parented to the root. Control joints
// are deliberately separate so the deformation must use their world poses.
function fixture(){
  const model=new Group(),bones={},rest={},forward=v(0,0,1);
  const anatomy={
    fore:[[0,.21,0],[0,.13,-.024],[0,.052,.02],[0,.015,.031]],
    hind:[[0,.22,0],[0,.15,.055],[0,.068,-.01],[0,.014,.016]],
    yaw:{foreL:0,foreR:0,hindL:0,hindR:0}
  };
  function add(name,p=new Vector3(),parent=model){
    const b=bones[name]=new Bone();
    rest[name]=p.clone();
    parent.add(b);
    b.position.copy(p);
  }
  for(const key of ['root','spine','chest','neck','head'])add(key);
  for(const name of ['sacrum','loin','lumbar','ribs','sternum','ruffBase','nape'])add(name,undefined,bones.root);
  for(const side of ['L','R']){
    for(const [kind,names] of [['fore',['foreUpper','foreLower','pastern','paw']],
      ['hind',['hindUpper','hindLower','hindPastern','hindPaw']]]){
      names.forEach((key,i)=>{
        const [,y,z]=anatomy[kind][i];
        add(key+side,v(side==='L'?.052:-.052,y,z));
      });
    }
    for(const name of ['scapula','deltoid','triceps','olecranon','brachioradialis','carpus','metacarpal',
      'gluteus','quadriceps','bicepsFemoris','patella','gastrocnemius','calcaneus','metatarsal']){
      add(name+side,undefined,bones.root);
    }
  }
  const skin=new Group(),weights=skin.morphTargetInfluences=[0,0,.32];
  skin.morphTargetDictionary={Lifted:0,Resting:1,Other:2};
  model.add(skin);
  const fore=createForeLimb({rest,forward});
  const shape={hips:0,stretch:0,stand:0,sit:0,walk:0};
  const solve=createMuscles({model,rest,fore,bones,forward,shape,anatomy});
  const step=()=>{model.updateMatrixWorld(true);solve(1/60)};
  return {step,weights,shape,bones,fore,model};
}

test('skin support transfers between cushion, lifted pelvis and free stride',()=>{
  const {step,weights,shape}=fixture();
  step();
  assert.deepEqual(weights,[0,1,.32]);
  shape.hips=.75;
  step();
  assert.deepEqual(weights,[.75,.25,.32]);
  shape.hips=0;shape.walk=1;
  step();
  assert.deepEqual(weights,[0,0,.32]);
});

test('leg volume follows length and tension independently of paw placement',()=>{
  const {step,fore,shape,bones:b}=fixture();
  shape.walk=1;
  const planted=b.pawL.position.clone();
  step();
  const initial=b.tricepsL.scale.x;
  fore.L.extension=1;
  step();
  const beginning=b.tricepsL.scale.x;
  assert.ok(beginning>initial);
  step();
  assert.ok(b.tricepsL.scale.x>beginning);
  near(b.tricepsR.scale.x,initial);
  near(b.pawL.position.distanceTo(planted),0);

  const calf=b.gastrocnemiusL.scale.clone(),pad=b.hindPawL.position.clone();
  b.hindPasternL.position.y+=.012;
  const joint=b.hindPasternL.position.clone();
  step();
  assert.ok(b.gastrocnemiusL.scale.y<calf.y&&b.gastrocnemiusL.scale.z>calf.z);
  near(b.gastrocnemiusR.scale.y,1);
  near(b.hindPasternL.position.distanceTo(joint),0);
  near(b.hindPawL.position.distanceTo(pad),0);
  const heel=b.calcaneusL.position.clone().sub(joint);
  near(heel.x,0);
  assert.ok(heel.y>.003&&heel.y<=.004);
  assert.ok(heel.z<-.006&&heel.z>=-.0075);
  const foot=b.metatarsalL.position.clone().sub(joint.clone().lerp(pad,.5));
  assert.ok(heel.z<foot.z&&foot.z<0);

  shape.walk=0;
  step();
  near(b.calcaneusL.position.distanceTo(b.hindPasternL.position),0);
});

test('turning the whole model or pelvis does not offset the knee cap',()=>{
  const {step,bones:b,model}=fixture();
  model.scale.setScalar(4);
  model.position.set(1,0,3);
  model.rotation.y=-1.5;
  b.root.position.set(-.2,.35,.04);
  b.root.rotation.set(.24,.8,.1);
  step();
  for(const side of ['L','R']){
    const cap=b['patella'+side].getWorldPosition(v());
    near(cap.distanceTo(b['hindLower'+side].getWorldPosition(v())),0);
  }
  for(const bone of Object.values(b))assert.ok(bone.matrixWorld.elements.every(Number.isFinite));
});
