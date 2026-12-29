import {createJourney} from './journey.js';
import {sampleVisit} from './companion.js';

const clamp=t=>Math.max(0,Math.min(t,1));
const smooth=t=>clamp(t)**2*(3-2*clamp(t));
export const ballRadius=.204;
export const contactTime=.58;

// Reuse the sit and its two planted paws without triggering the grooming
// sequence. The cat shifts her weight before reaching up at the visitor.
export function watchWindow(t,weight=1,out={}){
  const rise=smooth((t-.17)/1.53)*smooth((9.94-t)/1.67);
  const s=sampleVisit(3.15+1.48*rise,out.pose);
  s.stretch=s.soft=0;
  // On a new destination, withdraw from the window first. The wrist
  // then travels outside the bib before the chest settles onto the paws.
  s.raise=smooth((t-4.51)/.79)*smooth((6.77-t)/.92)*smooth((weight-.31)/.51);
  s.swat=smooth((t-5.23)/.27)*smooth((5.92-t)/.34)*smooth((weight-.82)/.18);
  out.pose=s;out.progress=t;
  out.weight=weight*smooth(t/.32)*smooth((10-t)/.31);
  return out;
}

// The ball follows its own clock. It can still be rolling after a change of
// destination, or while the cat finishes turning and plants the last paw.
export function createPlay(paw,quiet=false){
  const journey=createJourney(),route=journey.state;
  const ball={x:1.36,z:.79,height:0};
  const state={phase:'rest',ball,route,destination:0,chasing:false,watching:false,lookout:null,
    direction:1,age:0,marker:0,pursuit:0,swipe:1};
  let roll=null,queued=null,fade=null;
  // Transfer the greeting's short step into the room. Once her paws have
  // landed, folding her elbows or going back to sleep leaves them in place.
  function approach(life,scale){
    if(!life.weight||(!life.pose.stand&&!life.pose.forward)||route.active){life.step=null;return}
    if(!life.step){
      const target=Math.max(-2.85,Math.min(2.85,route.x+.048+.20*life.heading));
      life.step={fromX:route.x,fromZ:route.z,x:(target-route.x)/scale,
        z:Math.min(.077,(.4-route.z)/scale)};
    }
    const step=life.step;
    // Interrupting a visit freezes the clock and fades just the local pose.
    step.progress=life.pose.forward;
    journey.jumpTo(step.fromX+step.x*scale*step.progress,step.fromZ+step.z*scale*step.progress);
  }
  function sendBall(x,z,bounce,pace=.27){
    if(quiet){Object.assign(ball,{x,z,height:0});return}
    const distance=Math.hypot(ball.x-x,ball.z-z);
    roll={from:{...ball},x,z,time:0,bounce,duration:.48+pace*distance};
  }
  // A paw or the tail can disturb the yarn between deliberate strikes.
  function nudge(point){
    if(roll||quiet||state.chasing||ball.z>1.45)return;
    const dx=ball.x-point.x;
    if(Math.hypot(dx,point.y-ballRadius,point.z-ball.z)>.36)return;
    const x=Math.max(-3.8,Math.min(3.8,ball.x+.58*dx+.13*state.direction));
    sendBall(x,Math.min(1.50,ball.z+.59),.014);
  }
  function rollStep(dt){
    if(!roll)return;
    roll.time+=dt;
    const t=clamp(roll.time/roll.duration),{from,x,z,bounce}=roll;
    const f=t*(2-t);
    ball.x=from.x+f*(x-from.x);
    ball.z=from.z+f*(z-from.z)+Math.min(.13,Math.abs(x-from.x)*.08)*Math.sin(f*Math.PI);
    const hop=t<.29?t/.29:clamp((t-.29)/.19);
    ball.height=from.height*(1-f)+4*hop*(1-hop)*bounce*(t<.29?1:.29);
    if(t>=1){Object.assign(ball,{x,z,height:0});roll=null}
  }
  function transition(phase){state.phase=phase;state.age=0}
  function begin({x,chasing,window}){
    queued=null;fade=null;
    state.chasing=chasing;state.watching=window;
    state.marker=0;
    transition('ready');
    if(window)return;
    state.destination=x;
    state.direction=x>route.x?1:-1;
    if(chasing){
      sendBall(x+paw.x+.056*state.direction,paw.z+.43,.044,.51);
    }else{
      state.marker=quiet?0:1;
    }
  }
  function request(x,chasing=false,window=false){
    if(!Number.isFinite(x))return false;
    x=Math.max(-2.85,Math.min(2.85,x));
    if(!window&&!chasing&&!route.active&&Math.abs(route.x-x)<.27)return false;
    if(state.phase!=='rest'&&state.phase!=='stop'&&window===state.watching&&chasing===state.chasing&&
       (chasing||window||Math.abs(x-state.destination)<.1))return false;
    const next={x,chasing,window};
    if(route.active){
      queued=next;journey.stop();transition('stop');state.marker=0;
    }else if(state.phase==='watch'||state.phase==='strike'){
      queued=next;fade??=1;
    }else begin(next);
    return true;
  }
  function cancel(){
    queued=null;
    if(state.phase==='watch'||state.phase==='strike'){fade??=1;return}
    state.marker=0;state.chasing=state.watching=false;
    journey.stop();
    transition(route.active?'stop':'rest');
  }
  function update(dt,ready=true){
    rollStep(dt);
    state.age+=dt;
    const tracking=state.chasing&&state.phase!=='stop'?1:0;
    state.pursuit+=(tracking-state.pursuit)*(1-Math.exp(-dt*9));
    if(state.phase==='ready'&&ready&&(!state.chasing||quiet||state.age>=.22)){
      if(state.watching)transition('watch');
      else if(quiet){journey.jumpTo(state.destination);transition('rest')}
      else if(journey.start(state.destination))transition('walk');
      else transition('rest');
    }
    if(state.phase==='walk'||state.phase==='stop'){
      journey.update(dt);
      const distance=Math.abs(state.destination-route.x);
      state.marker=Math.min(state.marker,smooth((distance-.45)/.73));
      if(!route.active){
        const strike=state.phase==='walk'&&state.chasing;
        state.swipe=1;
        transition(strike?'strike':'rest');
        if(queued)begin(queued);
      }
    }else if(state.phase==='watch'){
      const end=quiet?3:10;
      if(fade!==null)fade=Math.max(0,fade-dt/.84);
      state.lookout=quiet?null:watchWindow(state.age,smooth(fade??1),state.lookout||{});
      if(state.age>=end||fade===0){
        state.lookout=null;state.watching=false;fade=null;
        if(queued)begin(queued);else transition('rest');
      }
    }else if(state.phase==='strike'){
      if(fade!==null)fade=Math.max(0,fade-dt/.44);
      state.swipe=smooth(fade??1);
      if(fade===null&&state.age>=contactTime&&state.age-dt<contactTime){
        sendBall(-state.direction*1.62,1.08,.071);
        rollStep(state.age-contactTime);
      }
      if(state.age>2.35||fade===0){
        fade=null;transition('rest');
        if(queued)begin(queued);
      }
    }
    if(state.phase==='rest'){state.chasing=false;state.marker=0}
    return state;
  }
  return {state,approach,nudge,goTo:x=>request(x),chase:()=>request(route.x>.42?-2.14:Math.min(2.26,1.87-paw.x),true),
    watch:()=>request(route.x,false,true),cancel,update};
}
