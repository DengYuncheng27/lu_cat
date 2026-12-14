import {MathUtils} from 'three';

const {clamp,damp}=MathUtils;
// Flexion of the three joints, then lateral travel at the base. Angles
// are in radians relative to the relaxed, slightly spread bind position.
const shapes={
  rest: [
    [.14,.24,.12,-.128],[.166,.318,.178,-.003],[.186,.348,.181,.052],
    [.224,.397,.211,.189],[.089,.157,.111,-.117]
  ],
  stroke: [
    [.06,.119,.053,-.087],[.059,.14,.065,-.007],[.095,.18,.078,.059],
    [.13,.22,.114,.17],[.061,.11,.12,-.078]
  ],
  offer: [
    [.149,.273,.132,-.128],[.185,.369,.186,-.003],[.207,.395,.201,.050],
    [.229,.431,.221,.19],[.081,.155,.112,-.11]
  ],
  point: [
    [.08,.13,.07,-.04],[.753,.974,.546,.004],[.823,1.04,.522,.095],
    [.861,1.066,.508,.175],[.153,.423,.257,-.19]
  ],
  cradle: [
    [.077,.252,.123,-.074],[.117,.316,.156,.005],[.165,.351,.182,.047],
    [.212,.393,.221,.169],[.077,.183,.123,-.13]
  ],
  scratch: [
    [.184,.485,.248,-.126],[.212,.531,.28,.002],[.237,.544,.288,.052],
    [.247,.559,.31,.188],[.138,.183,.141,-.125]
  ]
};
const presets=Object.values(shapes);
export const digits=['index','middle','ring','little','thumb'];
export function gestures(){
  const angles=Object.fromEntries(digits.map(k=>[k,[0,0,0,0]]));
  const result={angles,pitch:0,roll:0,yaw:0,tilt:0,swing:0,twist:0,fold:0,grip:0,glide:0};
  let high=0,clock=0,drag=0,scrub=0,hold=0,point=0,offer=0,cradle=0,glide=0,sideway=0;
  function update(dt,s,nuzzle,side,fresh){
    const {near,part,pressure,speed,heading,gesture,down,quiet,scratchBeat,tap}=s;
    const blend=(x,y,rate)=>fresh?y:damp(x,y,rate,dt);
    const facing=near?clamp(Math.abs(near.horizontal)*.82,0,1):0;
    const ear=part?.startsWith('ear');
    const chin=s.underChin;
    const solo=!chin&&(part==='nose'||/paw/i.test(part))&&(speed<.22||tap>.25);
    const body=!chin&&(part==='body'||part?.startsWith('tail'));
    const stroke=gesture==='stroke',scratch=gesture==='scratch'&&!!s.hit;
    const resting=gesture==='hold'&&down&&!!s.hit;
    const squeeze=quiet?0:pressure;
    clock+=dt;
    scrub=blend(scrub,scratch&&!solo?1:0,scratch?15:8);
    hold=blend(hold,resting?1:0,10);
    point=blend(point,solo?1:0,10);
    cradle=clamp(cradle+clamp((chin?1:0)-cradle,-dt*1.89,dt*1.76),0,1);
    if(fresh)cradle=0;
    const turn=cradle*cradle*(3-2*cradle);
    offer=blend(offer,near&&!solo&&!chin?Math.max(facing,nuzzle):0,7);
    glide=blend(glide,body&&!scratch?(stroke?.99:down?.63:.37):0,8);
    sideway=blend(sideway,ear?.86:facing,9);
    const crown=near&&part==='head'?clamp((near.vertical-.09)*1.27,0,1):0;
    high=blend(high,ear?.76:crown,7);
    drag=blend(drag,quiet?0:side*heading*Math.min(1,speed*2.6)*(scratch?.21:1),7);
    const u=quiet?0:clock,rock=Math.sin(5.8*u),slow=Math.sin(1.67*u);
    const rub=hold*(1-point)*(1-scrub);
    const caress=Math.max(scrub,rub*(.17+.37*cradle+.23*sideway));
    const weights=[1,glide,offer,point,turn,caress*(1-turn*.49)];
    const fold=clamp(.29+point*.61+offer*.11+turn*.28+caress*.129-glide*.221,0,1);
    for(let i=0;i<digits.length;i++){
      const key=digits[i],q=angles[key];
      // Slightly stagger the two working fingers, then the trailing fingers.
      // Rubbing follows measured travel, not a continuously running loop.
      const wave=quiet?0:scrub*Math.sin(scratchBeat-i*1.67)+rub*Math.sin(5.8*u-i*1.21)*.47;
      const active=i<2?1:i===2?.34:.16;
      const flex=wave*active;
      const lag=blend(0,1,19-i*1.55);
      for(let j=0;j<4;j++){
        let target=presets[0][i][j];
        for(let k=1;k<presets.length;k++)target+=(presets[k][i][j]-target)*weights[k];
        if(j===0)target+=.047*flex+.033*squeeze+.056*tap*(i===0?1:.27);
        if(j===1)target+=.145*flex+.086*squeeze*(1-glide)+.114*tap*(i===0?1:.19);
        if(j===2)target+=.078*flex+.029*squeeze+.044*tap;
        if(j===3)target+=.032*drag-(i===4?.044*caress:0);
        q[j]+=(target-q[j])*lag;
      }
    }
    result.pitch=-.253-.324*point-.139*turn-.019*offer+.098*glide-.018*sideway-.016*rock*rub;
    result.roll=.043+.143*point-2.577*turn+.053*offer+.025*glide+.018*caress;
    result.yaw=.44+.51*high+.116*sideway+.462*turn+.041*offer-.124*drag-.109*glide;
    result.tilt=-.041-.049*squeeze+.053*glide+.046*tap+.038*slow*nuzzle+.059*point+.092*turn;
    result.swing=.031+.04*sideway-.081*drag+.031*rock*rub+.023*nuzzle+.043*turn;
    result.twist=.013-.043*turn+.009*offer+.031*rock*rub;
    result.fold=fold;
    result.grip=clamp(Math.max(pressure,tap*.73,nuzzle*.56),0,1);
    result.glide=glide;
    result.point=point;
    result.turn=turn;
    return result;
  }
  return {update};
}
