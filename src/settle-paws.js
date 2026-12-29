import {MathUtils} from 'three';

const arc=x=>4*x*(1-x);
const leftFirst=s=>s.wash>0||s.liftL>=s.liftR;

// Cancelling a visit stops the actor at its current position. Undo the
// global fade on each planted footprint, then fold the feet one at a time.
// The paw already in the air (including a grooming paw) must land first.
function recover(w,first,rest,foot,high,wash=0,early=false){
  // On the eased 1.37 s fade, the early steps take about .41 s and .36 s.
  const split=early?.22:.5;
  const duration=first?split:early?.38:.5;
  const clock=MathUtils.clamp((1-w-(first?0:split))/duration,0,1);
  // The visit fades with a smoothstep. Ease a resting paw into the lift,
  // but let an airborne paw continue through that initially slow fade.
  const loose=Math.max(high,wash),swing=Math.sqrt(clock);
  const u=MathUtils.smoothstep(MathUtils.lerp(clock,swing,loose),0,1);
  const move=MathUtils.lerp(MathUtils.smoothstep(clock,.085,.915),swing*(2-swing),high);
  const dx=(foot.x-rest.x)/w,dz=(foot.z-rest.z)/w;
  // Leave a short vertical arc on either end of the horizontal travel.
  // Small corrections stay low; a washing paw is already above the seat.
  const pickup=Math.min(.79,Math.hypot(dx,dz)/.070);
  const lift=high*(1-u)+(1-loose)*pickup*arc(u);
  foot.x=rest.x+dx*(1-move);
  foot.z=rest.z+dz*(1-move);
  return {lift,pawWash:wash*(1-u),hold:1-move};
}

export function settlePaw(s,w,left,rest,foot){
  const high=left?s.liftL:s.liftR,wash=left?s.wash:0;
  if(w<=0||w>=1||s.raise!==undefined)return {lift:high*w,pawWash:wash*w};
  const p=recover(w,left===leftFirst(s),rest,foot,high,wash);
  foot.y=rest.y+.027*p.lift;
  return p;
}

// While stretching or standing, bring the tucked hind feet under the pelvis.
// A seated cat watching the window keeps its hind feet folded.
function plant(s,t,left){
  if(s.raise!==undefined)return 0;
  const {smoothstep}=MathUtils;
  const stand=(left?s.backLeft:s.backRight)*(1-smoothstep(t,left?13.42:14.04,left?14.04:14.65));
  const stretch=smoothstep(t,left?1.08:1.70,left?1.66:2.27)
    *(1-smoothstep(t,left?3.78:3.26,left?4.32:3.77));
  return stand+stretch;
}

export function settleHindPaw(s,t,w,left,rest,foot,landing){
  const roll=landing?plant(s,t,left):0;
  const high=arc(left?s.backLeft:s.backRight);
  if(landing){
    foot.x+=(landing.x-rest.x)*roll*w;
    foot.z+=(landing.z-rest.z)*roll*w;
  }
  const up=Math.max(high,arc(roll));
  let lift=up*w,hold=w;
  if(w>0&&w<1&&s.raise===undefined){
    const otherRoll=landing?plant(s,t,!left):0;
    const other=Math.max(arc(left?s.backRight:s.backLeft),arc(otherRoll));
    // With both paws grounded, start with a diagonal pair in support.
    const first=up===other?left!==leftFirst(s):up>other;
    // A second paw still planted under the pelvis has to pass below
    // the belly. Finish both steps before the hips settle and keep the
    // last swing low. Both sides must use the same handoff.
    const early=(first?otherRoll:roll)>0;
    const p=recover(w,first,rest,foot,up,0,early);
    lift=p.lift*(early&&!first?.64:1);
    hold=p.hold;
  }
  foot.y=rest.y+(landing?(left?.018:.014):.024)*lift;
  return {lift,high:high*hold,yaw:(left?.775:.565)*roll*hold};
}
