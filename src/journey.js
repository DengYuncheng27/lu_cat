// A cycle is one stride of each leg. The two paws on the same side follow
// each other, with the hind paw leading. Phase offsets leave two or three
// feet planted while the other legs swing.
const phases={hindPawR:0,pawR:.22,hindPawL:.5,pawL:.72};
const restPeriod=.6;
const clamp=x=>Math.max(0,Math.min(1,x));
const smooth=x=>clamp(x)**2*(3-2*clamp(x));
const destination=x=>Math.max(-2.85,Math.min(2.85,x));

// A short acceleration and braking phase with constant speed between them.
function cruise(x,duration,ramp=.44){
  const edge=Math.min(ramp,duration*.5);
  const t=Math.min(duration,Math.max(0,x));
  const u=Math.min(t,duration-t);
  const p=(u<edge?u*u/(2*edge):u-edge*.5)/(duration-edge);
  return t<duration*.5?p:1-p;
}

export function createJourney(){
  const feet=Object.fromEntries(Object.keys(phases).map(name=>[name,{}]));
  const state={active:false,x:0,z:0,yaw:0,lift:0,time:0,feet};
  let period=restPeriod,long=0,setback=0,boost=0;
  let startX=0,startZ=0,delta=0,angle=0,turn=0,coast=0,depth=0,cycles=0,routeEnd=0,brake=null;
  // Keep the rise and the fold on the same clock even when taking a
  // longer, slower stride in the middle of the seat.
  const duration=()=>cycles*period+3.46*restPeriod;
  function route(q){
    // Let the first step carry her into the bend. A short move is mostly a
    // side step. A long one has a straight middle and two slower curved ends.
    const base=cruise(q,routeEnd,turn+.16);
    const middle=smooth(.5+(q-routeEnd*.5+(delta>0?.4:0))/3.2);
    const progress=base+boost*(middle-base);
    const yaw=angle*(cruise(q,turn)-cruise(q-routeEnd+coast,coast));
    return {x:startX+delta*progress,z:(startZ+depth*4*progress)*(1-progress),yaw};
  }
  function path(q){
    if(brake===null||q<=brake)return route(q);
    const f=clamp((q-brake)/.74);
    const p=route(brake+.37*f*(2-f));
    // On interruption stop in depth as well. Recentring the body here
    // would pull a cat resting near the front edge off her planted paws.
    p.yaw*=1-smooth((q-brake)/(cycles-brake));
    return p;
  }
  function footprint(q,rear){
    const p=path(q);
    // The inner legs would step on each other if they kept the straight
    // stride's length and width while the body was pivoting.
    const arc=Math.max(Math.abs(path(q-.32).yaw-p.yaw),Math.abs(path(q+.32).yaw-p.yaw));
    p.pivot=Math.min(1.35,arc/.35);
    // Let the rib cage pass the planted forepaw before toe-off. Bias the
    // footprints along the seat, keeping the turn shallow in depth.
    const travel=smooth(p.yaw/angle),offset=setback*travel;
    p.x-=offset*Math.sin(p.yaw-.68);
    p.z-=.25*offset*Math.cos(p.yaw-.68);
    // On a straight pass the hind paw lands near the print the forepaw
    // just left. Fade the shorter reach out in a turn, before planting.
    if(rear)p.x-=Math.sign(delta)*.045*long*smooth(1-3*p.pivot)*travel;
    // Keep the outside paw close under the shoulder on the first turn.
    p.opening=q>0&&q<.5&&p.yaw>0;
    return p;
  }
  function start(targetX){
    if(state.active||!Number.isFinite(targetX))return false;
    startX=state.x;
    startZ=state.z;
    delta=destination(targetX)-startX;
    if(Math.abs(delta)<.01)return false;
    // The folded spine already points 39° to the left. Keep the chest
    // open to the front of the seat, where the toy and the visitor are.
    const distance=Math.abs(delta),stride=smooth(distance/3.2);
    setback=.16*stride;
    long=smooth((distance-3.2)/1.25);
    period=restPeriod+.11*long;
    state.right=delta>0;
    angle=delta>0?.54+1.42*stride+.24*long:-.28-.55*stride-.06*long;
    turn=.53+Math.abs(angle)/1.48;
    depth=Math.min(.21-.38*startZ,distance*.12);
    brake=null;
    // Reserve a wider arc for a right turn from her left-facing folded pose.
    const length=.92+(delta>0?.18:.35)*long;
    routeEnd=cycles=Math.ceil(Math.max(2*turn,distance/length+turn+.16));
    // Target a 1.54-unit stride on the straight. The two travel curves
    // have different midpoint speeds as the available step count changes.
    const cruiseSpeed=distance/(cycles-turn-.16);
    boost=long?long*clamp((1.54-cruiseSpeed)/(distance*1.5/3.2-cruiseSpeed)):0;
    // The nose rests left of the hips. On a rightward pass, start turning
    // the shoulders back early so the hindquarters can catch up at the end.
    coast=Math.min(cycles-turn,turn+(delta>0?.96-.17*long:.24));
    state.duration=duration();
    state.time=0;state.active=true;
    update(0);
    return true;
  }
  // All stance contacts already in use lie before this cut. Preserve those
  // footprints and decelerate through the next step before facing forward.
  function stop(){
    if(!state.active||brake!==null)return false;
    const cut=state.cycle+.69;
    const end=Math.max(0,Math.ceil(cut+.36+Math.abs(route(cut+.37).yaw)/1.48));
    if(end>=routeEnd)return false;
    brake=cut;cycles=end;
    state.duration=duration();
    return true;
  }
  function update(dt){
    if(!state.active)return state;
    state.time+=dt;
    const elapsed=state.time-1.8*restPeriod;
    const moving=Math.max(0,Math.min(elapsed,cycles*period));
    const q=moving/period+(elapsed-moving)/restPeriod;
    const pose=path(q);
    state.x=pose.x;
    state.z=pose.z;
    state.yaw=pose.yaw;
    // Hold the pelvis up while the last hind foot is still behind it.
    // Settle onto the folded legs as that paw comes round to the front.
    state.lift=smooth((q+1.62)/1.47)*smooth((cycles+1.63-q)/1.01);
    state.cycle=q;
    state.steer=path(q+.32).yaw-pose.yaw;
    state.trail=path(q-.46).yaw-pose.yaw;
    // A stop request replans the contacts immediately, but ease the upper
    // body into its shorter return so the tail doesn't whip to a new pose.
    const release=brake===null?1:smooth((q-brake+.69)/.97);
    state.remaining=cycles-q+(1-release)*Math.min(3,routeEnd-cycles);
    state.drive=smooth((q+1.28)/1.34)*smooth((state.remaining+.83)/1.13);
    // Commit the gaze before the first foot leaves the seat. As she
    // rounds the bend, orient the nose before the hips have finished.
    const first=(delta>0?.65:-.83)*smooth((q+1.79)/.91);
    const ahead=path(q+.45).yaw-.68;
    const yaw=first+(ahead-first)*smooth((q+.13)/1.67);
    state.arrival=smooth((1.59-state.remaining)/1.48);
    state.glance=yaw*(1-state.arrival)-pose.yaw+.68*state.lift;
    for(const [name,phase] of Object.entries(phases)){
      const leg=feet[name],beat=q+.5-phase,i=Math.floor(beat);
      // The paws lift a little faster than they settle. Leave a long
      // outside step in the air slightly longer than a small inside step.
      const rear=name.startsWith('hind'),swing=rear?.416:.426;
      const before=footprint(i-.5+phase-(1-swing)/2,rear);
      const after=footprint(i+.5+phase-(1-swing)/2,rear);
      const outside=Math.tanh((name.endsWith('R')?1:-1)*(after.yaw-before.yaw));
      const span=swing+.024*outside;
      const t=clamp((beat-i)/span);
      // Anchor contacts at the world position halfway through each stance.
      // The first and last steps gather and extend the paws at rest.
      leg.from=before;leg.to=after;
      // Fold the wrist first, then reach. Clear the outside forepaw sooner
      // on a turn so the following hind paw has room to land.
      const lag=rear?.10+.13*long:.16-.09*long-.44*Math.max(0,outside);
      const u=t-lag*t*(1-t);
      // The rear toes leave the ground more slowly than the wrist.
      // Carry the foot through mid-swing and keep the turn compact.
      const curve=rear?1.24-.98*long*(1-Math.abs(outside)):1.67+.42*long;
      leg.blend=smooth(u)+curve*u*u*(1-u)*(1-u)*(1-2*u);
      const distance=Math.hypot(after.x-before.x,after.z-before.z,.58*(after.yaw-before.yaw),.26*(after.pivot-before.pivot));
      const effort=i===-1||i===cycles+1?1:clamp(distance/.46);
      // Keep the rear toes just clear until they reach their footprint.
      // Only the descent changes, preserving separation on tight turns.
      const lift=t+(rear?.45-1.5*t**11:.27)*t*(1-t);
      leg.height=t===1?0:effort*Math.sin(Math.PI*lift)**2;
      leg.curl=leg.height*(1-1.27*smooth((t-.22)/.48));
      // Compression follows landing. Push-off straddles the cycle boundary,
      // so the shoulder can advance over a stationary paw before it lifts.
      const stance=clamp((beat-i-span)/(1-span));
      leg.press=16*(stance*(1-stance))**2*(1.7-1.4*stance);
      leg.push=smooth((stance-.58)/.42)+1-smooth(t/.49);
      leg.gather=i< -1||i>cycles+1?0:i===-1?leg.blend:i===cycles+1?1-leg.blend:1;
    }
    if(state.time>=state.duration){
      const end=path(cycles);
      state.x=end.x;state.z=end.z;state.yaw=state.lift=0;
      state.active=false;
    }
    return state;
  }
  function jumpTo(x,z=0){
    if(!Number.isFinite(x)||!Number.isFinite(z))return false;
    state.active=false;
    state.x=destination(x);
    state.z=Math.min(.4,Math.max(0,z));
    state.time=state.yaw=state.lift=0;
    return true;
  }
  return {state,start,stop,update,jumpTo};
}
