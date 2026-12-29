import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createDemoCat} from './demo-cat.js';
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {bench,furnish} from './room.js';
import {createPlay} from './play.js';
import {createToy} from './toy.js';
import {createVisitor} from './visitor.js';
import {createSunlight} from './sunlight.js';
import {interior} from './interior.js';
import {createRig} from './rig.js';
import {createHandZone} from './hand-zone.js';
import {cushionShadow} from './contact.js';
import {createReach} from './reach.js';
import {mobileBudget} from './render-budget.js';

const clamp=T.MathUtils.clamp,TAU=Math.PI*2;
const directions={front:[.56,.20],side:[1.52,.225],overhead:[.19,1.32],top:[.19,1.32],rear:[3.17,.23],home:[-.165,.194]};
const snuggled=new T.Vector3(),local=new T.Vector3(),ndc=new T.Vector2();

// Decode large embedded textures at phone resolution so their full-size
// bitmaps never have to coexist with a second copy. Leave the smaller ear
// maps and browsers using the standard image loader alone.
function mobileTextures(parser){
  const plugin={name:'mobileTextures'};
  if(!parser.textureLoader.isImageBitmapLoader)return plugin;
  class BitmapLoader extends T.ImageBitmapLoader{
    load(url,done,progress,fail){
      // Some engines can decode bitmaps but reject resize options.
      return super.load(url,done,progress,()=>parser.textureLoader.load(url,done,progress,fail));
    }
  }
  const bitmap=width=>new BitmapLoader(parser.options.manager).setOptions({
    resizeWidth:width,resizeQuality:'medium',premultiplyAlpha:'none'
  });
  const face=bitmap(1536),other=bitmap(1024);
  plugin.loadTexture=index=>{
    const source=parser.json.textures[index].source;
    const image=parser.json.images[source];
    if(!image||!image.name||image.name.includes('Ear'))return null;
    return parser.loadTextureImage(index,source,image.name==='Portrait'?face:other);
  };
  return plugin;
}

