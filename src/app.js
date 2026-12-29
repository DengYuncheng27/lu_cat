import {mountCatScene} from './scene.js';
import {attachPetting} from './hand.js';
import {createDemoHand} from './demo-hand.js';
import {assets} from './assets.js';
import {modelProfile,modelCredit} from './model.js';
import {setupWishes} from './wishes.js';
import {createReactions} from './reactions.js';
import {setupProjectLike} from './project-like.js';

const $=id=>document.getElementById(id);
const room=$('room'), surface=$('surface'), canvas=$('fur'), guide=$('guide');
const wishes=$('wishes'),openWishes=setupWishes(wishes);
setupProjectLike($('project-like'),$('like-count'),$('like-error'));
const modalOpen=()=>guide.open||wishes.open;
let scene=null, mode='pet', cameraPointer=null, pair=null, pairFrame=0, sound=false;
const touches=new Map(), reduced=matchMedia('(prefers-reduced-motion: reduce)');
const compact=matchMedia('(max-width:800px), (max-width:1024px) and (max-height:520px)');
const viewToggle=$('switch-view');
const viewKeys=['front','side','rear','overhead','face','home'];
const viewButtons=[...document.querySelectorAll('[data-view]')];
const modeButtons=[...document.querySelectorAll('[data-mode]')];
let lastPat=null,dragStart=null,offerOnRest=false,offerFrame=0;
let evening=false;
function hoverSpot(key=''){
  if((surface.dataset.spot||'')===key)return;
  if(key)surface.dataset.spot=key;
  else delete surface.dataset.spot;
  hint();
}
try{
  sound=localStorage.getItem('at-home-petting.sound')==='on';
  evening=localStorage.getItem('at-home-petting.evening')==='on';
}catch{}

