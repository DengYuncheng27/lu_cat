// Each view contains six renders of the same rig in two columns. The small
// contact map has one column per camera and separate awake/asleep silhouettes.
const views=['front','side','rear','overhead','face'];
const parts=[null,'body','head','nose','chin','pawL','earL','tail'];
const poses={idle:0,blink:1,rub:2,listen:3,settle:4,nap:5};
const clamp=(value,lo,hi)=>Math.min(hi,Math.max(lo,value));

async function picture(url){
  const image=new Image();
  image.src=url;
  await image.decode();
  return image;
}

export async function mountLightScene(canvas,assets,{onReaction,onCameraChange,reduced}){
  const [front,map]=await Promise.all([picture(assets.front),picture(assets.hits)]);
  const buffer=document.createElement('canvas');
  buffer.width=map.naturalWidth;buffer.height=map.naturalHeight;
  const context=buffer.getContext('2d');
  context.drawImage(map,0,0);
  const pixels=context.getImageData(0,0,buffer.width,buffer.height).data;
  const cols=buffer.width/views.length,rows=buffer.height/2;
  const ctx=canvas.getContext('2d',{alpha:false});
  let sheet=front,view='front',wanted=view,zoom=1,drag=0,lastTurn=-Infinity;
  let pose='idle',asleep=false,resting=false,hold,timer,blink;
  let width,height,span,anchors={};

  function draw(){
    const w=sheet.naturalWidth/2,h=sheet.naturalHeight/3,index=poses[pose];
    const x=width/span/2,y=height/span;
    ctx.drawImage(sheet,(index%2+(1-x)/2)*w,(Math.floor(index/2)+(1-y)/2)*h,
      w*x,h*y,0,0,canvas.width,canvas.height);
  }
  function resize(){
    width=Math.max(canvas.clientWidth,1);height=Math.max(canvas.clientHeight,1);
    const ratio=Math.min(devicePixelRatio||1,Math.sqrt(3600000/(width*height)));
    const w=Math.round(width*ratio),h=Math.round(height*ratio);
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
    anchors={};
    span=Math.max(height,width/2)*zoom;
    draw();
  }
  function partAt(x,y){
    if(x<0||x>=cols||y<0||y>=rows)return null;
    const i=(y+(asleep?rows:0))*buffer.width+views.indexOf(view)*cols+x;
    return parts[Math.round(pixels[i*4]/35)];
  }
  function hit(x,y){
    const r=canvas.getBoundingClientRect();
    const col=Math.floor(((x-r.left-width/2)/(span*2)+.5)*cols);
    const row=Math.floor(((y-r.top-height/2)/span+.5)*rows);
    const part=partAt(col,row);
    return part?{part}:null;
  }
  // Keep keyboard gestures on the visible animal when zoomed or cropped.
  function projectPart(part){
    if(!anchors[part]){
      let best=Infinity;
      for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
        const dx=((x+.5)/cols-.5)*span*2,dy=((y+.5)/rows-.5)*span;
        if(Math.abs(dx)>=width/2||Math.abs(dy)>=height/2)continue;
        const found=partAt(x,y);
        if(!found)continue;
        const d=dx*dx+dy*dy+(found===part?0:span*span*4);
        if(d<best){best=d;anchors[part]={dx,dy}}
      }
    }
    if(!anchors[part])return null;
    const r=canvas.getBoundingClientRect(),{dx,dy}=anchors[part];
    return {x:r.left+width/2+dx,y:r.top+height/2+dy};
  }
  function show(next,duration){
    clearTimeout(timer);
    if(next!==pose){pose=next;draw()}
    if(duration)timer=setTimeout(()=>show(asleep?'nap':'idle'),duration);
  }
  function blinkLater(){
    blink=setTimeout(()=>{
      if(pose==='idle'&&!reduced.matches&&!document.hidden)show('blink',150);
      blinkLater();
    },3600+Math.random()*3100);
  }
  function setPose(next){
    asleep=next==='nap';anchors={};clearHand();
    if(reduced.matches)show(asleep?'nap':'idle');
    else show('settle',asleep?380:190);
    onReaction(asleep?'她把下巴搁到前爪上，慢慢睡着了':'她听见动静，慢慢抬起头','action');
  }
  function call(){
    if(asleep)setPose('idle');
    else onReaction('她转了转耳朵，抬头望过来','action');
    show('listen',1500);
  }
  function pet({part},{gesture}){
    if(gesture==='hover')return;
    if(asleep){
      if(part==='nose'&&(gesture==='press'||gesture==='tap'))setPose('idle');
      return;
    }
    const listen=['tail','pawL','earL','nose'].includes(part);
    show(listen?'listen':'rub',880);
    onReaction(listen?'她悄悄听着你的动静':part==='chin'?'她抬起了下巴':'她舒服地眯起了眼睛','part');
  }
  function clearHand(){clearTimeout(hold);hold=null;resting=false}
  function probeHand(x,y,contact){
    if(asleep||!['head','chin','nose'].includes(contact?.part))return null;
    const nose=projectPart('nose');
    return nose?{horizontal:(x-nose.x)/span*3}:null;
  }
  function offerHand(near,sample){
    if(!near||sample.down||sample.speed>.15){clearHand();return}
    if(!hold)hold=setTimeout(()=>{
      resting=true;show('rub',1800);onReaction('她把脸颊贴了过来');
    },540);
  }
  async function setView(key){
    if(!views.includes(key))return;
    wanted=key;onCameraChange(key);
    canvas.setAttribute('aria-busy','true');
    try{
      const image=key===view?sheet:key==='front'?front:await picture(assets[key]);
      if(key!==wanted)return;
      sheet=image;view=key;zoom=1;drag=0;clearHand();resize();
    }catch{
      if(key!==wanted)return;
      wanted=view;onCameraChange(view);onReaction('这个视角没能加载，请再试一次','action');
    }finally{
      if(wanted===view)canvas.removeAttribute('aria-busy');
    }
  }
  function orbit(dx,dy){
    const now=performance.now();
    drag+=Math.abs(dx)>Math.abs(dy)?dx:dy;
    if(Math.abs(drag)>=34&&now-lastTurn>180){
      lastTurn=now;
      setView(views[(views.indexOf(wanted)+Math.sign(drag)+views.length)%views.length]);
      drag=0;
    }
  }
  resize();blinkLater();
  return {hit,projectPart,probeHand,offerHand,pet,release:()=>{},clearHand,call,setPose,setView,orbit,resize,
    zoom(delta){zoom=clamp(zoom*Math.exp(-delta*.0011),1,1.85);resize()},
    handSpan:()=>span*.16,handRestPoint:()=>projectPart('nose'),chinPoint:()=>null,
    getNuzzle:()=>({amount:resting?.45:0}),getView:()=>wanted,getPose:()=>({asleep}),
    dispose(){clearHand();clearTimeout(timer);clearTimeout(blink)}};
}
