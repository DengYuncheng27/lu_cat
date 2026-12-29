import {Euler,MathUtils,Quaternion,Vector3} from 'three';

const {clamp,damp,lerp,smoothstep}=MathUtils;
const up=new Vector3(0,1,0);
const pulse=(t,rise,fall,end)=>smoothstep(t,0,rise)*(1-smoothstep(t,fall,end));

// Apply after the mixer restores local positions and rotations, before paw
// contact correction. Scales are absolute because the clips don't key them.
export function createRestMotion(bones,random=Math.random){
  const {spine,chest,neck,head,earL,earR}=bones,full=!!bones.foreUpperL;
  const waistY=(bones.root?.position.y||0)+spine.position.y,ribsY=waistY+chest.position.y;
  const shoulders=full?[bones.foreUpperL,bones.foreUpperR]:[bones.foreLowerL,bones.foreLowerR];
  const tail=Object.values(bones).filter(b=>/^tail\d+$/.test(b.name))
    .sort((a,b)=>Number(a.name.slice(4))-Number(b.name.slice(4)));
  const hips=full?[]:[bones.hindLowerL,bones.hindLowerR,tail[0]];
  const scaled=[spine,chest,neck,...shoulders,...hips];
  // The two models curl their tails in different directions. Bend the
  // distal joints toward the ceiling rather than rolling into the cushion.
  const tuft=tail.slice(-5,-1).map((bone,i)=>{
    const axis=new Vector3();
    for(const next of tail.slice(i-4))axis.add(next.position);
    return {bone,axis:axis.cross(up).normalize()};
  });
  const chin=full?new Vector3(0,-.037,.083):new Vector3(0,-.051,.086);
  const point=new Vector3(),turn=new Quaternion(),angles=new Euler();
  const pick=(a,b)=>lerp(a,b,random());
  const wave=t=>pulse(t,rise,rise+.025,.92);
  let phase=0,period=1,rise=.36,depth=.94,weight=0,attention=0;
  let wait=pick(1.9,3.5),age=0,duration=0,ear=null,sign=1,strength=0;

  // Let the underside stay on the upholstery. Inverse scales on the
  // shoulders, neck and hips keep expansion out of the limbs and face.
  function breathe(nap,amount){
    const ribs=wave(phase)*amount,belly=wave(phase-.064)*amount;
    const sy=1+.020*belly,sx=1+.010*belly,cy=1+.018*ribs,cx=1+.008*ribs;
    spine.scale.set(sx,sy,sx);
    spine.position.y+=(sy-1)*waistY;
    chest.scale.set(cx/sx,cy/sy,cx/sx);
    chest.position.x/=sx;chest.position.z/=sx;
    chest.position.y+=(cy-sy)*ribsY/sy;
    for(const joint of shoulders)joint.scale.set(1/cx,1/cy,1/cx);
    for(const joint of hips){
      joint.scale.set(1/sx,1/sy,1/sx);
      joint.position.x/=sx;joint.position.z/=sx;
      joint.position.y=(joint.position.y-(sy-1)*waistY)/sy;
    }
    neck.scale.set(1/cx,1/cy,1/cx);
    neck.position.x/=cx;neck.position.z/=cx;
    const follow=wave(phase-.039)*amount*(1-.6*attention);
    neck.position.y=(neck.position.y-(cy-1)*ribsY+.0008*follow)/cy;
    head.rotateX(-.006*follow);
    if(nap>.7){
      // The idle clip rotates the ribs beneath the sleeping head. Hold the
      // underside of the muzzle at the top of the resting forepaw.
      point.copy(chin);
      for(let b=head;b?.isBone;b=b.parent)point.multiply(b.scale).applyQuaternion(b.quaternion).add(b.position);
      const contact=(full?.0441:.0563)+.00048*follow;
      neck.position.y+=clamp(contact-point.y,-.0065,.0065)*smoothstep(nap,.7,1)*weight/cy;
    }
  }
  function stir(dt,nap,free){
    if(wait>0){
      wait-=dt;
      if(wait>0)return;
      if(free<.55){wait=.5;return}
      sign=random()<.5?-1:1;
      ear=random()<.58?(sign>0?earL:earR):null;
      // Leave room for the original clip's ear swivels and tail sweeps.
      if(ear?Math.abs(ear.quaternion.y)>.078:Math.abs(tuft.at(-1).bone.quaternion.y)>.023){
        wait=pick(1.1,2.4);return;
      }
      age=0;duration=ear?pick(.42,.69):pick(1.32,2.11);
      strength=pick(.69,1.08)*(1-.27*nap);
    }
    age+=dt;
    const t=age/duration,gain=strength*free;
    if(ear){
      const room=1-smoothstep(Math.abs(ear.quaternion.y),.058,.135);
      const flick=room*gain*(pulse(t,.25,.29,.72)-.21*pulse(t-.49,.2,.22,.51));
      ear.quaternion.multiply(turn.setFromEuler(angles.set(.069*flick,sign*.12*flick,-sign*.105*flick)));
    }else{
      for(let i=0;i<tuft.length;i++){
        const {bone,axis}=tuft[i],u=t-i*.043;
        const lift=pulse(u,.29,.38,.86),curl=pulse(u,.4,.46,.86);
        bone.rotateOnAxis(axis,.036*gain*lift);
        bone.rotateY(sign*.049*gain*curl);
      }
    }
    if(t>=1)wait=pick(4.5,8.4)*(1+.46*nap);
  }
  return (dt,{nap,quiet,still,attention:interest,recent})=>{
    const previous=weight;
    weight=quiet?0:clamp(weight+dt*(still?1.7:-4.8),0,1);
    if(!weight){
      if(previous){
        for(const joint of scaled)joint.scale.setScalar(1);
        // Don't resume a half-finished twitch after a walk or a long visit.
        wait=pick(1.9,3.5);
      }
      return;
    }
    attention=damp(attention,Math.max(interest,1-smoothstep(recent,.24,1.3)),7,dt);
    phase+=dt/(period*lerp(2.65,3.62,nap));
    if(phase>=1){
      phase%=1;period=pick(.91,1.11);rise=pick(.32,.41);depth=pick(.81,1.09);
    }
    const blend=smoothstep(weight,0,1);
    breathe(nap,blend*depth*(.82+.18*nap));
    stir(dt,nap,blend*(1-attention));
  };
}
