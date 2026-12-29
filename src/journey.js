// A cycle is one stride of each leg. The two paws on the same side follow
// each other, with the hind paw leading. Phase offsets leave two or three
// feet planted while the other legs swing.
const phases={hindPawR:0,pawR:.22,hindPawL:.5,pawL:.72};
const swing=.36;
const clamp=x=>Math.max(0,Math.min(1,x));
const smooth=x=>clamp(x)**2*(3-2*clamp(x));
const destination=x=>Math.max(-2.85,Math.min(2.85,x));

// A short acceleration and braking phase with constant speed between them.
function cruise(x,duration){
  const edge=Math.min(.44,duration*.5);
  const t=Math.min(duration,Math.max(0,x));
  const u=Math.min(t,duration-t);
  const p=(u<edge?u*u/(2*edge):u-edge*.5)/(duration-edge);
  return t<duration*.5?p:1-p;
}

export function createJourney(){
  const feet=Object.fromEntries(Object.keys(phases).map(name=>[name,{}]));
  const state={active:false,x:0,yaw:0,lift:0,time:0,feet};
  const period=.6;
  let startX=0,delta=0,angle=0,turn=0,cycles=0,routeEnd=0,brake=null;
  function route(q){
    const lead=turn-.54;
    const progress=cruise(q-lead,routeEnd-2*lead);
    const yaw=angle*(cruise(q,turn)-cruise(q-routeEnd+turn,turn));
    return {x:startX+delta*progress,yaw};
  }
  function path(q){
    if(brake===null||q<=brake)return route(q);
    const f=clamp((q-brake)/.74);
    const p=route(brake+.37*f*(2-f));
    p.yaw*=1-smooth((q-brake)/(cycles-brake));
    return p;
  }
  function footprint(q){
    const p=path(q);
    // The inner legs would step on each other if they kept the straight
    // stride's length and width while the body was pivoting.
    const arc=Math.max(Math.abs(path(q-.32).yaw-p.yaw),Math.abs(path(q+.32).yaw-p.yaw));
    p.pivot=Math.min(1.35,arc/.39);
    return p;
  }
  function start(targetX){
    if(state.active||!Number.isFinite(targetX))return false;
    startX=state.x;
    delta=destination(targetX)-startX;
    if(Math.abs(delta)<.01)return false;
    // In the authored pose the spine points diagonally across the cushion.
    angle=Math.sign(delta)*Math.PI/2+.68;
    turn=Math.abs(angle)/1.24+.44;
    brake=null;
    routeEnd=cycles=Math.ceil(2*(turn-.54)+Math.abs(delta)/.93+.44);
    state.duration=(cycles+3.46)*period;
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
    state.duration=(cycles+3.46)*period;
    return true;
  }
  function update(dt){
    if(!state.active)return state;
    state.time+=dt;
    const q=state.time/period-1.8;
    const pose=path(q);
    state.x=pose.x;
    state.yaw=pose.yaw;
    state.lift=smooth((q+1.62)/1.47)*smooth((cycles+1.63-q)/1.58);
    state.cycle=q;
    state.steer=path(q+.38).yaw-pose.yaw;
    const lead=delta>0?.39+.60*state.lift:-.25;
    const arrival=smooth((q-cycles+(delta>0?1.4:.9))/1.28);
    state.glance=lead*smooth((q+1.79)/.69)*(1-smooth((q+.1)/1.14))*(1-arrival)+.68*state.lift*arrival;
    for(const [name,phase] of Object.entries(phases)){
      const leg=feet[name],beat=q+.5-phase,i=Math.floor(beat);
      const t=clamp((beat-i)/swing);
      const before=footprint(i-.5+phase-(1-swing)/2);
      const after=footprint(i+.5+phase-(1-swing)/2);
      // Anchor contacts at the world position halfway through each stance.
      // The first and last steps gather and extend the paws at rest.
      leg.from=before;leg.to=after;
      leg.blend=smooth(t);
      const distance=Math.hypot(after.x-before.x,.58*(after.yaw-before.yaw),.26*(after.pivot-before.pivot));
      const effort=i===-1||i===cycles+1?1:clamp(distance/.46);
      leg.height=t===1?0:effort*Math.sin(Math.PI*t)**2;
      leg.gather=i< -1||i>cycles+1?0:i===-1?leg.blend:i===cycles+1?1-leg.blend:1;
    }
    if(state.time>=state.duration){
      state.x=path(cycles).x;state.yaw=state.lift=0;
      state.active=false;
    }
    return state;
  }
  function jumpTo(x){
    if(!Number.isFinite(x))return false;
    state.active=false;
    state.x=destination(x);
    state.time=state.yaw=state.lift=0;
    return true;
  }
  return {state,start,stop,update,jumpTo};
}
