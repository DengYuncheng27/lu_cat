import {Matrix4,Quaternion,Vector3,MathUtils} from 'three';

const {clamp,damp,lerp,smoothstep}=MathUtils;
const up=new Vector3(0,1,0),lateral=new Vector3(1,0,0);
const vec=()=>new Vector3(),quat=()=>new Quaternion();

// Approximate the radial response of a constant-volume muscle to changes
// in attachment distance. Bound the excursion where a tendon wraps around
// a joint and the straight line is no longer a good length estimate.
function fullness(distance,neutralLength){
  return clamp(Math.sqrt(neutralLength/Math.max(.001,distance))-1,-.07,.09);
}

// Each deform bone has a neutral anatomical bind, independent of the curled
// control skeleton. Solve in model space after the breathing and touch layers.
// Mesh, individual guard hairs, shadow and picking all use this same palette.
export function createMuscles({model,bones,rest,fore,shape,forward,anatomy}){
  const inv=new Matrix4(),matrix=new Matrix4(),size=vec();
  const root=vec(),inverseRoot=quat();
  const sideAxis=new Vector3(forward.z,0,-forward.x);
  const origin=vec(),offset=vec(),axis=vec(),center=vec(),direction=vec();
  const rotation=quat(),turn=quat(),parent=quat();
  const neutral=quat().setFromUnitVectors(lateral,sideAxis);
  function read(bone,point,q){
    matrix.multiplyMatrices(inv,bone.matrixWorld);
    if(q)matrix.decompose(point,q,size);
    else point.setFromMatrixPosition(matrix);
  }
  // Helpers are siblings in the pelvis. No changes to the bind matrices or
  // nonuniform scale on a parent joint can leak into the paw or its toes.
  function set(bone,point,q,x=1,y=1,z=1){
    bone.position.subVectors(point,root).applyQuaternion(inverseRoot);
    bone.quaternion.multiplyQuaternions(inverseRoot,q);
    bone.scale.set(x,y,z);
    bone.updateMatrixWorld(true);
  }

  function leg(hind,side){
    const kind=hind?'hind':'fore',sign=side==='L'?1:-1;
    const names=hind?['hindUpper','hindLower','hindPastern','hindPaw']:['foreUpper','foreLower','pastern','paw'];
    const controls=names.map(name=>bones[name+side]),points=names.map(vec);
    const ref=anatomy[kind].map(p=>vec().fromArray(p));
    const yaw=anatomy.yaw[kind+side],arm=fore[side];
    const muscles=hind?['gluteus','quadriceps','bicepsFemoris','patella','gastrocnemius','calcaneus','metatarsal']:
      ['scapula','deltoid','triceps','olecranon','brachioradialis','carpus','metacarpal'];
    const [cap,front,back,knee,calf,hock,foot]=muscles.map(name=>bones[name+side]);
    const links=ref.slice(1).map((p,i)=>{
      const unit=ref[i].clone().sub(p),length=unit.length();
      const frame=quat().setFromUnitVectors(up,unit.normalize());
      return {unit,frame,length,ratio:1,axis:vec(),swing:quat(),q:quat()};
    });
    const [thigh,shin,ankle]=links;
    const outward=vec(),facing=vec();
    const folded=neutral.clone().multiply(thigh.frame);
    const start=vec(),end=vec();
    let tension=0;

    function belly(bone,i,t,width,depth,bulge=0,sweep=0,shift){
      const link=links[i];
      center.lerpVectors(points[i],points[i+1],t)
        .addScaledVector(outward,bulge).addScaledVector(facing,sweep);
      if(shift)center.add(shift);
      // Approximate conservation of volume along the muscle belly. The
      // flattened metapodials in the sleeping pose need their full width.
      const radius=i===2?1:clamp(1/Math.sqrt(link.ratio),.94,1.09);
      set(bone,center,link.q,width*radius,link.ratio,depth*radius);
    }
    function joint(bone,i,load,flex,shift){
      // The joint cap follows the bisector. This retains a rounded contour
      // where linear blending alone pinches the inside of a folded leg.
      rotation.slerpQuaternions(links[i].swing,links[i+1].swing,.5);
      center.copy(points[i+1]);
      if(shift)center.add(shift);
      set(bone,center,rotation,1+.043*flex+.018*load,1-.033*flex,1+.041*flex);
    }
    return dt=>{
      for(let j=0;j<4;j++)read(controls[j],points[j]);
      const [a,b,c,d]=points;
      const rise=clamp(hind?shape.walk+shape.hips+shape.stretch:shape.walk+shape.stand+shape.sit,0,1);
      const contact=1-smoothstep(d.y,ref[3].y+.001,ref[3].y+.021);
      const load=hind?contact*rise:arm.load;
      // Transfer weight into soft tissue over a few frames. The constraint
      // on the supporting paw remains immediate.
      tension=damp(tension,hind?load:arm.extension,26,dt);
      const baseYaw=lerp(yaw,hind?-.56:-.11,rise);
      turn.setFromAxisAngle(up,lerp(baseYaw,Math.atan2(forward.x,forward.z),shape.walk));
      outward.copy(lateral).applyQuaternion(turn).multiplyScalar(sign);
      facing.crossVectors(lateral,up).applyQuaternion(turn);
      for(let i=0;i<3;i++){
        const link=links[i];
        link.axis.subVectors(points[i],points[i+1]);
        link.ratio=link.axis.length()/link.length;
        link.axis.normalize();
        direction.copy(link.unit).applyQuaternion(turn);
        link.swing.setFromUnitVectors(direction,link.axis).multiply(turn);
        link.q.multiplyQuaternions(link.swing,link.frame);
      }
      const flex=clamp((1-thigh.axis.dot(shin.axis))*.78,0,1);
      const roll=clamp((1-shin.axis.dot(ankle.axis))*.79,0,1);
      const settle=1-rise;
      if(hind){
        // In a deep fold the femur lies almost sideways. The outer hip
        // stays draped across the pelvis while the thigh slides beneath.
        center.lerpVectors(a,b,.05).addScaledVector(sideAxis,sign*(.016*settle+.0018*load))
          .addScaledVector(forward,.018*settle).addScaledVector(up,-.018*settle);
        rotation.slerpQuaternions(thigh.q,folded,.80*settle+.12*rise);
        set(cap,center,rotation,1+.055*load+.16*settle,1,1+.045*flex);
        // The hamstrings span hip and knee. The calf runs from above the
        // knee to the heel, so the ankle also affects the bulge higher up.
        start.copy(a).addScaledVector(facing,-.032);
        end.lerpVectors(b,c,.19);
        const ham=fullness(start.distanceTo(end),.115)*rise;
        start.copy(b).addScaledVector(thigh.axis,.016);
        end.copy(c).addScaledVector(ankle.axis,.014);
        const calfTone=fullness(start.distanceTo(end),.098)*rise;
        belly(front,0,.46,1+.074*tension,1+.061*tension-.036*flex,.002*tension,.0033*tension);
        belly(back,0,.54,1+.067*flex+ham,1+.081*flex+ham,.002*flex,-.0036*flex);
        belly(calf,1,.39,1+.036*tension+calfTone,1+.047*roll+calfTone,.001*load,-.0028*roll);
      }else{
        // The top of the shoulder blade glides under the ruff. Its motion
        // is distinct from the deltoid and triceps below the socket.
        center.subVectors(arm.blade,arm.shoulder).add(a);
        rotation.copy(arm.bladeRotation).multiply(neutral);
        set(cap,center,rotation,1+.024*load,1+.044*load,1-.021*load);
        // Measure from the scapular border to the olecranon. Apply only the
        // offset of each forelimb anchor, retaining the live breathing pose.
        start.lerpVectors(a,center,.69).addScaledVector(facing,-.012);
        end.copy(b).addScaledVector(facing,-.011);
        const longHead=fullness(start.distanceTo(end),.116)*rise;
        offset.lerpVectors(arm.shoulder,arm.elbow,.22).sub(arm.deltoid).negate();
        belly(front,0,.22,1+.057*load,1+.033*load,0,0,offset);
        offset.lerpVectors(arm.shoulder,arm.elbow,.57).sub(arm.triceps).negate();
        belly(back,0,.57,1+.063*tension+longHead,1+.034*tension+longHead,0,0,offset);
        offset.lerpVectors(arm.elbow,arm.wrist,.34).sub(arm.forearm).negate();
        belly(calf,1,.39,1+.057*flex,1+.036*load,0,0,offset);
      }
      joint(knee,0,load,flex);
      // The point of the heel is behind and above the ankle joint.
      // Carry part of that displacement down the metatarsus. Leave
      // the pads on their footprint as the heel rises over them.
      if(hind){
        const high=shape.walk*smoothstep(ankle.axis.y,.58,.95)*(.54+.46*contact);
        offset.copy(facing).multiplyScalar(-.0075*high).addScaledVector(up,.004*high);
        joint(hock,1,contact,roll,offset);
        offset.multiplyScalar(.63).addScaledVector(up,.0016*high);
      }else joint(hock,1,contact,roll);
      belly(foot,2,.5,1+.026*contact,1-.074*settle,0,0,hind?offset:null);
    };
  }
  const limbs=[leg(false,'L'),leg(false,'R'),leg(true,'L'),leg(true,'R')];

  // One connected skin runs across the four legs and the rib cage. In the
  // curled pose the chest expands sideways against the cushion. Bring each
  // band back above its vertebra, from the sacrum up to the nape, as the
  // corresponding end rises. Keep the neck aligned with the turning head.
  function section(name,carrier,height,along){
    const source=bones[carrier],bone=bones[name],delta=rest[name].clone().sub(rest[carrier]);
    const curled=bone.quaternion.clone(),spread=bone.scale.clone();
    const standing=vec().copy(forward).multiplyScalar(along).addScaledVector(up,height);
    const rear=carrier==='root',waist=carrier==='spine',top=carrier==='head';
    return ()=>{
      const wa=shape.walk,front=shape.sit+shape.stand,hind=shape.hips+shape.stretch;
      const w=clamp(wa+(rear?hind:waist?.49*hind+.31*front:front),0,1);
      read(source,origin,parent);
      offset.lerpVectors(delta,standing,wa);
      if(name==='sacrum')offset.addScaledVector(forward,.011*(1-wa))
        .addScaledVector(sideAxis,-.011*(1-wa)).addScaledVector(up,-.013*(1-wa));
      center.copy(offset).applyQuaternion(parent).add(origin);
      rotation.copy(curled);
      if(!top)rotation.slerp(neutral,wa);
      rotation.premultiply(parent);
      set(bone,center,rotation,lerp(spread.x,1,w),lerp(spread.y,1,w),lerp(spread.z,1,w));
    };
  }
  const trunk=[
    section('sacrum','root',.010,-.038),
    section('loin','root',.010,.020),
    section('lumbar','spine',.016,.002),
    section('ribs','chest',.015,-.045),
    section('sternum','chest',.019,.013),
    section('ruffBase','neck',.015,0),
    section('nape','head',-.007,-.008)
  ];
  const patches=[];
  model.traverse(mesh=>{
    const keys=mesh.morphTargetDictionary;
    if(keys?.Resting!==undefined||keys?.Lifted!==undefined)patches.push(mesh);
  });
  return (dt=0)=>{
    const lifted=clamp(shape.hips+shape.stretch,0,1);
    // The same two corrective poses are sampled on the guard hairs. A full
    // walking stride uses the neutral coat, with no cushion compression.
    for(const mesh of patches){
      const keys=mesh.morphTargetDictionary,weights=mesh.morphTargetInfluences;
      if(keys.Resting!==undefined)weights[keys.Resting]=(1-shape.walk)*(1-lifted);
      if(keys.Lifted!==undefined)weights[keys.Lifted]=lifted;
    }
    inv.copy(model.matrixWorld).invert();
    read(bones.root,root,inverseRoot);
    inverseRoot.invert();
    for(const update of trunk)update();
    for(const update of limbs)update(dt);
  };
}
