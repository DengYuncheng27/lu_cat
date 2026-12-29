// Time is simulation time. A hidden tab or an open dialog cannot finish a visit.
const clamp=x=>Math.max(0,Math.min(x,1));
function ramp(t,a,b){
  const x=clamp((t-a)/(b-a));
  return x*x*(3-2*x);
}
const pulse=(t,a,b,c,d)=>ramp(t,a,b)*(1-ramp(t,c,d));
const arc=x=>4*x*(1-x);
const stages=[
  [0,'wake'],[1.3,'stretch'],[3.15,'sit'],[4.6,'wash'],
  [7.8,'walk'],[8.95,'approach'],[9.85,'greet'],[13.35,'settle'],[15.7,'idle']
];
const end=stages.at(-1)[0];

// Distinct envelopes let the shoulders start to rise while the paws are still
// stretched forward. A paw must be down before the other one can step.
export function sampleVisit(t,out={}){
  // Unload one wrist, reach, then put weight on it to free the other.
  out.brace=pulse(t,.74,1.3,1.56,2.19);
  out.stretch=pulse(t,1.38,2.46,3.02,3.72);
  // Leave enough room under the pelvis to draw in the last hind paw.
  // She sits into the haunches just after that paw reaches the cushion.
  out.arch=pulse(t,.94,1.96,3.42,4.53);
  out.sit=pulse(t,3.15,4.62,7.78,8.91);
  const reachL=ramp(t,1.05,1.66),reachR=ramp(t,1.73,2.36);
  const plantL=ramp(t,3.16,3.77),plantR=ramp(t,3.82,4.43);
  out.extendL=reachL*(1-plantL);
  out.extendR=reachR*(1-plantR);
  out.wash=pulse(t,4.72,5.37,7.04,7.65);
  out.bow=pulse(t,4.94,5.48,6.98,7.49);
  // The chin leads each stroke. The tongue follows and the wrist rolls last.
  out.lick=out.tongue=out.dab=0;
  for(const [start,speed] of [[5.35,1],[5.92,1.09],[6.57,.96]]){
    const a=(t-start)*speed;
    out.lick+=pulse(a,0,.15,.19,.46);
    out.tongue+=pulse(a,.073,.197,.239,.397);
    out.dab+=pulse(a,.153,.297,.346,.536);
  }
  out.stand=pulse(t,7.78,8.91,13.66,15.34);
  out.hips=pulse(t,7.84,8.95,13.32,14.58);
  out.notice=pulse(t,7.16,7.88,8.26,9.44);
  // Each hind paw moves just ahead of the forepaw on its own side. The
  // shoulders lead the pelvis between steps. Keep all four new footholds.
  out.backRight=ramp(t,7.9,8.41);
  out.right=ramp(t,8.13,8.76);
  out.backLeft=ramp(t,8.65,9.23);
  out.left=ramp(t,8.88,9.58);
  out.forward=.45*ramp(t,8.02,8.96)+.55*ramp(t,8.62,9.8);
  out.follow=.45*ramp(t,8.21,9.09)+.55*ramp(t,8.82,9.8);
  out.plantL=plantL*(1-out.left);
  out.plantR=plantR*(1-out.right);
  // Stand with the wrists under the shoulders. Place each paw farther
  // forward again before resting the chin between them.
  const foldL=ramp(t,14.03,14.61),foldR=ramp(t,14.65,15.21);
  out.bracedL=out.left*(1-foldL);
  out.bracedR=out.right*(1-foldR);
  out.liftL=.64*arc(reachL)+arc(plantL)+arc(out.left)+.47*arc(foldL);
  out.liftR=.61*arc(reachR)+arc(plantR)+arc(out.right)+.42*arc(foldR);
  out.rest=pulse(t,13.65,14.94,15.03,15.64);
  out.focus=1-ramp(t,14.95,15.69);
  out.soft=out.stretch*.75+out.bow*.41+out.lick*.58+out.rest*.69;
  return out;
}

export function createCompanion(quiet=false){
  let now=0,sinceTouch=-10,lastPress=-10,count=0;
  let visited=0,returning=0,lastInterest=0,lastMove=-10;
  let sweepX=0,sweepY=0,scored=false;
  const pose=sampleVisit(0),state={phase:'sleep',asleep:true,ear:0,earSide:1,attentive:false,pose,
    progress:0,weight:0,touches:0};
  function change(next){
    state.phase=next;
    state.asleep=next==='sleep';
    state.attentive=next==='idle'||next==='greet';
    count=state.touches=0;
    lastMove=-10;
    sweepX=sweepY=0;scored=false;
  }
  function sleep(){
    if(state.asleep)return false;
    if(visited&&!returning)returning=1;
    change('sleep');
    sinceTouch=-10;
    return true;
  }
  function wake(short=false){
    lastInterest=now;
    if(!state.asleep)return false;
    if(!returning)visited=0;
    change(short||quiet||returning?'idle':'wake');
    return true;
  }
  function touch(sample,which){
    lastInterest=now;
    if(!state.asleep||returning)return false;
    const kind=sample.gesture;
    if(kind==='press')lastPress=now;
    // A click reports both a press and a tap. Stationary hold samples,
    // including the ones from a hand left on the back, never build up.
    if(kind==='tap'&&now-lastPress<.36)return false;
    if(kind==='stroke'||kind==='scratch'){
      const {dx=0,dy=0}=sample;
      const speed=Math.hypot(dx,dy);
      if(!speed)return false;
      // One pass is one stroke, regardless of frame rate or length. Re-arm
      // after a pause or a real reversal, ignoring small lateral tremors.
      if(now-lastMove>.28||dx*sweepX+dy*sweepY<-.38*speed*Math.hypot(sweepX,sweepY)){
        sweepX=sweepY=0;scored=false;
      }
      lastMove=now;
      sweepX+=dx;sweepY+=dy;
      if(scored||Math.hypot(sweepX,sweepY)<.028||now-sinceTouch<.23)return false;
      scored=true;
    }else if(kind==='press'||kind==='tap'){
      const aiming=scored&&(sweepX||sweepY)&&now-sinceTouch<.18;
      sweepX=sweepY=0;scored=true;lastMove=now;
      if(aiming)return false;
    }else return false;
    sinceTouch=now;
    state.earSide=which;
    state.touches=++count;
    if(count>=3){wake();return true}
    return false;
  }
  function update(dt){
    now+=dt;
    if(returning){
      returning=Math.max(0,returning-dt/1.37);
      if(!returning)visited=0;
    }else if(state.phase==='idle'){
      if(!quiet&&now-lastInterest>100)sleep();
    }else if(!state.asleep){
      const before=visited;
      visited=Math.min(end,visited+dt);
      for(const [at,next] of stages)if(before<at&&visited>=at)change(next);
      lastInterest=now;
      if(visited>=end)visited=0;
    }
    if(count&&now-sinceTouch>5)count=0;
    state.ear=(quiet?.65:1)*(
      pulse(now-sinceTouch,0,.093,.12,.29)-.52*pulse(now-sinceTouch,.19,.32,.34,.53)
    );
    state.touches=count;
    state.progress=visited;
    state.weight=returning?ramp(returning,0,1):visited?1:0;
    if(visited)sampleVisit(visited,pose);
    return state;
  }
  return {state,update,touch,wake,sleep,interest(){lastInterest=now}};
}