export async function mountCatScene(canvas,options={}){
  const {modelUrl,onReaction=()=>{},onCameraChange=()=>{}}=options;
  let rigProfile=options.rigProfile||{};
  const mobile=matchMedia('(pointer: coarse)').matches;
  const budget=mobile?mobileBudget():null;
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
  renderer.outputColorSpace=T.SRGBColorSpace;
  renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.02;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.VSMShadowMap;
  renderer.shadowMap.autoUpdate=!mobile;renderer.shadowMap.needsUpdate=true;
  renderer.setClearColor('#c9bba9');
  const scene=new T.Scene();scene.background=new T.Color('#cdbfaf');
  const camera=new T.PerspectiveCamera(34,1,.045,84),ray=new T.Raycaster();
  const light=createSunlight();
  let quiet=matchMedia('(prefers-reduced-motion: reduce)').matches;
  let evening=!!options.evening,night=Number(evening),clock=0;
  let panorama=null,env=null;
  async function lightRoom(){
    if(options.environmentUrl){
      try{
        const tex=options.environmentType==='hdr'||/\.hdr($|\?)/i.test(options.environmentUrl)?new HDRLoader():new T.TextureLoader();
        panorama=await tex.loadAsync(options.environmentUrl);
        if(!(tex instanceof HDRLoader))panorama.colorSpace=T.SRGBColorSpace;
        panorama.mapping=T.EquirectangularReflectionMapping;
        scene.environmentRotation.y=options.backgroundRotation??1.432;
        scene.environment=panorama;
        scene.environmentIntensity=options.environmentIntensity??.41;
        return;
      }catch(err){console.warn('Room panorama unavailable',err)}
    }
    const pmrem=new T.PMREMGenerator(renderer),studio=new RoomEnvironment();
    env=pmrem.fromScene(studio,.025);scene.environment=env.texture;scene.environmentIntensity=.39;
    studio.dispose();pmrem.dispose();
  }
  const fill=new T.HemisphereLight(0xfff9f2,0xbfc1c6,.71);scene.add(fill);
  const sun=new T.DirectionalLight(0xfff7ef,1.51);sun.position.set(-3.3,5.8,-3.4);
  sun.target.position.set(0,.35,0);sun.castShadow=true;scene.add(sun,sun.target);
  sun.shadow.mapSize.setScalar(mobile?512:1024);Object.assign(sun.shadow.camera,{left:-2.4,right:2.4,top:2.4,bottom:-2.4,near:.55,far:11});
  sun.shadow.bias=-.00024;sun.shadow.normalBias=.0015;sun.shadow.intensity=.68;sun.shadow.radius=mobile?4:15;sun.shadow.blurSamples=mobile?5:11;
  const rim=new T.DirectionalLight(0xfff3e5,.68);rim.position.set(1.4,2.9,3.6);scene.add(rim);
  async function loadPair(){
    const loader=new GLTFLoader(),bytes=[0,0];
    if(mobile)loader.register(mobileTextures);
    return Promise.all([modelUrl,options.handUrl].map((url,i)=>loader.loadAsync(url,event=>{
      bytes[i]=event.loaded;
      options.onModelProgress?.({loaded:bytes[0]+bytes[1]});
    })));
  }
  const [[gltf,handModel],seat]=await Promise.all([
    __DEMO_CAT__?[createDemoCat(),null]:loadPair(),furnish(scene,light,options),lightRoom()
  ]);
  const home=interior(scene,camera,renderer,light);
  const model=gltf.scene,unit=new T.Group(),actor=new T.Group();scene.add(actor);actor.add(unit);unit.add(model);
  const viewVector=new T.Vector3();
  const daylight=new T.Color(0xfff9f2),twilight=new T.Color(0x9bbaff);
  const sunDay=new T.Color(0xfff7ef),sunNight=new T.Color(0xffbd87),rimDay=new T.Color(0xfff3e5);
  function ambience(dt){
    clock+=quiet?0:dt;
    night=quiet?Number(evening):T.MathUtils.damp(night,Number(evening),4.1,dt);
    if(Math.abs(Number(evening)-night)<.001)night=Number(evening);
    viewVector.subVectors(camera.position,target).normalize();
    scene.environmentIntensity=(options.environmentIntensity??.41)*(1-.69*night);
    fill.color.lerpColors(daylight,twilight,night);fill.intensity=.71-.26*night;
    sun.color.lerpColors(sunDay,sunNight,night);sun.intensity=1.67-.72*night;
    rim.color.lerpColors(rimDay,twilight,night);rim.intensity=.59+.36*night;
    renderer.toneMappingExposure=1.02-.34*night;
    seat(actor.position.x,viewVector);
    light.update(clock,night,play.state.phase==='watch'?visitor.position:null);
    home.update(clock,quiet,night,radius,viewVector,play.state.phase==='watch');
  }
  model.traverse(o=>{if(o.userData?.rigProfile)rigProfile={...o.userData.rigProfile,...rigProfile}});
  model.traverse(o=>{
    if(o.isMesh&&o.material.map){
      o.material.map.anisotropy=Math.min(mobile?2:8,renderer.capabilities.getMaxAnisotropy());
      o.material.map.needsUpdate=true;
    }
  });
  camera.fov=rigProfile.focalAngle;
  camera.updateProjectionMatrix();
  if(rigProfile.facingYaw)model.rotation.y+=rigProfile.facingYaw;
  if(rigProfile.rotationX)model.rotation.x+=rigProfile.rotationX;
  unit.updateMatrixWorld(true);
  const bounds=new T.Box3().setFromObject(model,true),size=bounds.getSize(new T.Vector3());
  const center=bounds.getCenter(new T.Vector3()),scale=(rigProfile.length??2.10)/Math.max(size.z,size.x,size.y);
  const supportY=rigProfile.supportY??bounds.min.y;
  unit.scale.setScalar(scale);unit.position.set(-center.x*scale,-supportY*scale-.0055,-center.z*scale);
  scene.updateMatrixWorld(true);
  const rig=createRig(model,gltf.animations,rigProfile,onReaction,mobile,light),height=(bounds.max.y-supportY)*scale,spanX=size.x*scale,spanZ=size.z*scale;
  const play=createPlay(rig.bones.pawL.getWorldPosition(new T.Vector3()),quiet);
  const toy=createToy(scene,play.state,quiet),visitor=createVisitor(scene);
  const overviewTarget=rigProfile.cameraTarget?new T.Vector3(...rigProfile.cameraTarget):rigProfile.defaultFocus?
    model.localToWorld(new T.Vector3(...rigProfile.defaultFocus)):new T.Vector3(0,height*(rigProfile.targetHeight??.49),spanZ*.065);
  const target=overviewTarget.clone(),desiredTarget=target.clone();
  // Looking across the curled tail, the silhouette is offset from the
  // bounding-box centre. Keep a little open space in front of the nose.
  const profileTarget=model.localToWorld(new T.Vector3(...(rigProfile.sideFocus??[.117,.111,-.070])));
  const viewShift=new T.Vector3();
  const anchors={};
  for(const [key,xyz] of Object.entries(rigProfile.targets||{})){
    const owner=key==='tailTip'?rig.tail.at(-1):key==='tail'?rig.tail[Math.floor(rig.tail.length*.42)]:
      key==='body'?rig.bones.chest:rig.bones[key]||rig.bones.head;
    if(owner)anchors[key]={bone:owner,local:owner.worldToLocal(model.localToWorld(new T.Vector3(...xyz)))};
  }
  const points=[];
  for(const mesh of rig.pickers){
    const count=mesh.geometry.getAttribute('position').count,step=Math.max(1,Math.floor(count/450));
    for(let i=0;i<count;i+=step){mesh.getVertexPosition(i,local);points.push(local.clone().applyMatrix4(mesh.matrixWorld).sub(target))}
  }
  const headSamples=rig.partPoints('head');
  const headSpace=rig.bones.head;
  const headBounds=headSpace&&headSamples.length?new T.Box3().setFromPoints(headSamples.map(p=>headSpace.worldToLocal(p))):null;
  const headSpan=headBounds?.getSize(new T.Vector3());
  const faceTarget=anchors.forehead&&anchors.chin?
    anchors.forehead.bone.localToWorld(anchors.forehead.local.clone()).lerp(anchors.chin.bone.localToWorld(anchors.chin.local.clone()),.39):
    headSpace?headSpace.getWorldPosition(new T.Vector3()):target.clone();
  // Allow the upper ear to rise during a cheek rub in close-up.
  faceTarget.y+=height*.015;
  const frontDirection=new T.Vector3(...(rigProfile.forward||[0,0,1])).transformDirection(model.matrixWorld);
  const headWidth=Math.max(.32,(headSpan?.x||size.x*.40)*scale);
  const handZone=createHandZone(canvas,camera,model,rigProfile,(x,y)=>hit(x,y,true),headSpace,rig.motion);
  scene.add(camera);
  const hand=__DEMO_CAT__?null:createReach(handModel,rig,camera,scale,mobile,light.uniforms.dusk);
  const clearHand=()=>{rig.offerHand(null);hand?.set(null)};
  let framing='body';
  const shadows=cushionShadow(scene,renderer,rig,mobile);
  const views={...directions,...rigProfile.views};
  views.face=rigProfile.views?.face||[Math.atan2(frontDirection.x,frontDirection.z),.125];
  if(rigProfile.cameraDirection&&!rigProfile.views?.front){
    const d=new T.Vector3(...rigProfile.cameraDirection).normalize();views.front=[Math.atan2(d.x,d.z),Math.asin(d.y)];
  }
  let width=0,viewH=0,dpr=1,disposed=false,screenEpoch=0,hitCache=null,activeView='front',lastTimestamp=0,frame=0;
  let yaw=views.front[0],pitch=views.front[1],desiredYaw=yaw,desiredPitch=pitch,zoomLevel=1;
  let radius=4.0,follow=0,pan=0;
  const minPitch=.105,maxPitch=1.48;
  function fit(){
    const tan=Math.tan(T.MathUtils.degToRad(camera.fov/2)),sy=Math.sin(yaw),cy=Math.cos(yaw),sp=Math.sin(pitch),cp=Math.cos(pitch);
    if(framing==='home')return Math.max(3.42,5.85/camera.aspect)*zoomLevel*(1-.33*follow)/tan;
    if(framing==='face'){
      const distance=Math.max(1.05,headWidth*.781/tan,headWidth*.765/(tan*camera.aspect));
      return Math.max(1.05,distance*zoomLevel);
    }
    // Leave room for the front paws above the desktop controls.
    const usableHeight=clamp(1-172/viewH,.74,.817);
    const horizontal=tan*camera.aspect*.865,vertical=tan*usableHeight;
    if(activeView==='front')return rigProfile.compositionDistance*scale*1.36*Math.max(.817/usableHeight,(camera.aspect<1?1.39:1.47)/camera.aspect)*zoomLevel;
    let distance=1.85;
    viewShift.subVectors(target,overviewTarget).sub(actor.position);
    // Fit the actual silhouette, including an upright tail. A bounding sphere
    // would waste most of a portrait screen when looking along the spine.
    for(const p of points){
      const x=p.x-viewShift.x,y=p.y-viewShift.y,z=p.z-viewShift.z;
      const along=x*sy+z*cy,depth=along*cp+y*sp;
      distance=Math.max(distance,depth+Math.abs(x*cy-z*sy)/horizontal,depth+Math.abs(y*cp-along*sp)/vertical);
    }
    // A portrait viewport can require more than 11 units even before zooming out.
    return Math.max(distance*zoomLevel,1.45);
  }
  function resize(){
    const rect=canvas.getBoundingClientRect(),nextW=Math.max(2,Math.round(rect.width)),nextH=Math.max(2,Math.round(rect.height));
    const native=window.devicePixelRatio||1;
    const nextDpr=budget?budget.pixelRatio(nextW,nextH,native):Math.min(Math.max(1.6,native),2,Math.sqrt(3860000/(nextW*nextH)));
    if(nextW===width&&nextH===viewH&&nextDpr===dpr)return;
    width=nextW;viewH=nextH;dpr=nextDpr;renderer.setDrawingBufferSize(width,viewH,dpr);
    camera.aspect=width/viewH;camera.updateProjectionMatrix();screenEpoch++;hitCache=null;
  }
  const baseline=target.clone(),tracking=new T.Vector3();
  function cameraStep(dt,immediate=false){
    const f=immediate?1:1-Math.exp(-dt*6.8);
    const fov=framing==='home'?28:rigProfile.focalAngle;
    if(camera.fov!==fov){
      camera.fov+=f*(fov-camera.fov);
      if(Math.abs(camera.fov-fov)<.001)camera.fov=fov;
      camera.updateProjectionMatrix();
    }
    const {weight,pose}=rig.state;
    const flight=play.state.phase==='watch'&&!quiet&&activeView==='home'?
      T.MathUtils.smoothstep(play.state.age,0,1.8)*T.MathUtils.smoothstep(10-play.state.age,0,2.1):0;
    const close=play.state.chasing&&!quiet&&activeView==='home'?1:1.64*flight;
    pan+=((.83*flight)-pan)*(immediate?1:1-Math.exp(-dt*2.2));
    if(Math.abs(pan)<.0001)pan=0;
    follow+=(close-follow)*(immediate?1:1-Math.exp(-dt*2.35));
    if(Math.abs(follow-close)<.001)follow=close;
    const lookout=play.state.lookout,watchSit=lookout?lookout.pose.sit*lookout.weight:0;
    const sit=weight*(pose.sit||0)+watchSit,walk=weight*(pose.stand||0)+play.state.route.lift;
    if(framing==='home'){
      desiredTarget.set(.05+actor.position.x*follow*.64-.24*watchSit,.84-.07*follow+.31*watchSit,.02+.24*follow);
    }else if(framing==='face'){
      desiredTarget.copy(faceTarget).add(rig.motion);
      desiredTarget.y-=rig.state.nap*scale*.046;
      desiredTarget.z+=rig.state.nap*scale*.045;
      desiredTarget.x+=rig.state.nap*scale*.014;
      desiredTarget.y-=weight*pose.wash*scale*.021;
    }else{
      desiredTarget.copy(baseline).add(actor.position);
      tracking.set((rig.motion.x-actor.position.x)*.59,scale*(.067*sit+.041*walk),rig.motion.z*.61);
      desiredTarget.add(tracking);
      desiredTarget.lerp(tracking.set(actor.position.x,1.05,0),play.state.route.lift);
    }
    target.lerp(desiredTarget,f);
    if(target.distanceToSquared(desiredTarget)<1e-10)target.copy(desiredTarget);
    yaw+=(desiredYaw+pan-yaw)*f;pitch+=(desiredPitch-pitch)*f;
    const room=framing==='face'?1+.12*pose.wash*weight:activeView==='front'?
      1+(.22*sit+.07*walk)*Math.cos(pitch):framing==='body'?1+.15*watchSit:1;
    let distance=fit()*room;
    if(framing==='body'&&play.state.route.lift){
      // A raised, curled tail sweeps a much larger circle during a pivot
      // than the resting silhouette. Fit its whole arc to avoid zooming
      // in and out on every step, especially in the overhead view.
      const tan=Math.tan(camera.fov*Math.PI/360);
      const extent=1.17*Math.cos(pitch)+2.16*Math.sin(pitch);
      const safe=zoomLevel*(1.1+Math.max(extent/.82,2.16/(camera.aspect*.89))/tan);
      distance=T.MathUtils.lerp(distance,Math.max(safe,distance),T.MathUtils.smoothstep(play.state.route.lift,0,.92));
    }
    radius+=(distance-radius)*f;
    const flat=radius*Math.cos(pitch);
    camera.position.set(target.x+Math.sin(yaw)*flat,target.y+Math.sin(pitch)*radius,target.z+Math.cos(yaw)*flat);
    camera.lookAt(target);camera.updateMatrixWorld();rig.watch.frame(camera);
  }
  function setView(key,instant=false){
    const pose=views[key];if(!pose)return false;
    clearHand();
    framing=key==='home'||key==='face'?key:'body';baseline.copy(key==='side'?profileTarget:overviewTarget);
    pan=0;desiredYaw=yaw+T.MathUtils.euclideanModulo(pose[0]-yaw+Math.PI,TAU)-Math.PI;
    desiredPitch=pose[1];zoomLevel=1;activeView=key;
    if(instant)cameraStep(0,true);
    hitCache=null;onCameraChange(key);return true;
  }
  function orbit(dx,dy){
    clearHand();
    const factor=4.35/Math.max(265,Math.min(width,viewH));
    desiredYaw+=pan;pan=0;
    desiredYaw-=dx*factor;desiredPitch=clamp(desiredPitch+dy*factor,minPitch,maxPitch);
    if(activeView==='side')baseline.copy(overviewTarget);
    if(activeView!=='free'){activeView='free';onCameraChange('free')}hitCache=null;
  }
  function zoom(delta){zoomLevel=clamp(zoomLevel*Math.exp(clamp(delta,-240,240)*.0011),.62,1.48);hitCache=null}
  const benchPlane=new T.Plane(new T.Vector3(0,1,0),0),location=new T.Vector3();
  function cast(x,y){
    const rect=canvas.getBoundingClientRect();
    ndc.set((x-rect.left)/rect.width*2-1,1-(y-rect.top)/rect.height*2);
    ray.setFromCamera(ndc,camera);return rect;
  }
  function spotAt(x,y,catHit){
    cast(x,y);
    if(ray.ray.intersectSphere(toy.bounds,location)&&(!catHit||ray.ray.origin.distanceTo(location)<catHit.distance))
      return {ball:true};
    if(catHit)return null;
    const decoration=home.spotAt(ray.ray);
    if(decoration)return decoration;
    if(!ray.ray.intersectPlane(benchPlane,location))return null;
    if(Math.abs(location.x)>bench.width*.5-.04||Math.abs(location.z)>bench.depth*.5-.04)return null;
    if(location.x< -2.6&&location.z<-.58)return null;
    const destination=clamp(location.x,-2.85,2.85);
    if(Math.abs(destination-actor.position.x)<.42)return null;
    return {x:destination};
  }
  function hit(x,y,force=false){
    if(disposed)return null;
    const now=performance.now();
    if(!force&&hitCache&&Math.hypot(x-hitCache.x,y-hitCache.y)<1.15&&now-hitCache.at<62&&hitCache.epoch===screenEpoch)return hitCache.hit;
    const rect=cast(x,y);
    rig.syncContacts();
    const first=ray.intersectObjects(rig.pickers,false)[0];let result=null;
    if(first){
      let part=rig.classify(first);
      local.copy(first.point);unit.worldToLocal(local);
      const nx=(local.x-center.x)/Math.max(.0001,size.x),ny=(local.y-bounds.min.y)/Math.max(.0001,size.y),nz=(local.z-center.z)/Math.max(.0001,size.z);
      if(part==='head'&&headBounds){
        headSpace.worldToLocal(snuggled.copy(first.point));
        const nose=anchors.nose,chin=anchors.chin;
        if(nose&&snuggled.distanceTo(nose.local)<headSpan.x*.11)part='nose';
        else if(chin&&snuggled.distanceTo(chin.local)<headSpan.x*.17)part='chin';
        else if(!nose&&!chin){
        snuggled.sub(headBounds.min);
        const hx=snuggled.x/Math.max(.0001,headSpan.x),hy=snuggled.y/Math.max(.0001,headSpan.y),hz=snuggled.z/Math.max(.0001,headSpan.z);
        if(hz>.86 && Math.abs(hx-.5)<.15 && hy>.25 && hy<.78)part='nose';
        else if(hy<.28 && hz>.46)part='chin';
        }
      }
      result={part,point:first.point.toArray(),local:[nx,ny,nz],distance:first.distance,
        viewX:(x-rect.left)/rect.width,viewY:(y-rect.top)/rect.height};
    }
    hitCache={x,y,at:now,epoch:screenEpoch,hit:result};return result;
  }
  function chinPoint(){
    const a=anchors.chin;
    if(!a)return null;
    a.bone.localToWorld(snuggled.copy(a.local)).project(camera);
    const drop=.009*scale*camera.projectionMatrix.elements[5]*viewH/(2*radius);
    return {x:(snuggled.x+1)*width*.5,y:(1-snuggled.y)*viewH*.5,drop};
  }
  function projectPart(key){
    const wanted=key==='forehead'?'head':key==='cheekL'||key==='cheekR'?'head':key;
    let pts=rig.partPoints(wanted==='chin'?'head':wanted);
    if(!pts.length&&key==='nose')pts=rig.partPoints('head');
    const anchor=anchors[key]||((key==='head')?anchors.forehead:null);
    if(!pts.length&&!anchor)return null;
    const rect=canvas.getBoundingClientRect(),center=pts.reduce((m,p)=>m.add(p),new T.Vector3()).multiplyScalar(1/Math.max(1,pts.length));
    pts.sort((a,b)=>a.distanceToSquared(center)-b.distanceToSquared(center));
    if(anchor){
      pts=pts.filter((_,i)=>i%Math.max(1,Math.ceil(pts.length/11))===0);
      pts.unshift(anchor.bone.localToWorld(anchor.local.clone()));
    }
    let fallback=null;
    for(const p of pts){
      snuggled.copy(p).project(camera);const x=rect.left+(snuggled.x+1)*rect.width/2,y=rect.top+(1-snuggled.y)*rect.height/2;
      const point={x,y,visible:false};if(!fallback)fallback=point;
      if(snuggled.z<=-1||snuggled.z>=1||Math.abs(snuggled.x)>1||Math.abs(snuggled.y)>1)continue;
      if(hit(x,y,true)?.part===wanted)return {...point,visible:true};
    }
    return fallback;
  }
  const info={type:'WebGL',triangles:rig.triangles,bones:rig.boneCount,meshes:rig.renderMeshes.length,clips:rig.animationNames,frames:0};
  let phase=rig.state.phase,napOnRest=false;
  const isMoving=()=>play.state.phase!=='rest';
  function visit(spot){
    if(!spot||!(spot.ball?play.chase():spot.window?play.watch():play.goTo(spot.x)))return false;
    napOnRest=false;clearHand();rig.prepareWalk();
    if(framing!=='home'||zoomLevel<.9||activeView==='free'&&(spot.ball||spot.window))setView('home',quiet);
    const watching=evening?'窗边亮起一只萤火虫':'窗边飞来一只黄蝴蝶';
    onReaction(spot.window?watching:spot.ball?'她盯住了毛线球':'她要换个地方趴一会儿','action');
    return true;
  }
  function setPose(pose){
    if(!isMoving())return rig.setPose(pose);
    napOnRest=pose==='nap';
    if(napOnRest){
      play.cancel();
      if(!isMoving()){napOnRest=false;return rig.setPose(pose)}
      onReaction('等她停稳，就能趴下睡了','action');
    }
    return true;
  }
  function moveCat(dt){
    const before=play.state.phase;
    const state=play.update(dt,rig.state.nap<.04&&!rig.state.weight&&rig.nuzzle.amount<.08);
    const {x,yaw}=state.route;
    if(actor.position.x!==x||actor.rotation.y!==yaw){
      actor.position.x=x;actor.rotation.y=yaw;actor.updateMatrixWorld(true);
      sun.position.x=x-3.3;sun.target.position.x=x;
    }
    if(before!=='rest'||isMoving())hitCache=null;
    if(before!==state.phase&&state.phase==='rest'){
      if(napOnRest){napOnRest=false;rig.setPose('nap')}
      else if(before==='walk')onReaction('在这儿趴好了','action');
      options.onRest?.();
    }
    if(state.phase==='strike'&&before!=='strike')onReaction('伸爪，拨一下','action');
    const watching=state.phase==='watch';
    visitor.update(watching?(quiet?4.1:state.age):-1,night,x);
    rig.update(dt,state,watching?visitor.position:null);
    cameraStep(dt);toy.update(dt,camera);
  }
  function tick(stamp){
    if(disposed)return;
    frame=requestAnimationFrame(tick);
    if(document.hidden||options.isPaused?.()){lastTimestamp=0;return}
    const interval=stamp-lastTimestamp;
    if(lastTimestamp&&interval<15)return;
    // Keep the cheek response in time with the pointer down to 10 fps.
    // Still cap long pauses so that a suspended tab cannot skip a pose.
    const dt=lastTimestamp?Math.min(.1,interval/1000):1/30;
    if(lastTimestamp&&budget?.sample(interval))resize();
    lastTimestamp=stamp;
    moveCat(dt);ambience(dt);
    if(phase!==rig.state.phase){
      phase=rig.state.phase;
      options.onPhase?.(phase,rig.state.heading);
    }
    const updatedSurface=hand?.update(dt);
    const refresh=budget?.shadow(stamp,updatedSurface);
    if(!mobile||refresh==='seat')shadows.update(actor.position.x);
    if(refresh==='sun')renderer.shadowMap.needsUpdate=true;
    renderer.render(scene,camera);info.frames++;
  }
  resize();if(camera.aspect<.9&&!rigProfile.views?.front){desiredYaw=yaw=.39}
  rig.update(0);cameraStep(0,true);toy.update(0,camera);ambience(0);shadows.update();
  // Compile and upload the first-person materials behind the near plane
  // during loading. The first brush shouldn't have to wait for a shader.
  if(hand){hand.root.position.z=.4;hand.root.visible=true}
  renderer.render(scene,camera);
  if(hand)hand.root.visible=false;
  const ro=new ResizeObserver(resize);ro.observe(canvas);
  frame=requestAnimationFrame(tick);
  function dispose(){
    disposed=true;cancelAnimationFrame(frame);ro.disconnect();rig.dispose();shadows.dispose();
    const geometries=new Set(),materials=new Set(),textures=new Set();
    for(const root of [scene,home.room])root.traverse(o=>{if(o.geometry)geometries.add(o.geometry);if(o.material)for(const m of [].concat(o.material))materials.add(m)});
    for(const m of materials)for(const val of Object.values(m))if(val?.isTexture)textures.add(val);
    for(const g of geometries)g.dispose();for(const m of materials)m.dispose();for(const t of textures)t.dispose();
    home.dispose();light.dispose();env?.dispose();panorama?.dispose();sun.shadow.dispose();renderer.dispose();
  }
  const api={hit,spotAt,visit,isMoving,pet:rig.pet,release:rig.release,call:rig.call,setPose,setView,orbit,zoom,resize,projectPart,dispose,info,
    setEvening:on=>{evening=!!on},
    setHand:hand?.set,chinPoint,
    handSpan:()=>viewH*scale*.089/(2*radius*Math.tan(T.MathUtils.degToRad(camera.fov/2))),
    probeHand:handZone.probe,handRestPoint:handZone.restPoint,offerHand:(near,sample)=>rig.offerHand(near,sample,camera),clearHand,getNuzzle:()=>({...rig.nuzzle}),
    getView:()=>activeView,getCamera:()=>({yaw,pitch,radius}),getPose:()=>({...rig.motor,...rig.state,activity:play.state.phase,chasing:play.state.chasing,watching:play.state.watching,napOnRest})};
  options.onReady?.(api);return api;
}
