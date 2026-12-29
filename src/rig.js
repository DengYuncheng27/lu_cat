import * as T from 'three';
import {attention,followBall} from './attention.js';
import {createCaress} from './caress.js';
import {installEyes} from './eyes.js';
import {fitFurTouch} from './fur-touch.js';
import {contactRay} from './hand-surface.js';
import {createRestMotion} from './rest-motion.js';
import {createCompanion} from './companion.js';
import {createPosture} from './posture.js';
import {bindSurface} from './surface.js';

const clamp=T.MathUtils.clamp;
const joints=['pawL','pawR','hindPawL','hindPawR','earL','earR','tail','tailTip'];
const partText={earL:'左耳转了转',earR:'右耳转了转',pawL:'左前爪轻轻收起',pawR:'右前爪轻轻收起',hindPawL:'左后爪蜷了一下',hindPawR:'右后爪蜷了一下',tail:'尾巴轻轻摆动',tailTip:'尾尖打了个弯',head:'把脸凑近你的手',chin:'抬起下巴',body:'肩背轻轻贴向你的手',nose:'凑近闻了闻'};
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t)};
const v=new T.Vector3(),q=new T.Quaternion(),eu=new T.Euler();

// Contact is sampled many times per frame when finding an unobstructed
// cheek or paw. Evaluate each weighted vertex once for that pose and reuse
// the world-space triangles across the whole group of pointer queries.
function pickMesh(mesh,mat,transforms,mobile){
  const geo=mesh.geometry,source=geo.attributes.position;
  if(!geo.boundingBox)geo.computeBoundingBox();
  const {x,y,z}=geo.boundingBox.getSize(new T.Vector3());
  // Face samples also frame the close-up and separate nose and chin hits.
  const density=mesh.name==='Plume'?(mobile?32:50):(mobile?16:29);
  const step=Math.max(x,y,z)/(mesh.name==='Mikan_Face'?43:density);
  const cells=new Map(),remap=new Uint32Array(source.count);
  const chosen=[],index=[],positions=[],joints=[],weights=[];
  const ji=geo.attributes.skinIndex,wt=geo.attributes.skinWeight;
  for(let i=0;i<source.count;i++){
    const a=source.getX(i),b=source.getY(i),c=source.getZ(i);
    const cell=Math.round(a/step)*1048576+Math.round(b/step)*1024+Math.round(c/step);
    let j=cells.get(cell);
    if(j===undefined){
      j=chosen.length;cells.set(cell,j);chosen.push(i);positions.push(a,b,c);
      for(let k=0;k<4;k++){
        joints.push(ji.getComponent(i,k));weights.push(wt.getComponent(i,k));
      }
    }
    remap[i]=j;
  }
  const ids=geo.index.array;
  for(let i=0;i<ids.length;i+=3){
    const a=remap[ids[i]],b=remap[ids[i+1]],c=remap[ids[i+2]];
    if(a!==b&&a!==c&&b!==c)index.push(a,b,c);
  }
  const proxyGeo=new T.BufferGeometry(),world=new Float32Array(positions.length);
  proxyGeo.setAttribute('position',new T.BufferAttribute(world,3));
  proxyGeo.setIndex(index);
  const pick=new T.Mesh(proxyGeo,mat);
  pick.name=mesh.name;
  const box=proxyGeo.boundingBox=new T.Box3();
  proxyGeo.boundingSphere=new T.Sphere();
  if(mobile)pick.raycast=contactRay(pick);
  const morph=mesh.name.startsWith('Lids')||mesh.morphTargetDictionary?.Resting!==undefined||
    mesh.morphTargetDictionary?.Lifted!==undefined,vec=new T.Vector3();
  function sync(){
    box.makeEmpty();
    for(let i=0,k=0;i<chosen.length;i++,k+=3){
      let px=positions[k],py=positions[k+1],pz=positions[k+2];
      if(morph){
        T.Mesh.prototype.getVertexPosition.call(mesh,chosen[i],vec);
        px=vec.x;py=vec.y;pz=vec.z;
      }
      let u=0,v=0,w=0;
      const end=i*4+4;
      for(let j=i*4;j<end;j++){
        const a=weights[j];if(!a)continue;
        const m=transforms[joints[j]].elements;
        u+=a*(m[0]*px+m[4]*py+m[8]*pz+m[12]);
        v+=a*(m[1]*px+m[5]*py+m[9]*pz+m[13]);
        w+=a*(m[2]*px+m[6]*py+m[10]*pz+m[14]);
      }
      world[k]=u;world[k+1]=v;world[k+2]=w;
      box.expandByPoint(vec.fromArray(world,k));
    }
    box.getBoundingSphere(proxyGeo.boundingSphere);
  }
  return {pick,sync,labels:chosen.map((_,i)=>mesh.skeleton.bones[joints[i*4]].name)};
}

