import {MathUtils,Matrix4,Quaternion,Vector3} from 'three';

// Ease into anatomical limits without a sudden change of velocity.
function positive(value,edge=.006){
  return value>edge?value:Math.max(0,value+edge)**2/(4*edge);
}

// All targets and segment lengths are in model metres. The toes are the
// authored paw centre, which remains under the control of the foot planner.
export function createHindLimb({rest,forward,up,side}){
  const {clamp,lerp,smoothstep}=MathUtils;
  const first=rest['hindUpper'+side],knee=rest['hindLower'+side];
  const ankle=rest['hindPastern'+side],last=rest['hindPaw'+side];
  const thigh=knee.clone().sub(first),shin=ankle.clone().sub(knee),paw=last.clone().sub(ankle);
  const a0=thigh.length(),b0=shin.length(),c0=paw.length();
  const across=new Vector3().crossVectors(up,forward);
  const axis=last.clone().sub(first).normalize();
  const parallel=thigh.clone().add(paw).normalize();
  const folded=parallel.clone().projectOnPlane(axis);
  if(folded.lengthSq()<1e-8)folded.copy(forward).projectOnPlane(axis);
  folded.normalize();
  const normal=new Vector3().crossVectors(axis,folded).normalize();
  const tangent=new Vector3().crossVectors(normal,parallel).normalize();
  const restPitch=thigh.dot(tangent),restTwist=thigh.dot(normal);
  const pole=new Vector3(),hip=new Vector3(),stifle=new Vector3(),hock=new Vector3();
  const basis=new Matrix4(),x=new Vector3(),y=new Vector3(),z=new Vector3();
  // Keep a reference for axial rotation. Rotating a link onto its target
  // direction alone leaves the inside and outside of the knee ambiguous.
  function orientation(from,to,out=new Quaternion()){
    y.subVectors(to,from).normalize();
    z.crossVectors(normal,y).normalize();
    x.crossVectors(y,z);
    return out.setFromRotationMatrix(basis.makeBasis(x,y,z));
  }
  const thighBind=orientation(first,knee).invert();
  const shinBind=orientation(knee,ankle).invert();
  const pawBind=orientation(ankle,last).invert();
  const thighRotation=new Quaternion(),shinRotation=new Quaternion(),pasternRotation=new Quaternion();
  const result={hip,stifle,hock,toes:last.clone(),thighRotation,shinRotation,pasternRotation};
  return ({hip:socket,toes,weight,turn=0,lift=0,phase=0,stride=0})=>{
    const w=clamp(weight,0,1),fold=1-w;
    hip.copy(socket);
    result.toes.copy(toes);
    // As she starts to uncurl, let the socket rise before the paw folds
    // into the thigh. On a turn, the hip can follow an extended leg.
    hip.y+=positive(.070+.035*w+.012*lift*fold-(socket.y-toes.y));
    const reach=axis.subVectors(toes,hip).dot(forward);
    hip.addScaledVector(forward,w*positive(reach-.084,.014)*smoothstep(hip.y,.166,.206));
    axis.subVectors(toes,hip);
    const d=axis.length();
    axis.divideScalar(d);
    // Follow a wide outside footprint with the knee, without moving
    // a planted paw or changing the plane of the resting fold.
    const k=side==='L'?1:-1;
    const open=smoothstep(k*axis.dot(across)*d,.014,.078);
    pole.copy(forward).applyAxisAngle(up,turn*.30).addScaledVector(across,k*(.08+.19*open*stride));
    pole.lerp(folded,fold).projectOnPlane(axis).normalize();
    normal.crossVectors(axis,pole);

    // The standing segment ratios follow the feline thigh, shank and
    // distal foot measurements (J Neurophysiol, doi:10.1152/jn.00663.2013).
    const a=lerp(a0,.090,w),b=lerp(b0,.096,w),c=lerp(c0,.062,w);
    // The first and third links point roughly the same way when standing.
    // Resolve their sum as one side of a triangle. Equal, opposite offsets
    // split that vector back into a thigh and a metatarsus of exact length.
    // Share extension between the knee and the hock. Limit the heel
    // rolling forward at toe-off so the shank still meets a bent foot.
    const roll=.004-.007*Math.tanh(reach/.074)+.0038*lift;
    const rise=.002+.006*lift*(1-2*phase);
    const pitch=lerp(restPitch+.009*lift,lerp(rise,roll,stride),w);
    const twist=restTwist*fold;
    const offset2=pitch*pitch+twist*twist;
    const femur=Math.sqrt(Math.max(0,a*a-offset2)),metatarsus=Math.sqrt(Math.max(0,c*c-offset2));
    const together=femur+metatarsus;
    // Release a little hip travel on the outside of a tight turn before
    // the knee straightens. Never drag the planted paw towards the hips.
    const slack=d-(together+b-.011);
    const release=positive(slack,.007)-positive(together-b+.004-d,.004);
    hip.addScaledVector(axis,release);
    const distance=d-release;
    const along=clamp((together*together+distance*distance-b*b)/(2*distance*together),-1,1);
    const height=Math.sqrt(Math.max(0,1-along*along));
    parallel.copy(axis).multiplyScalar(along).addScaledVector(pole,height);
    tangent.crossVectors(normal,parallel);
    stifle.copy(hip).addScaledVector(parallel,femur).addScaledVector(tangent,pitch).addScaledVector(normal,twist);
    hock.copy(toes).addScaledVector(parallel,-metatarsus).addScaledVector(tangent,pitch).addScaledVector(normal,twist);
    // A low crouch can lift the toes above the folded hock. Raise the
    // hock on its circle around the toes, then refit the knee to it.
    const move=positive(.006+.008*lift-(hock.y-toes.y),.004);
    if(move){
      const dy=hock.y-toes.y+move;
      hock.sub(toes).setY(0).setLength(Math.sqrt(c*c-dy*dy)).setY(dy).add(toes);
      axis.subVectors(hock,hip);
      const span=axis.length(),offset=(a*a+span*span-b*b)/(2*span);
      axis.divideScalar(span);
      pole.subVectors(stifle,hip).projectOnPlane(axis).normalize();
      stifle.copy(hip).addScaledVector(axis,offset).addScaledVector(pole,Math.sqrt(Math.max(0,a*a-offset*offset)));
    }
    orientation(hip,stifle,thighRotation).multiply(thighBind);
    orientation(stifle,hock,shinRotation).multiply(shinBind);
    orientation(hock,toes,pasternRotation).multiply(pawBind);
    return result;
  };
}
