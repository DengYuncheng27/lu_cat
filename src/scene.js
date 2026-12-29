import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createDemoCat} from './demo-cat.js';
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {furnish} from './room.js';
import {createRig} from './rig.js';
import {createHandZone} from './hand-zone.js';
import {cushionShadow} from './contact.js';
import {createReach} from './reach.js';
import {mobileBudget} from './render-budget.js';

const clamp=T.MathUtils.clamp,TAU=Math.PI*2;
const directions={front:[.56,.20],side:[1.52,.225],overhead:[.19,1.32],top:[.19,1.32],rear:[3.17,.23]};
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
  scene.fog=new T.FogExp2('#d4c3ae',.014);
  const camera=new T.PerspectiveCamera(34,1,.045,42),ray=new T.Raycaster();
  let panorama=null,env=null;
  async function lightRoom(){
    if(options.environmentUrl){
      try{
        const tex=options.environmentType==='hdr'||/\.hdr($|\?)/i.test(options.environmentUrl)?new HDRLoader():new T.TextureLoader();
        panorama=await tex.loadAsync(options.environmentUrl);
        if(!(tex instanceof HDRLoader))panorama.colorSpace=T.SRGBColorSpace;
        panorama.mapping=T.EquirectangularReflectionMapping;
        scene.background=panorama;scene.backgroundBlurriness=options.backgroundBlurriness??.041;
        scene.backgroundIntensity=options.backgroundIntensity??.35;
        scene.backgroundRotation.y=options.backgroundRotation??1.432;
        scene.environmentRotation.y=scene.backgroundRotation.y;
        // Three caches a single filtered panorama for lighting and background.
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
  const sun=new T.DirectionalLight(0xfff7ef,1.51);sun.position.set(-3.3,4.7,3.6);
  sun.target.position.set(0,.35,0);sun.castShadow=true;scene.add(sun,sun.target);
  sun.shadow.mapSize.setScalar(mobile?512:1024);Object.assign(sun.shadow.camera,{left:-2.4,right:2.4,top:2.4,bottom:-2.4,near:.55,far:11});
  sun.shadow.bias=-.00024;sun.shadow.normalBias=.0015;sun.shadow.radius=mobile?2.5:5;sun.shadow.blurSamples=mobile?5:7;
  const rim=new T.DirectionalLight(0xfff3e5,.68);rim.position.set(2.0,2.8,-3.0);scene.add(rim);
  async function loadPair(){
    const loader=new GLTFLoader(),bytes=[0,0];
    if(mobile)loader.register(mobileTextures);
    return Promise.all([modelUrl,options.handUrl].map((url,i)=>loader.loadAsync(url,event=>{
      bytes[i]=event.loaded;
      options.onModelProgress?.({loaded:bytes[0]+bytes[1]});
    })));
  }
  const [[gltf,handModel]]=await Promise.all([
    __DEMO_CAT__?[createDemoCat(),null]:loadPair(),furnish(scene,!options.environmentUrl,options),lightRoom()
  ]);
  const model=gltf.scene,unit=new T.Group();scene.add(unit);unit.add(model);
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
  const rig=createRig(model,gltf.animations,rigProfile,onReaction,mobile),height=(bounds.max.y-supportY)*scale,spanX=size.x*scale,spanZ=size.z*scale;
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
  const hand=__DEMO_CAT__?null:createReach(handModel,rig,camera,scale,mobile);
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
  let radius=4.0;
  const minPitch=.105,maxPitch=1.48;
  function fit(){
    const tan=Math.tan(T.MathUtils.degToRad(camera.fov/2)),sy=Math.sin(yaw),cy=Math.cos(yaw),sp=Math.sin(pitch),cp=Math.cos(pitch);
    if(framing==='face'){
      const distance=Math.max(1.05,headWidth*.781/tan,headWidth*.765/(tan*camera.aspect));
      return Math.max(1.05,distance*zoomLevel);
    }
    // Leave room for the front paws above the desktop controls.
    const usableHeight=clamp(1-172/viewH,.74,.817);
    const horizontal=tan*camera.aspect*.865,vertical=tan*usableHeight;
    if(activeView==='front')return rigProfile.compositionDistance*scale*1.075*Math.max(.817/usableHeight,(camera.aspect<1?1.39:1.47)/camera.aspect)*zoomLevel;
    let distance=1.85;
    viewShift.subVectors(target,overviewTarget);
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
    const f=immediate?1:1-Math.exp(-dt*9);
    const {weight,pose}=rig.state;
    const sit=weight*(pose.sit||0),walk=weight*(pose.stand||0);
    if(framing==='face'){
      desiredTarget.copy(faceTarget).add(rig.motion);
      desiredTarget.y-=rig.state.nap*scale*.046;
      desiredTarget.z+=rig.state.nap*scale*.045;
      desiredTarget.x+=rig.state.nap*scale*.014;
      desiredTarget.y-=weight*pose.wash*scale*.021;
    }else{
      desiredTarget.copy(baseline);
      tracking.set(rig.motion.x*.59,scale*(.067*sit+.041*walk),rig.motion.z*.61);
      desiredTarget.add(tracking);
    }
    target.lerp(desiredTarget,f);
    yaw+=(desiredYaw-yaw)*f;pitch+=(desiredPitch-pitch)*f;
    const room=framing==='face'?1+.12*pose.wash*weight:activeView==='front'?
      1+(.46*sit+.32*walk)*Math.cos(pitch):1;
    radius+=(fit()*room-radius)*(immediate?1:1-Math.exp(-dt*10));
    const flat=radius*Math.cos(pitch);
    camera.position.set(target.x+Math.sin(yaw)*flat,target.y+Math.sin(pitch)*radius,target.z+Math.cos(yaw)*flat);
    camera.lookAt(target);camera.updateMatrixWorld();rig.watch.frame(camera);
  }
  function setView(key,instant=false){
    const pose=views[key];if(!pose)return false;
    clearHand();
    framing=key==='face'?'face':'body';baseline.copy(key==='side'?profileTarget:overviewTarget);
    desiredYaw=yaw+T.MathUtils.euclideanModulo(pose[0]-yaw+Math.PI,TAU)-Math.PI;
    desiredPitch=pose[1];zoomLevel=1;activeView=key;
    if(instant)cameraStep(0,true);
    hitCache=null;onCameraChange(key);return true;
  }
  function orbit(dx,dy){
    clearHand();
    const factor=4.35/Math.max(265,Math.min(width,viewH));
    desiredYaw-=dx*factor;desiredPitch=clamp(desiredPitch+dy*factor,minPitch,maxPitch);
    if(activeView==='side')baseline.copy(overviewTarget);
    if(activeView!=='free'){activeView='free';onCameraChange('free')}hitCache=null;
  }
  function zoom(delta){zoomLevel=clamp(zoomLevel*Math.exp(clamp(delta,-240,240)*.0011),.62,1.48);hitCache=null}
  function hit(x,y,force=false){
    if(disposed)return null;
    const now=performance.now();
    if(!force&&hitCache&&Math.hypot(x-hitCache.x,y-hitCache.y)<1.15&&now-hitCache.at<62&&hitCache.epoch===screenEpoch)return hitCache.hit;
    const rect=canvas.getBoundingClientRect();ndc.set((x-rect.left)/rect.width*2-1,1-(y-rect.top)/rect.height*2);
    ray.setFromCamera(ndc,camera);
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
  let phase=rig.state.phase;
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
    rig.update(dt);cameraStep(dt);
    if(phase!==rig.state.phase){
      phase=rig.state.phase;
      options.onPhase?.(phase,rig.state.heading);
    }
    const updatedSurface=hand?.update(dt);
    const refresh=budget?.shadow(stamp,updatedSurface);
    if(!mobile||refresh==='seat')shadows.update();
    if(refresh==='sun')renderer.shadowMap.needsUpdate=true;
    renderer.render(scene,camera);info.frames++;
  }
  resize();if(camera.aspect<.9&&!rigProfile.views?.front){desiredYaw=yaw=.39}
  rig.update(0);cameraStep(0,true);shadows.update();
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
    scene.traverse(o=>{if(o.geometry)geometries.add(o.geometry);if(o.material)for(const m of [].concat(o.material))materials.add(m)});
    for(const m of materials)for(const val of Object.values(m))if(val?.isTexture)textures.add(val);
    for(const g of geometries)g.dispose();for(const m of materials)m.dispose();for(const t of textures)t.dispose();
    env?.dispose();panorama?.dispose();sun.shadow.dispose();renderer.dispose();
  }
  const api={hit,pet:rig.pet,release:rig.release,call:rig.call,setPose:rig.setPose,setView,orbit,zoom,resize,projectPart,dispose,info,
    setHand:hand?.set,chinPoint,
    handSpan:()=>viewH*scale*.089/(2*radius*Math.tan(T.MathUtils.degToRad(camera.fov/2))),
    probeHand:handZone.probe,handRestPoint:handZone.restPoint,offerHand:(near,sample)=>rig.offerHand(near,sample,camera),clearHand,getNuzzle:()=>({...rig.nuzzle}),
    getView:()=>activeView,getCamera:()=>({yaw,pitch,radius}),getPose:()=>({...rig.motor,...rig.state})};
  options.onReady?.(api);return api;
}