export function createRig(model,clips,profile,onReaction=()=>{},mobile=false,light){
  const bones={},renderMeshes=[];
  model.traverse(o=>{if(o.isBone)bones[o.name]=o;if(o.isMesh)renderMeshes.push(o)});
  const tail=profile.tailBones.map(name=>bones[name]);
  const allBones=Object.values(bones);
  const basePose=allBones.map(b=>({
    bone:b,position:b.position.clone(),rotation:b.quaternion.clone(),bind:b.quaternion.clone()
  }));
  const paws=['L','R'].map(side=>{
    const elbow=bones['foreLower'+side];
    return {elbow,bind:elbow.position.clone(),anchor:model.worldToLocal(elbow.getWorldPosition(new T.Vector3()))};
  });
  const upperRotation=new T.Quaternion(),spaceRotation=new T.Quaternion();
  function followCushion(){
    // Cancel only the inherited shoulder displacement. The authored reach,
    // wrist turn and toe articulation can still lift a paw off the cushion.
    model.getWorldQuaternion(spaceRotation);
    for(const {elbow,bind,anchor} of paws){
      v.copy(elbow.position).sub(bind).add(anchor);
      model.localToWorld(v);
      elbow.position.copy(elbow.parent.worldToLocal(v));
      elbow.parent.getWorldQuaternion(upperRotation).invert().multiply(spaceRotation);
      elbow.quaternion.premultiply(upperRotation);
    }
  }
  const tailParts=new Map(tail.map((b,i)=>[b.name,i>=tail.length*.65?'tailTip':'tail']));
  function label(name){
    const side=name.slice(-1);
    if(/^(foreLower|pastern|paw|toe|brachioradialis|carpus|metacarpal)/.test(name))return 'paw'+side;
    if(/^(hindLower|hindPastern|hindPaw|gastrocnemius|calcaneus|metatarsal)/.test(name))return 'hindPaw'+side;
    return tailParts.get(name)||'body';
  }
  const pickers=[],partByObject=new Map(),refs={};
  const pickMaterial=new T.MeshBasicMaterial({side:T.DoubleSide});
  const skin=renderMeshes[0].skeleton;
  const surface=profile.anatomy?.surface;
  const relaxSkin=surface&&bindSurface(skin,renderMeshes,surface);
  const transforms=skin.bones.map(()=>new T.Matrix4()),samplers=[];
  const posture=createPosture(model,bones,profile);
  let dirty=true;
  function syncContacts(){
    if(!dirty)return;
    model.updateMatrixWorld(true);
    for(let j=0;j<transforms.length;j++){
      transforms[j].multiplyMatrices(skin.bones[j].matrixWorld,skin.boneInverses[j]);
    }
    for(const sync of samplers)sync();
    dirty=false;
  }
  let triangles=0;
  for(const mesh of renderMeshes){
    const geo=mesh.geometry;
    triangles+=(geo.index?.count||geo.attributes.position.count)/3;
    mesh.frustumCulled=false;
    mesh.castShadow=mesh.receiveShadow=true;
    if(mesh.userData.detail){
      mesh.castShadow=false;
      if(mesh.userData.detail==='whiskers')mesh.receiveShadow=false;
      continue;
    }
    // Only the actual skin and front of the eye are needed for contact.
    if(mesh.name.startsWith('Pupil'))continue;
    const {pick:proxy,sync,labels:owners}=pickMesh(mesh,pickMaterial,transforms,mobile);
    samplers.push(sync);pickers.push(proxy);
    const fixed=mesh.userData.part,labels=owners.map(name=>fixed||label(name));
    const stride=Math.max(1,Math.floor(labels.length/72));
    for(let i=0;i<labels.length;i+=stride)(refs[labels[i]]??=[]).push([proxy,i]);
    partByObject.set(proxy,{fixed,labels});
  }
  function classify(hit){
    const {fixed,labels}=partByObject.get(hit.object);
    if(fixed)return fixed;
    const {a,b,c}=hit.face;
    return labels[a]===labels[b]||labels[a]===labels[c]?labels[a]:labels[b];
  }
  // The initial camera and hit samples can be requested before the first tick.
  relaxSkin?.(posture.shape,model.matrixWorld);
  syncContacts();
  function partPoints(part){
    syncContacts();
    return (refs[part]||[]).map(([mesh,i])=>mesh.getVertexPosition(i,new T.Vector3()).applyMatrix4(mesh.matrixWorld));
  }
  const mixer=new T.AnimationMixer(model);
  const idle=mixer.clipAction(clips.find(c=>c.name==='Idle'));
  idle.play();
  const quiet=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const caress=createCaress(model,bones,profile,onReaction,quiet);
  const eyes=installEyes(model,light.uniforms);
  const watch=attention(model,quiet,posture.motion);
  const trackBall=followBall(bones);
  const restMotion=createRestMotion(bones);
  const fur=fitFurTouch(model,mobile,light.uniforms,relaxSkin?.normals);
  const headOrigin=bones.head.getWorldPosition(new T.Vector3()),up=new T.Vector3(0,1,0);
  const whiskers=['L','R'].map(side=>model.getObjectByName('Whiskers'+side));
  const poses=new Map();
  const motor=Object.fromEntries([...joints,'head','chin','body','nose'].map(k=>[k,0]));
  let time=0,callAt=-10,lastTouch=-5,lastPart='',lastGesture=null;
  let nap=1,settle=1,knead=0,kneadAt=-7,nextKnead=0,comfort=0;
  // A touched paw first withdraws, then reaches back towards that fingertip.
  const pats={L:{at:-8,dx:0},R:{at:-8,dx:0}};
  let hoverPaw='',hoverAt=0,answered=false;
  let lastStroke=-9,lastHold=-9,alert=0,breath=0,chinUntil=-5,chinRest=0;
  const napRotation=Object.entries(profile.nap.rotation),napShift=Object.entries(profile.nap.translation);
  const life=createCompanion(quiet);
  const state=Object.assign(life.state,{nap:1,knead:0,comfort:0,heading:0});
  function awakened(){
    poses.clear();
    onReaction('她醒了，慢慢抬起头','action');
  }
  function setPose(next){
    const down=next==='nap';
    if(state.asleep===down)return false;
    caress.observe(null);
    if(down){
      life.sleep();
      poses.clear();kneadAt=-7;comfort=0;chinUntil=-5;
      pats.L.at=pats.R.at=-8;
      onReaction('她把下巴搁到前爪上，慢慢睡着了','action');
    }else if(life.wake(next==='quick'))awakened();
    return true;
  }
  function pet(hit,s={}){
    fur?.touch(hit,s,caress.state.amount);
    const part=hit?.part;
    if(state.asleep){
      if(!hit||s.gesture==='hover')return;
      if(part==='nose'&&(s.gesture==='tap'||s.gesture==='press')){setPose('idle');return}
      const before=state.touches;
      const side=part.endsWith('L')?1:part.endsWith('R')?-1:hit.local[0]>-.22?1:-1;
      if(life.touch(s,side))awakened();
      else if(state.touches!==before)onReaction(state.touches===1?'耳朵动了动，眼睛还闭着':'再轻轻摸一下，她快醒了','action');
      if(state.touches!==before)lastTouch=time;
      return;
    }
    if(s.gesture!=='hover')life.interest();
    if(!state.attentive)return;
    eyes.sense(hit,s,time);
    const paw=part==='pawL'||part==='pawR'?part:'';
    if(paw!==hoverPaw){hoverPaw=paw;hoverAt=time;answered=false}
    if(paw&&state.phase==='idle'&&nap<.1&&!answered){
      const answer=pats[paw.slice(-1)];
      const waiting=s.gesture==='hover'&&time-hoverAt>.52;
      if(time-answer.at>2.3&&(waiting||s.gesture==='press'||s.gesture==='tap')){
        const goal=profile.targets[part];
        model.worldToLocal(v.fromArray(hit.point));
        if(Math.hypot(v.x-goal[0],v.z-goal[2])<.046){
          answer.at=time+(waiting?-.35:.22);
          answer.dx=clamp(v.x-goal[0],-.009,.009);
          answered=true;
        }
      }
    }
    if(!hit||s.gesture==='hover')return;
    if(!(part in motor))return;
    const gesture=s.gesture||'stroke';
    if(nap<.32){
      caress.touch(hit,gesture,time);
      if(part==='chin'&&(s.down||gesture==='scratch'))chinUntil=time+.41;
    }
    const old=poses.get(part),gap=time-lastTouch;
    const fresh=!old||time-old.start>old.duration*.90;
    if(fresh&&(part!==lastPart||gesture==='press'||gesture==='tap'||gesture==='scratch'||gap>.18||gesture==='stroke')){
      const ear=part.startsWith('ear'),tailPart=part.startsWith('tail');
      const duration=ear?.54:tailPart?1.37:part==='nose'?.65:1.02;
      const repeatRub=ear&&part===lastPart&&gap<.22&&gesture==='scratch';
      const gain=repeatRub?.39:gesture==='hold'?.57:gesture==='scratch'?1:gesture==='stroke'?.82:1;
      poses.set(part,{start:time,duration,gain});
      if(part!==lastPart||gap>.65||gesture==='press')onReaction(partText[part]||'','part');
    }
    if(state.phase==='idle'&&['chin','head','body','earL','earR'].includes(part)){
      lastStroke=time;
      if(gesture==='hold'||gesture==='scratch')lastHold=time;
    }
    lastPart=part;lastTouch=time;lastGesture=gesture;
  }
  function release(){lastGesture=null;hoverPaw='';fur?.release()}
  function call(quick=false){
    const waking=state.asleep;
    if(waking)setPose(quick?'quick':'idle');
    life.interest();
    callAt=time;
    if(!waking&&nap<.15)onReaction('她转了转耳朵，抬头望过来','action');
  }
  function prepareWalk(){
    release();caress.observe(null);
    if(state.phase!=='idle'&&!state.asleep)life.sleep();
    life.wake(true);life.interest();
    poses.clear();pats.L.at=pats.R.at=-8;
    kneadAt=callAt=lastStroke=chinUntil=-10;
    comfort=0;
  }
  function offerHand(near,sample,camera){
    if(sample?.within&&sample.speed>.02)life.interest();
    if(sample?.within&&state.progress<7.8)state.heading=clamp(3*(sample.x-.42),-1,1);
    watch.sample(sample,camera,time);
    if(sample?.down&&time<chinUntil&&sample.speed<.36)chinUntil=time+.35;
    caress.observe(!state.attentive||nap>.39||time<chinUntil?null:near,sample);
  }
  function turn(b,x,y,z){b.quaternion.multiply(q.setFromEuler(eu.set(x,y,z,'XYZ')))}
  function pulse(x,a,b,c,d){return smooth((x-a)/(b-a))*(1-smooth((x-c)/(d-c)))}
  let lookPan=0,lookTilt=0,listenSide=0;
  function advance(dt){
    time+=dt;
    const oldPhase=state.phase;
    life.update(dt);
    if(oldPhase!==state.phase){
      const message={stretch:'先伸个懒腰',wash:'坐稳了，舔舔爪子',walk:'她朝你走过来了',sleep:'她又打起了盹'}[state.phase];
      if(message)onReaction(message,'action');
      if(!state.attentive)caress.observe(null);
    }
  }
  function update(dt,play,visitor){
    const route=play?.route,busy=play&&play.phase!=='rest';
    const strike=play?.phase==='strike',swing=strike?play.age:0;
    dirty=true;
    // The mixer skips writes on flat sections of an animation curve. Give
    // it its own last sample, so a listening pose stays still on a hold and
    // no interactive rotation gets integrated twice on subsequent frames.
    for(const {bone,rotation,position} of basePose){
      bone.quaternion.copy(rotation);bone.position.copy(position);
    }
    idle.timeScale=(quiet?.48:1)*(1-.72*nap);
    mixer.update(dt);
    const focus=Math.max(nap,play?.lookout?.weight||0,route?.lift||0,strike?pulse(swing,0,.22,1.61,2.32):0,state.weight*state.pose.focus,caress.state.attention*.96,comfort*.77,alert,watch.pose.weight*.91);
    for(const {bone,rotation,position,bind} of basePose){
      rotation.copy(bone.quaternion);position.copy(bone.position);
      if(bone===bones.neck||bone===bones.head)bone.quaternion.slerp(bind,focus);
      else if(bone===bones.earL||bone===bones.earR)bone.quaternion.slerp(bind,nap*.86);
      else if(bone.name.startsWith('tail'))bone.quaternion.slerp(bind,nap*.79);
    }
    for(const key of Object.keys(motor)){
      const p=poses.get(key);
      let wanted=0;
      if(p){
        const x=(time-p.start)/p.duration;
        if(x>=1)poses.delete(key);
        else wanted=p.gain*pulse(x,0,.215,.42,1);
      }
      if(lastGesture&&time-lastTouch<.14&&lastPart===key&&!key.startsWith('ear'))wanted=Math.max(.24,wanted);
      motor[key]=T.MathUtils.damp(motor[key],wanted*(quiet?.62:1),17,dt);
    }
    // Sink down over two seconds. Waking is quicker, led by the ear closest
    // to the viewer. The jaw comes to rest on the extended forepaw.
    settle=clamp(settle+dt*(state.asleep?.45:-.92),0,1);
    nap=smooth(settle);state.nap=nap;
    const wake=1-nap;
    for(const [key,[x,y,z]] of napRotation)turn(bones[key],x*nap,y*nap,z*nap);
    for(const [key,offset] of napShift)bones[key].position.addScaledVector(v.fromArray(offset),nap);
    const calling=pulse(time-callAt,0,.34,.71,2.18);
    alert=T.MathUtils.damp(alert,calling,9,dt);
    // After a continuous soft stroke the forepaws alternate. A single click
    // produces a local touch response, so strokes and taps feel different.
    const recent=time-lastStroke<.22;
    comfort=T.MathUtils.damp(comfort,recent?1:0,recent?1.36:.89,dt);
    state.comfort=comfort;
    if(state.phase==='idle'&&comfort>.68&&time>nextKnead){
      kneadAt=time;nextKnead=time+6.25;
      onReaction('两只前爪开始交替踩奶');
    }
    const age=time-kneadAt;
    knead=T.MathUtils.damp(knead,pulse(age,0,.45,3.18,4.12)*wake,7,dt);
    state.knead=knead;
    const affection=caress.state;
    breath=Math.sin(time*1.72)+.15*Math.sin(time*3.44);
    const sniff=Math.max(motor.nose,affection.sniff)*(.8+.2*Math.sin(time*16));
    chinRest=T.MathUtils.damp(chinRest,time<chinUntil?.92:0,5.4,dt);
    const lift=clamp((Math.max(chinRest,motor.chin*.88)+motor.head*.18)*(1-.58*affection.amount),0,1);
    const look=watch.update(dt,time,calling,nap,affection,comfort,lift);
    if(busy||state.asleep){
      look.pan=look.tilt=look.turnEar=look.weight=look.x=look.y=0;
    }else if(state.weight){
      // The eyes go to the lifting paw before the muzzle dips. While she
      // approaches, let the real hand gradually take over the gaze.
      const t=state.progress,w=state.weight;
      listenSide=T.MathUtils.damp(listenSide,.7*state.heading+.3*state.earSide,6,dt);
      const ear=listenSide*w*pulse(t,.26,.78,1.18,1.93);
      const glance=listenSide*w*pulse(t,.41,1.02,1.29,1.96);
      const paw=w*pulse(t,4.35,4.97,6.91,7.43);
      const notice=state.pose.notice*w*listenSide;
      const hand=pulse(t,8.92,10.07,13.04,13.78);
      look.pan=T.MathUtils.lerp(.18*glance+.06*notice,look.pan,hand);
      look.tilt*=hand;
      look.turnEar=T.MathUtils.lerp(.32*ear+.14*notice,look.turnEar,hand);
      look.weight=T.MathUtils.lerp(Math.max(paw,Math.abs(ear),Math.abs(notice)),look.weight,hand);
      look.x=T.MathUtils.lerp(.082*paw+.18*notice+.17*ear,look.x,hand);
      look.y=T.MathUtils.lerp(-.17*paw+.045*glance,look.y,hand);
    }
    if(route?.active){
      // The pupils anticipate a change of heading and glance down toward
      // the next foothold. The physical head follows the path in posture.
      look.weight=route.lift;
      look.x=.15*route.steer*route.lift;
      look.y=-(.039+.054*route.arrival)*route.lift;
    }
    if(visitor&&play?.lookout){
      const {pose,weight}=play.lookout;
      const aim=v.copy(visitor).sub(headOrigin).sub(posture.motion);
      const pan=clamp(Math.atan2(aim.x,Math.max(.37,aim.z)),-.84,.84);
      const tilt=clamp(Math.atan2(aim.y,Math.max(.48,Math.hypot(aim.x,aim.z))),-.38,.71);
      // The pupil leads the turn of the heavier head and the nearer ear.
      lookPan=T.MathUtils.damp(lookPan,.75*pan,7.8,dt);
      lookTilt=T.MathUtils.damp(lookTilt,.68*tilt,6.2,dt);
      look.pan=lookPan*weight;look.tilt=lookTilt*weight;
      look.x=(pan-.65*lookPan)*.51*weight;
      look.y=(tilt-.76*lookTilt)*.46*weight;
      look.turnEar=pan*.57*weight;look.weight=weight;
      turn(bones.head,0,0,weight*(.088*Math.sin(play.age*2.45)-pose.raise*.14));
    }else lookPan=lookTilt=0;
    turn(bones.neck,(-.067*calling-.092*lift-.43*look.tilt)*wake,look.pan*.45,.027*lift*wake);
    turn(bones.head,(-.052*calling-.052*sniff-.143*lift+.028*motor.body-.57*look.tilt)*wake,look.pan*.55,-.018*lift-.126*look.pan);
    turn(bones.jaw,.021*sniff,0,0);
    bones.head.position.z+=wake*(sniff*.004+calling*.0035);
    bones.neck.position.y+=.0011*breath;
    for(const side of ['L','R']){
      const sign=side==='L'?1:-1;
      const ear=motor['ear'+side]+state.ear*(state.earSide===sign?1:.17)+state.pose.stretch*state.weight*.32;
      const orient=look.turnEar*(sign*look.turnEar>0?.93:.41);
      turn(bones['ear'+side],ear*.205,sign*(.258*ear-.093*calling)+orient,sign*(-.341*ear+.063*calling));
      const fore=motor['paw'+side]*(.29+.71*wake),rear=motor['hindPaw'+side];
      const cycle=age*2*Math.PI/1.29+(side==='L'?0:Math.PI);
      const curl=knead*Math.max(0,Math.sin(cycle))**1.8;
      const reach=knead*(.30-.66*Math.cos(cycle));
      const lower=bones['foreLower'+side],wrist=bones['pastern'+side];
      const pat=pats[side],elapsed=time-pat.at;
      const free=wake*(1-knead)*(quiet?.55:1);
      const pawOut=pulse(elapsed,.34,.92,1.28,2.02)*free;
      const pawUp=pulse(elapsed,.26,.64,.73,1.14)*free;
      const catchHand=pulse(elapsed,.75,1.01,1.21,1.58)*free;
      lower.position.x+=pat.dx*pawOut;
      wrist.position.z+=pawOut*.006;
      lower.position.z+=reach*.006-fore*.005+pawOut*.009;
      lower.position.y+=pawUp*.0028;
      turn(wrist,-.126*pawUp,sign*.035*pawOut,-sign*.048*pawUp);
      turn(bones['paw'+side],.109*pawUp-.012*catchHand,0,.035*sign*pawOut);
      lower.position.y+=.0017*curl+.001*fore;
      wrist.position.z+=reach*.004-fore*.004;
      wrist.position.y+=.0015*curl;
      turn(lower,-.053*curl-.074*fore,sign*(.011*reach-.037*fore),.018*fore*sign);
      turn(wrist,-.085*curl-.103*fore,0,0);
      turn(bones['paw'+side],.189*curl-.034*knead-.075*fore,-sign*fore*.068,sign*(.039*curl+.076*fore));
      const press=knead*Math.max(0,-Math.sin(cycle))**1.3+.74*catchHand;
      for(let i=0;i<4;i++){
        const toe=bones['toe'+(i+1)+side],splay=(i-1.5)/1.5;
        turn(toe,.087*curl-.026*press+.13*fore,splay*(.084*press-.043*curl-.065*fore),splay*.044*press);
        turn(toe,.066*pawUp,splay*.035*pawOut,0);
        toe.position.x+=splay*.0014*press;
        toe.position.y-=.00046*press;
        toe.position.z+=.001*press-.0018*curl-.0019*fore;
      }
      const back=bones['hindPaw'+side];
      back.position.x+=.007*rear;back.position.y+=.004*rear;back.position.z-=sign*.003*rear;
      turn(back,-.013*rear,.089*rear*sign,-.108*rear);
      turn(bones['hindLower'+side],-.025*rear,.03*rear*sign,0);
    }
    // A stroke travels from the base to the tip. Negative Z rotation lifts
    // the distal joints of the wrapped tail, keeping it above the cushion.
    for(let i=0;i<tail.length;i++){
      const u=(i+1)/tail.length,distal=smooth((u-.55)/.45);
      const sweep=motor.tail,tip=motor.tailTip;
      turn(tail[i],-.016*sweep*smooth((u-.24)/.31),
        .058*sweep*smooth((u-.28)/.44)+.14*distal*tip,
        -distal*(.067*sweep+.17*tip+.017*comfort));
    }
    restMotion(dt,{nap,quiet,still:!busy&&!state.weight,
      attention:Math.max(affection.amount,look.weight,comfort,alert),recent:time-lastTouch});
    caress.update(dt,time);
    followCushion();
    posture.apply(play?.lookout||state,state.heading,play,affection.attention);
    if(!quiet)trackBall(dt,play,look,wake*(1-state.weight));
    if(route){
      // The gaze, close-up camera and offered palm share one world-space anchor.
      posture.motion.add(headOrigin).applyAxisAngle(up,route.yaw).sub(headOrigin);
      posture.motion.x+=route.x;
      posture.motion.z+=route.z;
    }
    model.updateMatrixWorld(true);
    posture.deform?.(dt);
    relaxSkin?.(posture.shape,model.matrixWorld,dt);
    // A shadow pass can reuse the previous frame's skin palette. Publish the
    // new pose before the contact pass, especially when a paw leaves the seat.
    if(state.weight||busy)skin.update();
    fur?.update(dt);
    const soothing=Math.max((state.pose.soft||0)*state.weight,.55*comfort+.21*knead,.79*lift,1.09*chinRest,.5*motor.head,
      time-lastHold<.25?.48+.49*comfort:0);
    const closure=Math.max(smooth(settle*1.28),state.pose.lick*state.weight);
    eyes.update(dt,time,{...affection,look,lean:affection.amount,nap:closure,alert,quiet,relax:soothing,moving:!!route?.active});
    for(let i=0;i<2;i++){
      const w=whiskers[i].morphTargetInfluences;
      const touch=(i===0?1:-1)*affection.side>0?.81:.27;
      w[0]=clamp(.07+.046*breath+.1*sniff+.071*comfort+affection.attention*.11+affection.amount*touch,0,1);
    }
  }
  function dispose(){
    relaxSkin?.normals?.dispose();
    mixer.stopAllAction();mixer.uncacheRoot(model);
    for(const proxy of pickers)proxy.geometry.dispose();
    pickMaterial.dispose();
  }
  return {advance,update,prepareWalk,syncContacts,pet,release,call,setPose,classify,pickers,partPoints,dispose,bones,tail,triangles,boneCount:allBones.length,
    offerHand,placeHand:fur?.placeHand,watch,motion:posture.motion,nuzzle:caress.state,animationNames:clips.map(x=>x.name),renderMeshes,motor,state};
}