const reactions=createReactions(text=>{
  $('status').textContent=text;
  $('tip').classList.toggle('reacting',!!text);
  if(text)room.classList.add('interacted');
});
function interactionHint(){
  if(mode==='orbit')return '拖动环看 · 滚轮缩放';
  const pose=scene?.getPose(),view=scene?.getView();
  if(scene?.isMoving()){
    if(pose.watching)return evening?'看她追着微光转头':'看她追着蝴蝶转头';
    return pose.chasing?'她在追毛线球':'她在找个舒服的位置';
  }
  switch(surface.dataset.spot){
    case 'lamp':return evening?'点台灯，切回白天':'点台灯，看看夜景';
    case 'window':return evening?'点窗户，唤来一只萤火虫':'点窗户，唤来一只黄蝴蝶';
    case 'ball':return '点毛线球，等她拨回来';
    case 'bench':return '点这里，叫她走过来';
  }
  if(view==='home')return pose.asleep?'轻摸三下叫醒她 · 点红球陪她玩':'点长榻让她过去 · 点红球陪她玩';
  if(pose?.asleep)return '她睡着了，轻轻摸她几下';
  if(compact.matches)return '单指抚摸 · 双指环看或缩放';
  if(view==='rear')return '顺着后背摸摸她，试试碰一下尾尖';
  if(view==='overhead')return '从肩膀顺着后背慢慢摸';
  return '停在胡须旁，等她来蹭你';
}
function hint(){$('tip-text').textContent=interactionHint()}
function selectedView(view){
  for(const button of viewButtons)button.setAttribute('aria-pressed',String(button.dataset.view===view));
  hint();
}
function cameraReleased(){
  cancelAnimationFrame(pairFrame);
  cameraPointer=pair=dragStart=null;pairFrame=0;
  room.classList.remove('dragging');
}
function resetInput(){
  cancelOffer();hoverSpot();
  reactions.release();pet.reset();scene?.release();scene?.clearHand();touches.clear();cameraReleased();
}
function setMode(next){
  resetInput();mode=next;room.dataset.mode=next;
  for(const button of modeButtons)button.setAttribute('aria-pressed',String(button.dataset.mode===next));
  reactions.clear();hint();
}
function showViews(open){
  room.classList.toggle('choosing',open);
  viewToggle.setAttribute('aria-expanded',String(open));
  viewToggle.querySelector('use').setAttribute('href',open?'#closemark':'#camera');
  viewToggle.querySelector('span').textContent=open?'收起':'视角';
}
function setView(view){
  if(!scene)return;
  if(room.classList.contains('choosing')){
    showViews(false);
    viewToggle.focus({preventScroll:true});
  }
  resetInput();reactions.clear();
  scene.setView(view,reduced.matches);
}
function visit(spot){
  if(!scene||!spot)return;
  if(spot.lamp){$('evening').click();return}
  setMode('pet');
  scene.visit(spot);
  syncNap();
}
function callCat(){
  if(!scene)return;
  scene.call();pet.callSound();
}
function cancelOffer(){
  offerOnRest=false;
  if(offerFrame)cancelAnimationFrame(offerFrame);
  offerFrame=0;
}
// The hand path is projected into screen coordinates. Sample it after the
// camera arrives, and let a new touch or a manual orbit take precedence.
function offerWhenFramed(){
  offerFrame=0;
  if(scene.getView()==='free'||scene.isMoving())return;
  if(!scene.getCamera().settled)offerFrame=requestAnimationFrame(offerWhenFramed);
  else if(scene.getPose().attentive)pet.startGesture(true);
}
function offer(){
  if(!scene)return;
  setMode('pet');
  if(scene.isMoving()){
    offerOnRest=true;
    reactions.react('等她趴稳再伸手','action');
    return;
  }
  if(scene.getPose().asleep)scene.call(true);
  if(['home','rear','overhead','free'].includes(scene.getView())){
    scene.setView('front',reduced.matches,true);
  }
  surface.focus({preventScroll:true});
  const {phase,attentive,heading}=scene.getPose();
  if(!attentive){
    if(phase==='approach')pet.greet(heading);
    else if(phase==='settle')offerOnRest=true;
    reactions.react(offerOnRest?'等她趴稳再伸手':'她走近时，手会伸到她脸旁','action');
    return;
  }
  offerWhenFramed();
}
function fingerPair(){
  const [a,b]=touches.values();
  return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
}
// Read both fingers together, once per frame. A symmetric pinch should not
// rotate the camera while the two separate pointermove events arrive.
function movePair(){
  pairFrame=0;
  const next=fingerPair(),dx=next.x-pair.x,dy=next.y-pair.y;
  if(Math.hypot(dx,dy)>1.5){
    scene.orbit(dx,dy);
    pair.x=next.x;pair.y=next.y;
  }
  if(Math.abs(next.d-pair.d)>1.5){
    scene.zoom(Math.log(pair.d/next.d)*650);
    pair.d=next.d;
  }
}
function stopCameraPointer(event){
  if(event.isPrimary)reactions.release();
  if(pairFrame){cancelAnimationFrame(pairFrame);movePair()}
  touches.delete(event.pointerId);
  if(cameraPointer!==event.pointerId && !pair)return;
  if(event.type==='pointerup' && dragStart && !dragStart.moved && mode==='pet' && !pair){
    const t=performance.now(),p=[event.clientX,event.clientY];
    if(dragStart.spot){visit(dragStart.spot);lastPat=null}
    else if(lastPat && t-lastPat.t<440 && Math.hypot(p[0]-lastPat.p[0],p[1]-lastPat.p[1])<32){
      callCat();lastPat=null;
    }else lastPat={t,p};
  }
  cameraReleased();
  // Ignore the remaining finger until lift. The next touch pets immediately.
  if(touches.size)cameraPointer=touches.keys().next().value;
  if(touches.size>1)pair=fingerPair();
}
// Capture camera gestures before the hand can claim the same pointer.
surface.addEventListener('pointerdown',e=>{
  if(!scene)return;
  if(room.classList.contains('choosing'))showViews(false);
  if(e.pointerType==='touch')touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
  const pinch=touches.size>1;
  let spot=null;
  if(!pinch && e.button===0 && mode==='pet'){
    const hit=scene.hit(e.clientX,e.clientY,true);
    spot=scene.spotAt(e.clientX,e.clientY,hit);
    if(!scene.isMoving()&&!spot?.ball&&(hit||scene.probeHand(e.clientX,e.clientY,hit)||(!spot&&e.pointerType==='touch'))){
      reactions.contact(true);return;
    }
  }
  if(e.button!==0 && e.button!==2 && e.button!==1)return;
  hoverSpot();reactions.release();pet.reset();scene.release();scene.clearHand();cameraPointer=e.pointerId;
  dragStart={x:e.clientX,y:e.clientY,moved:false,spot};
  if(pinch){
    pair=fingerPair();reactions.cancelPending();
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
  if(pair){
    if(!pairFrame)pairFrame=requestAnimationFrame(movePair);
    return;
  }
  if(cameraPointer!==e.pointerId || !dragStart)return;
  const dx=e.clientX-dragStart.x,dy=e.clientY-dragStart.y;
  if(!dragStart.moved&&Math.hypot(dx,dy)<4)return;
  dragStart.moved=true;
  if(dx||dy)scene.orbit(dx,dy);
  dragStart.x=e.clientX;dragStart.y=e.clientY;
},true);
for(const event of ['pointercancel','pointerup'])surface.addEventListener(event,stopCameraPointer,true);
surface.addEventListener('pointerleave',()=>hoverSpot());
surface.addEventListener('contextmenu',e=>e.preventDefault());
surface.addEventListener('wheel',e=>{if(scene){e.preventDefault();scene.zoom(e.deltaY*(e.deltaMode===1?16:1));pet.followView()}},{passive:false});
const pet=attachPetting({
  surface,
  onHand:__DEMO_CAT__?createDemoHand(surface,$('hand'),assets,()=>scene?.handSpan()||0):state=>scene?.setHand(state),
  soundEnabled:sound,reducedMotion:()=>reduced.matches,
  canPet:()=>!!scene && !scene.isMoving() && mode==='pet' && cameraPointer===null && !modalOpen(),
  renderer:{mapPoint(cx,cy){
    const r=surface.getBoundingClientRect(),x=r.left+cx,y=r.top+cy,hit=scene?.hit(x,y);
    const spot=scene?.spotAt(x,y,hit),near=spot?.ball?null:scene?.probeHand(x,y,hit);
    hoverSpot(spot&&!near?(spot.ball?'ball':spot.window?'window':spot.lamp?'lamp':'bench'):'');
    return {x:cx/r.width,y:cy/r.height,part:spot?.ball?null:hit?.part||null,hit:spot?.ball?null:hit,near};
  }},
  isAsleep:()=>!!scene?.getPose().asleep,
  getAffection:()=>scene?.getNuzzle().amount||0,
  getChin:()=>scene?.chinPoint(),
  getRestPoint(side){
    const p=scene?.handRestPoint(side);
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
    if(s.within)cancelOffer();
    scene.offerHand(s.within?s.near:null,s);
    if(!s.within || !s.hit){scene.release();return}
    if(!s.down&&(s.gesture==='stroke'||s.gesture==='scratch'))reactions.contact(false);
    scene.pet(s.hit,s);
  },
  onContactChange(active){room.classList.toggle('petting',active)}
});
function soundLabel(){
  const b=$('sound');b.setAttribute('aria-pressed',String(sound));
  b.setAttribute('aria-label',sound?'关闭音效':'开启音效');b.title=b.getAttribute('aria-label');
  b.querySelector('use').setAttribute('href',sound?'#speaker':'#quiet');
}
$('sound').onclick=()=>{sound=!sound;pet.setSound(sound);soundLabel();try{localStorage.setItem('at-home-petting.sound',sound?'on':'off')}catch{}};
function lightLabel(){
  const b=$('evening');
  b.setAttribute('aria-pressed',String(evening));
  b.querySelector('span').textContent=evening?'白天':'晚灯';
  b.querySelector('use').setAttribute('href',evening?'#sunmark':'#crescent');
  b.title=(evening?'切回白天':'点亮晚灯')+'（L）';
}
$('evening').onclick=()=>{
  evening=!evening;scene?.setEvening(evening);lightLabel();hint();
  try{localStorage.setItem('at-home-petting.evening',evening?'on':'off')}catch{}
};
function syncNap(){
  const pose=scene?.getPose(),down=pose?.asleep||pose?.napOnRest;
  $('play').setAttribute('aria-busy',String(!!pose?.chasing));
  const b=$('nap');
  b.setAttribute('aria-pressed',String(!!down));
  b.querySelector('span').textContent=down?'叫醒':'打盹';
  b.title=(down?'叫醒':'打盹')+'（Z）';
  hint();
}
function toggleNap(){
  if(!scene)return;
  resetInput();
  const pose=scene.getPose();
  scene.setPose(pose.asleep||pose.napOnRest?'idle':'nap');
  syncNap();
}
$('nap').onclick=toggleNap;
$('offer').onclick=offer;
$('play').onclick=()=>visit({ball:true});
$('call').onclick=callCat;
viewButtons.forEach(b=>{
  const i=viewKeys.indexOf(b.dataset.view);
  b.title=b.textContent+'（'+(i+1)+'）';
  b.setAttribute('aria-keyshortcuts',String(i+1));
  b.onclick=()=>setView(b.dataset.view);
});
for(const b of modeButtons)b.onclick=()=>setMode(b.dataset.mode);
viewToggle.onclick=()=>showViews(!room.classList.contains('choosing'));
$('help').onclick=()=>{resetInput();guide.showModal()};
$('wish').onclick=()=>{resetInput();openWishes()};
for(const dialog of [guide,wishes]){
  dialog.querySelector('.close').onclick=()=>dialog.close();
  dialog.addEventListener('click',e=>{
    if(e.target!==dialog)return;
    const r=dialog.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();
  });
}
$('fullscreen').hidden=!document.fullscreenEnabled;
$('fullscreen').onclick=async()=>{
  if(guide.open)guide.close();
  try{if(document.fullscreenElement)await document.exitFullscreen();else await room.requestFullscreen()}
  catch{reactions.react('当前浏览器无法进入全屏','action')}
};
document.addEventListener('fullscreenchange',()=>{
  const b=$('fullscreen'),active=!!document.fullscreenElement;
  b.setAttribute('aria-label',active?'退出全屏':'全屏');b.title=b.getAttribute('aria-label');
  b.querySelector('use').setAttribute('href',active?'#shrink':'#expand');
});
function layout(){
  const tools=document.querySelector('.utilities'),repo=document.querySelector('.repo');
  room.classList.toggle('compact',compact.matches);
  showViews(false);
  if(compact.matches){
    if(mode==='orbit')setMode('pet');
    $('guide-tools').append($('fullscreen'),repo);
  }else{
    tools.insertBefore(repo,tools.querySelector('.divider'));
    tools.insertBefore($('fullscreen'),$('help'));
  }
  surface.setAttribute('aria-label',compact.matches?'单指滑动抚摸，双指拖动环看，捏合缩放。':'抚摸猫咪，点红球陪她玩，点长榻让她过去。拖动空处或按方向键环看，滚轮缩放。');
  $('help').title=compact.matches?'玩法与设置':'玩法与快捷键（?）';
  $('help').setAttribute('aria-label',compact.matches?'玩法与设置':'玩法与快捷键');
  hint();
}
compact.addEventListener('change',layout);
layout();
document.addEventListener('keydown',e=>{
  if(!scene||modalOpen()||e.altKey||e.ctrlKey||e.metaKey||e.isComposing)return;
  if(e.key==='Escape'&&room.classList.contains('choosing')){showViews(false);viewToggle.focus();return}
  if(e.key==='?'&&!e.repeat){e.preventDefault();$('help').click();return}
  if(e.code==='KeyN'&&!e.repeat){e.preventDefault();e.stopPropagation();offer();return}
  if(e.code==='KeyZ'&&!e.repeat){e.preventDefault();toggleNap();return}
  if(e.code==='KeyB'&&!e.repeat){e.preventDefault();$('play').click();return}
  if(e.code==='KeyL'&&!e.repeat){e.preventDefault();$('evening').click();return}
  const view=viewKeys[Number(e.key)-1];
  if(view){e.preventDefault();setView(view);return}
  const d={ArrowLeft:[45,0],ArrowRight:[-45,0],ArrowUp:[0,-35],ArrowDown:[0,35]}[e.key];
  if(d){e.preventDefault();pet.reset();scene.orbit(...d)}
  // Preserve Space as the native activation key on focused buttons.
  if(mode==='pet'&&!e.repeat&&e.code==='Space'&&e.target===document.body){
    e.preventDefault();surface.focus({preventScroll:true});
    pet.startGesture(false);
  }
},true);
window.addEventListener('blur',resetInput);
new ResizeObserver(()=>scene?.resize()).observe(surface);
for(const entry of modelCredit){
  if(typeof entry==='string')$('credit').append(document.createTextNode(entry));
  else{const a=document.createElement('a');a.href=entry.url;a.textContent=entry.label;a.target='_blank';a.rel='noopener';$('credit').append(a)}
}
soundLabel();lightLabel();setMode('pet');
function showRecovery(graphics){
  const chrome=/Chrome\//.test(navigator.userAgent)&&!/Edg\/|OPR\//.test(navigator.userAgent);
  $('loading').classList.add('failed');
  $('progress').hidden=true;
  $('load-text').textContent=graphics?'当前浏览器暂时无法显示 3D 画面':'猫咪没能加载，请检查网络后重试。';
  $('recovery').hidden=false;
  $('open-wishes').onclick=openWishes;
  $('graphics-help').hidden=!(graphics&&chrome);
  if(!graphics)return;
  const copy=(button,url)=>{
    const title=button.textContent;
    let reset;
    button.onclick=async()=>{
      const field=$('copy-manually');
      field.hidden=true;
      clearTimeout(reset);
      try{
        await navigator.clipboard.writeText(url);
        button.textContent='已复制';
        reset=setTimeout(()=>{button.textContent=title},1800);
      }catch{
        button.textContent=title;
        field.value=url;field.hidden=false;field.focus();field.select();
      }
    };
  };
  copy($('copy-settings'),'chrome://settings/system');
  if(__DEMO_CAT__)return;
  const site='https://mimi.su7.space/';
  const phone=$('phone-link'),qr=phone.querySelector('img');
  qr.onload=()=>{phone.hidden=false};
  qr.src=assets.qr;
  $('copy-site').hidden=false;
  copy($('copy-site'),site);
  if(/Windows/.test(navigator.userAgent)&&!/Edg\//.test(navigator.userAgent)){
    $('open-edge').href='microsoft-edge:'+site;
    $('open-edge').hidden=false;
  }
}
async function loadCat(){
  const loading=$('loading'),progress=$('progress'),label=$('load-text');
  const controls=[surface,...document.querySelectorAll('.chrome')];
  for(const control of controls)control.inert=true;
  let contextFailed=false;
  canvas.addEventListener('webglcontextcreationerror',()=>{contextFailed=true},{once:true});
  try{
    scene=await mountCatScene(canvas,{modelUrl:assets.cat,handUrl:assets.touch,rigProfile:modelProfile,isPaused:modalOpen,evening,onCameraChange:selectedView,
      environmentUrl:assets.room,environmentType:'hdr',fabricUrl:assets.fabric,fabricNormalUrl:assets.fabricNormal,
      onModelProgress({loaded,total}){
        if(progress.hidden)return;
        const bytes=Number(loading.dataset.bytes)||total;
        if(!bytes)return;
        const pct=Math.min(100,Math.floor(loaded/bytes*100));
        if(progress.hasAttribute('value')&&progress.value===pct)return;
        progress.value=pct;
        label.textContent=pct===100?'嘘，她睡着了…':'正在载入橘猫 · '+pct+'%';
      },
      onRest(){
        syncNap();
        if(offerOnRest){offerOnRest=false;offer()}
      },
      onPhase(phase,heading){
        syncNap();
        if(phase==='wake'&&scene.getView()==='home'){
          scene.setView('front',reduced.matches,true);pet.followView(4000);
        }else if(phase==='approach'){
          if(['front','face','side','home'].includes(scene.getView()))pet.greet(heading);
        }else if(phase==='settle')pet.endGreeting();
        else if(phase==='idle'&&offerOnRest&&!scene.isMoving()){offerOnRest=false;offerWhenFramed()}
        else if(phase==='stretch'||phase==='wash')pet.makeRoom();
        else if(phase==='greet')reactions.clear();
        else if(phase==='wake'||phase==='walk')pet.followView(4000);
      },
      onReaction:(text,kind)=>{
        if(kind==='action')syncNap();
        reactions.react(text,kind);
      }});
    scene.resize();scene.setView('home',true);syncNap();
    room.dataset.scene='cat3d';room.classList.add('ready');$('loading').hidden=true;
    for(const control of controls)control.inert=false;
  }catch(error){
    console.error('Cat scene could not start',error);
    showRecovery(contextFailed||/creating (?:a )?webgl context/i.test(String(error)));
  }
}
$('retry').onclick=()=>location.reload();
loadCat();
