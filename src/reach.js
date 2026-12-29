import {MathUtils,Vector3} from 'three';
import {prepareHand} from './hand-model.js';
import {gestures,digits} from './hand-gesture.js';
import {contactSurface} from './hand-surface.js';

const {clamp,damp}=MathUtils;
const smooth=x=>x*x*(3-2*x);

// The wrist is solved around the distal pad, not around the sleeve. Work
// in camera space so the index stays on the pointer as its joints curl.
export function createReach(gltf,rig,camera,scale,mobile=false,dusk){
  const hand=prepareHand(gltf,dusk),{root,bones,pads,fingers}=hand;
  const surface=contactSurface(rig,camera,mobile?160:224),motion=gestures();
  camera.add(root);
  root.visible=false;
  const probes=[];
  function marker(bone,anchor,radius){
    const probe={bone,anchor,radius,p:new Vector3(),gap:0};
    probes.push(probe);
    return probe;
  }
  const tips=digits.map(k=>marker(pads[k].bone,pads[k].anchor,pads[k].radius));
  const middle=digits.map(k=>marker(bones[fingers[k][1]],new Vector3(),pads[k].radius*1.21));
  const palm=marker(bones.wrist,new Vector3(0,.058,-.002),.0175);
  marker(bones.wrist,new Vector3(-.021,.05,-.002),.0155);
  marker(bones.wrist,new Vector3(.021,.05,-.002),.015);
  marker(bones.wrist,new Vector3(0,.023,-.002),.016);
  for(const [y,r] of [[0,.019],[-.035,.024],[-.067,.034],[-.115,.041],[-.189,.049],[-.26,.054]]){
    marker(root,new Vector3(0,y,0),r);
  }
  const offset=new Vector3(),hitPoint=new Vector3();
  const actual=Object.fromEntries(digits.map(k=>[k,[0,0,0,0]]));
  const adjust=new Float32Array(5),free=new Float32Array(5);
  const lastView=camera.matrixWorldInverse.clone();
  let surfaceAge=0,lastAspect=0;
  let target=null,active=false,side=1,fade=0,reach=0,size=1;
  let brace=0,roll=0,elbow=0,clearance=0,air=0;
  function hide(){
    active=root.visible=false;fade=0;target=null;
    rig.placeHand?.(null);
  }
  function set(sample){
    if(!sample){hide();return}
    active=sample.visible;
    if(active)target=sample;
  }
  function update(dt){
    if(!target)return;
    const fresh=fade===0,s=target;
    if(fresh){
      // Commit to the entering side for this entire stroke.
      if(s.part?.startsWith('ear')){
        rig.bones.head.getWorldPosition(hitPoint).project(camera);
        side=2*s.x-1<hitPoint.x?-1:1;
      }else side=(s.near?.horizontal<-.29||(!s.near&&s.x<.21))?-1:1;
      adjust.fill(0);free.fill(0);air=brace=elbow=roll=clearance=0;
    }
    const invited=s.invitation&&!s.quiet;
    fade=clamp(fade+dt*(active?(invited?2:10):(invited?-3.8:-7.5)),0,1);
    if(!fade){hide();return}
    root.visible=true;
    const visible=smooth(fade);
    hand.visibility.value=visible;
    const pose=motion.update(dt,s,rig.nuzzle.amount,side,fresh);
    hand.contact.value=pose.grip;
    // The depth field follows the cat, not the fingers. Reuse it briefly
    // between poses, but always solve the moving hand and test the point hit.
    surfaceAge+=dt;
    if(!mobile||fresh||surfaceAge>=.055||lastAspect!==camera.aspect||!lastView.equals(camera.matrixWorldInverse)){
      surface.update();
      surfaceAge=0;lastAspect=camera.aspect;lastView.copy(camera.matrixWorldInverse);
    }
    const projection=camera.projectionMatrix.elements;
    let x=(2*s.x-1)/projection[0],y=(1-2*s.y)/projection[5];
    if(invited){
      x+=side*.043*(1-visible);
      y-=.096*(1-visible);
    }
    // Yield to the approaching cheek to keep the closed eyelid clear.
    if(s.near && !s.down && !s.quiet){
      const give=rig.nuzzle.amount*clamp(1-s.speed*3.5,0,1);
      const out=clamp((1.78-Math.abs(s.near.horizontal))*1.24,0,1);
      const amount=give*scale/s.near.depth;
      x+=Math.sign(s.near.horizontal)*.015*amount*out;
      y-=(.003+.018*out)*amount;
    }
    const front=surface.at(x,y);
    let depth=s.hit? -hitPoint.fromArray(s.hit.point).applyMatrix4(camera.matrixWorldInverse).z:s.near?.depth??reach;
    if(Number.isFinite(front)&&(!surfaceAge||!s.hit))depth=s.hit?front:Math.min(depth,front);
    if(s.near && s.part==='body')depth=Math.min(depth,s.near.depth);
    // At an overlap, pull clear before easing back down to the next patch.
    reach=fresh?depth:Math.min(depth+.005*scale,damp(reach,depth,20,dt));
    const fit=Math.min(.805*scale,2*reach/projection[5]*.493/.168);
    size=fresh?fit:damp(size,fit,7,dt);
    air=damp(air,s.inAir?1:0,17,dt);
    const lift=scale*((s.hit?1:2)*.0020-.0027*pose.grip+.013*air+.018*(1-visible));
    const goal=reach-size*pads.index.radius-lift;
    function solve(){
      root.position.set(0,0,0);
      root.scale.set(side*size,size,size);
      root.rotation.set(pose.pitch-brace-elbow,side*(pose.roll+roll),side*pose.yaw,'ZXY');
      for(let i=0;i<digits.length;i++){
        const k=digits[i],base=pose.angles[k],angle=actual[k];
        angle[0]=base[0]+free[i];angle[1]=base[1];angle[2]=base[2];angle[3]=base[3];
      }
      hand.pose(actual,pose.tilt+elbow,pose.twist,pose.swing,pose.fold);
      for(const {p,anchor,bone} of probes){
        p.copy(anchor).applyMatrix4(bone.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
      }
      offset.set(x*goal,y*goal,-goal).sub(tips[0].p);
      for(const mark of probes){
        mark.p.add(offset);
        mark.gap=surface.gap(mark.p,mark.radius*size)/size;
      }
    }
    solve();
    // Correct the four free digits independently, allowing a little give
    // into the coat. A wide pass lets the trailing fingers settle too.
    for(let i=1;i<digits.length;i++){
      const k=digits[i],gap=tips[i].gap;
      const lever=i===3?.039:i===4?.046:.058;
      const follow=pose.glide*(i===4?.24:.78);
      const move=clamp((gap-.00065)/lever,-.27,.17);
      const desired=gap<0?adjust[i]+move:Math.min(follow*.19,adjust[i]+move);
      const freedom=1-Math.max(pose.turn*.74,pose.point);
      const limit=Math.max(-.26,-pose.angles[k][0]-.075);
      adjust[i]=damp(adjust[i],clamp(desired,limit,.17)*freedom,gap<0?27:13,dt);
    }
    // Shared tendons keep the trailing fingers in a soft arc. A single
    // collision near a whisker mustn't leave a lone finger cocked back.
    const link=(i,weight,limit)=>{
      const travel=weight*adjust[i]+(1-weight)*free[i-1];
      free[i]=free[i-1]+clamp(travel-free[i-1],-limit,limit);
    };
    link(1,.86,.083);
    link(2,.68,.071);
    link(3,.49,.055);
    free[4]=clamp(adjust[4],-.14,.09);
    // The elbow can lift away from a hind leg without also lifting the
    // fingertip off the back. Restore the wrist angle when the path clears.
    let support=-.17,sleeve=-.14;
    for(let i=5;i<probes.length;i++){
      const {gap,p}=probes[i];
      const arm=Math.max(.054,p.distanceTo(tips[0].p)/size);
      if(i<15) support=Math.max(support,-gap/arm);
      else sleeve=Math.max(sleeve,-gap/Math.max(.058,arm-.13));
    }
    const autoFit=1-Math.max(pose.turn,.9*pose.point);
    const open=clamp(1.075+pose.pitch,0,.905);
    const armLimit=Math.min(.34*autoFit,1.23+pose.pitch-brace);
    const sleeveTarget=clamp(elbow+sleeve,0,Math.max(0,armLimit));
    if(elbow>=armLimit-.04) support=Math.max(support,sleeve*.51);
    const pitchTarget=clamp(brace+support,0,open);
    elbow=damp(elbow,sleeveTarget,sleeve>0?20:11,dt);
    brace=damp(brace,pitchTarget,support>0?25:12,dt);
    const outer=Math.min(0,middle[2].gap,middle[3].gap,tips[3].gap,tips[2].gap);
    const inner=Math.min(0,middle[4].gap,tips[4].gap);
    roll=damp(roll,clamp(.79*roll+(outer-inner)/.105,-.124,.145)*autoFit,15,dt);
    solve();
    let gap=0;
    for(const mark of probes)gap=Math.min(gap,mark.gap);
    const guard=Math.max(0,-gap-.0014)*size;
    clearance=Math.max(guard,damp(clearance,guard,19,dt));
    // Preserve the pad's pixel projection when moving the wrist toward us.
    hitPoint.set(-x*clearance,-y*clearance,clearance);
    root.position.copy(offset).add(hitPoint);
    for(const {p} of probes)p.add(hitPoint);
    root.updateMatrixWorld(true);
    hand.shade(tips,clearance/size);
    rig.placeHand?.(probes,camera,size/scale,visible,pose.grip);
    return surfaceAge===0;
  }
  return {set,update,root,tips,palm};
}
