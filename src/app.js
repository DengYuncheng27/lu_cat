import {mountCatScene} from './scene.js';
import {attachPetting} from './hand.js';
import {assets} from './assets.js';
import {modelProfile,modelCredit} from './model.js';

const $=id=>document.getElementById(id);
const room=$('room'), surface=$('surface'), canvas=$('fur'), guide=$('guide');
let scene=null, mode='pet', cameraPointer=null, pinchDistance=0, sound=false;
const touches=new Map(), reduced=matchMedia('(prefers-reduced-motion: reduce)');
const viewButtons=[...document.querySelectorAll('[data-view]')];
const modeButtons=[...document.querySelectorAll('[data-mode]')];
let lastPat=null,dragStart=null;
try{sound=localStorage.getItem('at-home-petting.sound')==='on'}catch{}

function selectedView(view){
  for(const button of viewButtons)button.setAttribute('aria-pressed',String(button.dataset.view===view));
}
function cameraReleased(){
  cameraPointer=null;pinchDistance=0;dragStart=null;
  room.classList.remove('dragging');
}
function resetInput(){
  pet.reset();scene?.release();scene?.clearHand();touches.clear();cameraReleased();
}
function setMode(next){
  resetInput();mode=next;room.dataset.mode=next;
  for(const button of modeButtons)button.setAttribute('aria-pressed',String(button.dataset.mode===next));
  $('tip-text').textContent=next==='orbit'?'拖动环看，滚轮或双指捏合调整距离。':
    matchMedia('(pointer:coarse)').matches?'把手指轻按在脸颊旁，等她来蹭。':'把鼠标停在脸颊旁，等她来蹭。';
}
function setView(view){
  if(!scene)return;
  resetInput();scene.setView(view);selectedView(view);
}
function callCat(){
  if(!scene)return;
  scene.call();pet.callSound();
}
function stopCameraPointer(event){
  touches.delete(event.pointerId);
  if(cameraPointer!==event.pointerId && !pinchDistance)return;
  if(event.type==='pointerup' && dragStart && !dragStart.moved && mode==='pet' && !pinchDistance){
    const t=performance.now(),p=[event.clientX,event.clientY];
    if(lastPat && t-lastPat.t<440 && Math.hypot(p[0]-lastPat.p[0],p[1]-lastPat.p[1])<32){
      callCat();lastPat=null;
    }else lastPat={t,p};
  }
  cameraReleased();
  if(touches.size===1){
    const [id,p]=touches.entries().next().value;
    cameraPointer=id;dragStart={...p,moved:true};room.classList.add('dragging');
  }
}
// Capture camera gestures before the hand can claim the same pointer.
surface.addEventListener('pointerdown',e=>{
  if(!scene)return;
  if(e.pointerType==='touch')touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
  const pinch=touches.size>1;
  if(!pinch && e.button===0 && mode==='pet'){
    const hit=scene.hit(e.clientX,e.clientY);
    if(hit||scene.probeHand(e.clientX,e.clientY,hit))return;
  }
  if(e.button!==0 && e.button!==2 && e.button!==1)return;
  pet.reset();scene.release();scene.clearHand();cameraPointer=e.pointerId;
  dragStart={x:e.clientX,y:e.clientY,moved:false};
  if(pinch){
    const [a,b]=touches.values();pinchDistance=Math.max(1,Math.hypot(a.x-b.x,a.y-b.y));
  }
  // The hand releases the first finger when a second finger starts a pinch.
  // Keep its motion and release on the surface, even over the toolbar.
  for(const id of pinch?touches.keys():[e.pointerId]){
    try{surface.setPointerCapture(id)}catch{}
  }
  e.preventDefault();room.classList.add('dragging');
},true);
surface.addEventListener('pointermove',e=>{
  if(touches.has(e.pointerId))touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pinchDistance && touches.size>=2){
    const [a,b]=touches.values(),d=Math.max(1,Math.hypot(a.x-b.x,a.y-b.y));
    scene.zoom(Math.log(pinchDistance/d)*650);pinchDistance=d;return;
  }
  if(cameraPointer!==e.pointerId || !dragStart)return;
  const dx=e.clientX-dragStart.x,dy=e.clientY-dragStart.y;
  if(Math.abs(dx)+Math.abs(dy)>1)dragStart.moved=true;
  if(dx||dy){scene.orbit(dx,dy);selectedView(null)}
  dragStart.x=e.clientX;dragStart.y=e.clientY;
},true);
for(const event of ['pointercancel','pointerup'])surface.addEventListener(event,stopCameraPointer,true);
surface.addEventListener('contextmenu',e=>e.preventDefault());
surface.addEventListener('wheel',e=>{if(scene){e.preventDefault();scene.zoom(e.deltaY*(e.deltaMode===1?16:1))}},{passive:false});
const pet=attachPetting({
  surface,hand:$('hand'),handFlexSrc:assets.fingers,handAnchor:[.01222,.06352],
  soundEnabled:sound,reducedMotion:()=>reduced.matches,
  canPet:()=>!!scene && mode==='pet' && cameraPointer===null && !guide.open,
  renderer:{mapPoint(cx,cy){
    const r=surface.getBoundingClientRect(),x=r.left+cx,y=r.top+cy,hit=scene?.hit(x,y);
    return {x:cx/r.width,y:cy/r.height,part:hit?.part||null,hit,near:scene?.probeHand(x,y,hit)};
  }},
  getAffection:()=>scene?.getNuzzle().amount||0,
  getHandSpan:()=>scene?.handSpan()||0,
  getRestPoint(){
    const p=scene?.handRestPoint();
    if(!p)return null;
    const r=surface.getBoundingClientRect();
    return [(p.x-r.left)/r.width,(p.y-r.top)/r.height];
  },
  getStrokePath(){
    const r=surface.getBoundingClientRect(),p=scene?.projectPart('body');
    if(!p)return null;
    const x=(p.x-r.left)/r.width,y=(p.y-r.top)/r.height;
    return [[x-.045,y],[x,y],[x+.045,y+.015]];
  },
  onSample(s){
    if(!scene)return;
    scene.offerHand(s.within?s.near:null,s);
    if(!s.within || !s.hit){scene.release();return}
    scene.pet(s.hit,s);
  },
  onContactChange(active){room.classList.toggle('petting',active)}
});
$('hand').src=assets.hand;
function soundLabel(){
  const b=$('sound');b.setAttribute('aria-pressed',String(sound));
  b.setAttribute('aria-label',sound?'关闭呼噜声':'开启呼噜声');b.title=b.getAttribute('aria-label');
  b.querySelector('use').setAttribute('href',sound?'#speaker':'#quiet');
}
$('sound').onclick=()=>{sound=!sound;pet.setSound(sound);soundLabel();try{localStorage.setItem('at-home-petting.sound',sound?'on':'off')}catch{}};
function syncNap(){
  const down=scene?.getPose().asleep;
  const b=$('nap');
  b.setAttribute('aria-pressed',String(!!down));
  b.querySelector('span').textContent=down?'叫醒':'打盹';
  b.title=(down?'叫醒':'打盹')+'（Z）';
}
function toggleNap(){
  if(!scene)return;
  resetInput();
  scene.setPose(scene.getPose().asleep?'idle':'nap');
  syncNap();
}
$('nap').onclick=toggleNap;
$('call').onclick=callCat;
for(const b of viewButtons)b.onclick=()=>setView(b.dataset.view);
for(const b of modeButtons)b.onclick=()=>setMode(b.dataset.mode);
$('help').onclick=()=>{resetInput();guide.showModal()};
$('close').onclick=()=>guide.close();
guide.addEventListener('click',e=>{
  if(e.target!==guide)return;
  const r=guide.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)guide.close();
});
$('fullscreen').hidden=!document.fullscreenEnabled;
$('fullscreen').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await room.requestFullscreen()}catch{}};
document.addEventListener('fullscreenchange',()=>{
  const b=$('fullscreen'),active=!!document.fullscreenElement;
  b.setAttribute('aria-label',active?'退出全屏':'全屏');b.title=b.getAttribute('aria-label');
  b.querySelector('use').setAttribute('href',active?'#shrink':'#expand');
});
document.addEventListener('keydown',e=>{
  if(!scene||guide.open||e.altKey||e.ctrlKey||e.metaKey)return;
  if(e.code==='KeyZ'&&!e.repeat){e.preventDefault();toggleNap();return}
  const b=viewButtons[Number(e.key)-1];
  if(/^[1-5]$/.test(e.key)&&b){e.preventDefault();setView(b.dataset.view);return}
  const d={ArrowLeft:[45,0],ArrowRight:[-45,0],ArrowUp:[0,-35],ArrowDown:[0,35]}[e.key];
  if(d){e.preventDefault();pet.reset();scene.orbit(...d);selectedView(null)}
  // The camera and call buttons keep focus after a click. Let N still offer
  // a hand, but leave Space on a focused button for keyboard activation.
  if(mode==='pet'&&!e.repeat&&e.target!==surface&&
      (e.code==='KeyN'||(e.code==='Space'&&e.target===document.body))){
    e.preventDefault();surface.focus({preventScroll:true});
    surface.dispatchEvent(new KeyboardEvent('keydown',{code:e.code,cancelable:true}));
  }
});
window.addEventListener('blur',resetInput);
new ResizeObserver(()=>scene?.resize()).observe(surface);
$('download-model').href=assets.cat;
for(const entry of modelCredit){
  if(typeof entry==='string')$('credit').append(document.createTextNode(entry));
  else{const a=document.createElement('a');a.href=entry.url;a.textContent=entry.label;a.target='_blank';a.rel='noopener';$('credit').append(a)}
}
soundLabel();setMode('pet');
async function loadCat(){
  $('loading').hidden=false;$('retry').hidden=true;
  $('loading').firstElementChild.textContent='正在载入猫咪模型…';
  try{
    scene=await mountCatScene(canvas,{modelUrl:assets.cat,rigProfile:modelProfile,
      environmentUrl:assets.room,environmentType:'hdr',fabricUrl:assets.fabric,fabricNormalUrl:assets.fabricNormal,
      onReaction:text=>{
        syncNap();
        $('status').textContent=text;
        if(scene?.getNuzzle().phase==='sniff')room.classList.add('offered');
      }});
    scene.resize();scene.setView('front',true);selectedView('front');
    room.dataset.scene='cat3d';room.classList.add('ready');$('loading').hidden=true;
  }catch(error){
    console.error('Cat scene could not start',error);
    $('loading').firstElementChild.textContent=/webgl|context/i.test(String(error))?'需要开启浏览器的图形加速才能显示这只 3D 猫。':'猫咪模型未能载入。';
    $('retry').hidden=false;
  }
}
$('retry').onclick=()=>location.reload();
loadCat();
