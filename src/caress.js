import {Euler,Quaternion,Vector3,MathUtils} from 'three';

const clamp=MathUtils.clamp;
const smooth=value=>{const t=clamp(value,0,1);return t*t*(3-2*t)};
const mix=(value,target,dt,rate)=>value+(target-value)*(1-Math.exp(-dt*rate));
const faceParts=new Set(['chin','head','cheekL','cheekR','nose']);

export function createCaress(model,bones,profile={},onReaction=()=>{},quiet=false) {
  const spine=model.getObjectByName('spine'),neck=bones.neck,head=bones.head;
  const euler=new Euler(),rotation=new Quaternion();
  const targets=profile.targets||{};
  const faceWidth=targets.cheekL&&targets.cheekR?
    new Vector3(...targets.cheekL).distanceTo(new Vector3(...targets.cheekR)):.103;
  const minX=profile.bounds?.[0]?.[0]??-.18,maxX=profile.bounds?.[1]?.[0]??.18;
  const faceX=targets.nose?.[0]??0;
  const faceCenter=(faceX-(minX+maxX)*.5)/Math.max(.001,maxX-minX);
  const faceRange=faceWidth/Math.max(.001,maxX-minX);
  const state={phase:'idle',amount:0,side:0,gazeX:0,gazeY:0,attention:0,sniff:0};
  let offer=null,dwell=0,missing=0,opposite=0,coolUntil=0,start=0;
  let stretch=.8,armed=true,chosen=1,priorX=0,priorY=0,lastOfferedSide=0;
  let faceUntil=0,bodyUntil=0,faceSide=0,bodySide=0,face=0,body=0,side=0;
  let cheek=0,reach=0,slide=0,sniff=0,aimHeight=0,turnToward=0;
  function observe(near,sample={}){
    offer=near?{...near,velocity:Math.abs(sample.speed||0)*near.speedScale}:null;
  }
  function touch(hit,gesture,time){
    if(gesture==='hover')return;
    if(faceParts.has(hit.part)){
      faceUntil=time+(gesture==='press'||gesture==='tap'?.65:.28);
      faceSide=clamp((hit.local[0]-faceCenter)/Math.max(.055,faceRange*.5),-1,1);
      if(hit.part==='cheekL')faceSide=1;
      if(hit.part==='cheekR')faceSide=-1;
    }else if(hit.part==='body'){
      bodyUntil=time+(gesture==='press'||gesture==='tap'?.68:.34);
      bodySide=clamp(hit.local[0]*3,-1,1);
    }
  }
  function startApproach(time){
    chosen=Math.abs(offer.side)>.19?Math.sign(offer.side):lastOfferedSide||1;
    lastOfferedSide=chosen;priorX=offer.horizontal;priorY=offer.vertical;
    // Close fingers invite a cheek roll. Only open air beside the head
    // calls for a longer reach from the rib cage.
    stretch=clamp(.12+.94*smooth((Math.abs(offer.horizontal)-.31)/1.38),.18,1);
    start=time;armed=false;opposite=0;missing=0;state.phase='sniff';
    onReaction('她探过来闻了闻指尖');
  }
  function finish(time,interrupt){
    state.phase='release';start=time;coolUntil=time+(interrupt?1.12:2.85);
    dwell=0;missing=0;opposite=0;
  }
  function turn(bone,x,y,z){
    if(bone)bone.quaternion.multiply(rotation.setFromEuler(euler.set(x,y,z)));
  }
  function update(dt,time){
    const active=state.phase!=='idle'&&state.phase!=='release';
    const near=offer&&offer.reach>(active?.035:.10);
    const calm=near&&offer.velocity<(active?4.6:2.25);
    const opposing=active&&near&&Math.abs(offer.side)>.55&&Math.sign(offer.side)!==chosen;
    opposite=opposing?opposite+dt:Math.max(0,opposite-dt*2);
    missing=near?0:missing+dt;
    if(missing>.30)armed=true;
    if(near&&!active&&Math.hypot(offer.horizontal-priorX,offer.vertical-priorY)>.68)armed=true;
    if(state.phase==='idle'){
      dwell=calm&&armed&&time>=coolUntil?dwell+dt:Math.max(0,dwell-dt*3);
      if(dwell>=.32){dwell=0;startApproach(time)}
    }else if(state.phase==='release'){
      if(time-start>=.61)state.phase='idle';
    }else if(missing>.22||opposite>.25||(offer?.velocity>7.5)){
      finish(time,true);
    }
    let age=time-start;
    if(state.phase==='sniff'&&age>=.53){state.phase='lean';start=time;age=0}
    if(state.phase==='lean'&&age>=.68){state.phase='rub';start=time;age=0;onReaction('她把脸颊贴上来，沿着手掌蹭了一下','action')}
    if(state.phase==='rub'&&age>=1.11){finish(time,false);age=0}
    let reachTarget=0,pressTarget=0,slideTarget=0,sniffTarget=0,toward=0;
    if(state.phase==='sniff'){
      const t=smooth(age/.43);
      reachTarget=t*.37;sniffTarget=t*(.77+.23*Math.sin(age*14));toward=t*.48;
    }else if(state.phase==='lean'){
      const t=smooth(age/.68);
      reachTarget=.37+.63*t;pressTarget=smooth((t-.35)/.65)*.88;toward=.48-.35*t;
    }else if(state.phase==='rub'){
      const t=clamp(age/1.11,0,1);
      reachTarget=1-.18*smooth((t-.58)/.42);
      pressTarget=.88+.12*Math.sin(t*Math.PI);
      slideTarget=smooth(t);toward=.13-.32*smooth(t);
    }
    const investigating=state.phase==='sniff'||state.phase==='lean'||state.phase==='rub';
    const attention=investigating?1:near&&offer.velocity<4?.22:0;
    const attenuation=quiet?.60:1;
    const response=state.phase==='release'?4.5:8;
    reach=mix(reach,reachTarget*attenuation,dt,response);
    cheek=mix(cheek,pressTarget*attenuation,dt,response);
    slide=mix(slide,slideTarget*attenuation,dt,response);
    sniff=mix(sniff,sniffTarget*attenuation,dt,9);
    turnToward=mix(turnToward,toward*attenuation,dt,7.5);
    aimHeight=mix(aimHeight,near?offer.height:0,dt,5);
    state.attention=mix(state.attention,attention,dt,5);
    if(near){
      state.gazeX=mix(state.gazeX,clamp(offer.side,-1,1),dt,7);
      state.gazeY=mix(state.gazeY,offer.height,dt,7);
    }else{
      state.gazeX=mix(state.gazeX,0,dt,3);state.gazeY=mix(state.gazeY,0,dt,3);
    }
    // Do not blend the head directly toward an opposite hand in mid-rub.
    // The pose relaxes and re-acquires the second cheek as a new approach.
    state.side=mix(state.side,investigating?chosen:state.side,dt,7);
    state.amount=clamp(cheek,0,1);
    state.sniff=sniff;
    face=mix(face,time<faceUntil?.58*attenuation:0,dt,4.5);
    body=mix(body,time<bodyUntil?.74*attenuation:0,dt,3.5);
    side=mix(side,time<faceUntil?faceSide:time<bodyUntil?bodySide:side,dt,4);
    const signed=state.side,lean=signed*reach*stretch,press=signed*cheek;
    const stroked=face*(1-.65*reach);
    if(Math.max(reach,cheek,slide,sniff,Math.abs(turnToward),stroked,body)<.00008)return;
    // Spread the reach over the shoulder girdle, neck and head; the second
    // half turns the nose away slightly, exposing the cheek to the palm.
    turn(spine,-.033*body,.031*side*body+.018*lean,-.020*side*body-.010*lean);
    turn(bones.chest,.044*body-.017*reach,.030*side*body+.037*lean,-.026*side*body-.027*lean);
    if(neck){
      neck.position.x+=faceWidth*(.185*lean+.028*stroked*side);
      neck.position.z+=faceWidth*(.090*reach+.045*sniff);
    }
    if(head){
      head.position.x+=faceWidth*(.15*lean+.025*stroked*side);
      head.position.z+=faceWidth*(.05*sniff+.06*reach-.085*slide);
    }
    turn(neck,-.060*stroked-.042*body-.055*reach*aimHeight,
      .075*side*stroked+signed*turnToward*(.12+.11*stretch),-.045*side*stroked-.10*lean);
    turn(head,-.098*stroked-.032*sniff-.084*reach*aimHeight-.060*slide+.022*body,
      .097*side*stroked+signed*turnToward*(.20+.12*stretch)-.063*press,-.13*side*stroked-.18*press);
  }
  return {observe,touch,update,state};
}
