import {shadeCoat} from './coat-normals.js';
import {windowBeam} from './sunlight.js';
import {
  Vector2,Vector3,Vector4,Matrix4,InstancedBufferAttribute,InstancedBufferGeometry,Float32BufferAttribute,
  FrontSide,MathUtils,DoubleSide,ShaderChunk,CustomBlending,OneFactor,ZeroFactor,SrcAlphaFactor,OneMinusSrcAlphaFactor
} from 'three';

// One groom guide in the GLB contains a root, mid point and tapered end.
// Group close, slightly divergent fibres in one instanced draw. Skin weights
// and the shaft direction stay attached to the same patch through a pose.
function fibres(base,mobile){
  const source=base.attributes;
  const g=new InstancedBufferGeometry(),guides=source.position.count/4;
  const strand=[],indices=[],a=new Vector3(),b=new Vector3();
  const roots=new Float32Array(guides*3),mids=new Float32Array(guides*3),tips=new Float32Array(guides*3);
  // A phone resolves the outline of a tuft better than its individual
  // bends. Keep every animated root, with two long blades and one downy tip.
  for(let i=0;i<(mobile?0:7);i++){
    strand.push(i,0,-1,i,0,1,i,.48,-1,i,.48,1,i,1,0);
    const n=i*5;
    indices.push(n,n+2,n+1,n+2,n+3,n+1,n+2,n+4,n+3);
  }
  // Down sits closer to the skin. A single tapered triangle per shaft
  // keeps the undercoat dense without a second copy of the skinned model.
  for(const i of mobile?[0,1,7]:[7,8,9,10]){
    const n=strand.length/3;
    strand.push(i,0,-1,i,0,1,i,1,0);
    indices.push(n,n+2,n+1);
  }
  const center=(idx,dst,offset)=>{
    a.fromBufferAttribute(source.position,idx);
    b.fromBufferAttribute(source.position,idx+1);
    a.lerp(b,.5).toArray(dst,offset);
  };
  for(let i=0;i<guides;i++){
    a.fromBufferAttribute(source.position,i*4).toArray(roots,i*3);
    center(i*4+1,mids,i*3);
    a.fromBufferAttribute(source.position,i*4+3).toArray(tips,i*3);
  }
  g.setIndex(indices);
  g.setAttribute('strand',new Float32BufferAttribute(strand,3));
  g.setAttribute('position',new InstancedBufferAttribute(roots,3));
  g.setAttribute('midpoint',new InstancedBufferAttribute(mids,3));
  g.setAttribute('endpoint',new InstancedBufferAttribute(tips,3));
  // A guide has four vertices. Its first two store the signed rest and
  // raised offsets in quarter millimetres, centred on byte value 128.
  const shapes=source._coat_shape;
  if(shapes){
    for(const [channel,key] of ['restOffset','liftOffset'].entries()){
      const offsets=new Float32Array(guides*3);
      for(let i=0;i<guides;i++){
        for(let j=0;j<3;j++)offsets[3*i+j]=(shapes.getComponent(i*4+channel,j)-128)*.00025;
      }
      g.setAttribute(key,new InstancedBufferAttribute(offsets,3));
    }
  }
  for(const key of ['normal','color','skinIndex','skinWeight']){
    const attr=source[key],size=attr.itemSize;
    const arr=new attr.array.constructor(size*guides);
    for(let i=0;i<guides;i++){
      const start=(i*4+(key==='color'?3:0))*size;
      for(let j=0;j<size;j++)arr[i*size+j]=attr.array[start+j];
    }
    g.setAttribute(key,new InstancedBufferAttribute(arr,size,attr.normalized));
  }
  g.instanceCount=guides;
  g.boundingBox=base.boundingBox?.clone()??null;
  g.boundingSphere=base.boundingSphere?.clone()??null;
  return g;
}

const contactShader=`
varying vec3 roomPt;
varying vec2 coatLight;
uniform vec4 coatContact,oldTouch,trailingTouch;
uniform vec3 coatDirection,oldSweep,trailingSweep;
uniform vec3 chinLow,mittenLeft,mittenRight;
uniform vec2 handWeight;
uniform vec4 handPads[13];
uniform vec3 fallDirection;
float padShade=0.;
float padDistance(vec3 p,vec4 s){
  vec3 v=p-s.xyz;
  return dot(v,v)*s.w;
}
// A soft cast under the wrist opens up with distance from the fur.
float softCast(vec3 p,vec4 s){
  vec3 v=p-s.xyz;
  float h=max(dot(v,fallDirection),0.);
  float rr=max(0.,dot(v,v)-h*h);
  float spread=1.45*s.w+.48*h;
  float a=max(0.,1.-rr/(spread*spread));
  return a*a/(1.+205.*h*h);
}
// Evaluate both compression and the larger soft occlusion footprint
// from the same posed pads. Only nearby fibres need the individual tests.
float handPressure(vec3 point){
  if(handWeight.x<=0.)return 0.;
  float palm=padDistance(point,handPads[10]);
  if(palm>96.)return 0.;
  float d=100.,knuckle=100.;
  for(int i=0;i<5;i++){
    d=min(d,padDistance(point,handPads[i]));
    knuckle=min(knuckle,padDistance(point,handPads[i+5]));
  }
  float close=min(d,knuckle);
  float shade=.43*(1.-smoothstep(.85,8.5,close))+.107*(1.-smoothstep(4.,27.,close));
  float wrist=max(softCast(point,handPads[11]),softCast(point,handPads[12]));
  shade+=.26*(1.-smoothstep(.9,8.6,palm))+.33*wrist;
  padShade=min(.57,shade)*handWeight.x;
  return (1.-smoothstep(.76,5.4,d))*handWeight.y;
}
float pressure(vec3 p,vec4 tip){
  vec3 r=p-tip.xyz;
  return tip.w*(1.-smoothstep(.000004,.000652,dot(r,r)));
}
vec3 brush(vec3 point,vec3 n,float freeEnd){
  float finger=handPressure(point);
  float pad=max(finger,(1.-.44*handWeight.x)*pressure(point,coatContact));
  float linger=pressure(point,oldTouch)*(1.-pad);
  float release=pressure(point,trailingTouch)*(1.-pad)*(1.-linger);
  vec3 comb=coatDirection*pad+oldSweep*linger+trailingSweep*release;
  vec3 sweep=comb-dot(comb,n)*n;
  // Only the flexible tips keep their direction as the fingers move on.
  float flex=freeEnd*(.52+.48*freeEnd);
  return point+.0051*sweep*flex-n*(.00172*pad+flex*(.00235*pad+.0013*(linger+release)));
}
float softShade(vec3 p,vec3 scale){
  vec3 d=p/scale;
  return max(0.,1.-dot(d,d));
}
void coatLighting(vec3 point){
  vec3 d=point-chinLow;
  // Near field occlusion travels with the jaw and both forefeet. It also
  // darkens the tips of the ruff under the jaw when she is sitting up.
  float shade=.40*softShade(d+vec3(0.,.004,0.),vec3(.047,.026,.039));
  shade+=.20*softShade(d+vec3(0.,.026,.023),vec3(.072,.046,.066));
  vec3 above=point-vec3(0.,.024,0.);
  float pad=max(softShade(above-mittenLeft,vec3(.042,.024,.035)),
                softShade(above-mittenRight,vec3(.042,.024,.035)));
  float nearPaw=pad*(1.-smoothstep(.007,.042,abs(d.y)));
  float hand=padShade+.069*pressure(point,coatContact);
  coatLight=vec2(min(.64,shade+.14*nearPaw+hand),pressure(point,oldTouch)+.63*pressure(point,trailingTouch));
}`;
const clusterShader=`
varying vec3 fibreAxis;
attribute vec3 strand;
attribute vec3 midpoint;
attribute vec3 endpoint;
vec3 seeds(vec2 p) {
  vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
  p3+=dot(p3,p3.yxz+33.33);
  return fract((p3.xxy+p3.yzz)*p3.zyx);
}`;
const liftHair=`
float t=strand.y;
float down=step(6.5,strand.x);
vec3 strandRand=seeds(vec2(float(gl_InstanceID),strand.x+.345));
vec3 shaft=endpoint-position;
vec3 up=normalize(normal);
vec3 across=normalize(cross(up,shaft));
vec3 tangent=cross(across,up);
float shaftLength=length(shaft);
// Long guard hairs can lift away from the body. Keep the fine coat
// around the eyes and nose close to its original guide.
float loft=smoothstep(.003,.011,shaftLength);
float radius=clamp(.35*shaftLength,.00075,.0042)*(1.+.41*down);
vec3 anchor=position+(strandRand.x-.5)*radius*across+(strandRand.y-.5)*radius*tangent;
vec3 arc=4.*t*(1.-t)*(midpoint-position-.5*shaft+up*loft*shaftLength*.039);
vec3 guide=shaft*(.79+.29*strandRand.z);
guide+=across*(strandRand.y-.5)*shaftLength*(.31+.11*down);
guide+=up*shaftLength*(.089*loft-.036*strandRand.x);
guide=mix(guide,guide*.55+up*(.09+.113*loft+.10*strandRand.x)*shaftLength,down);
float width=clamp(.000068+shaftLength*.006,.00008,.00015)*(1.+.68*down);
// Keep a thin cross-section on the outline while preserving the bend of
// each strand. The ribbons are skinned in the same draw as their roots.
vec3 shaftAxis=mat3(skinMatrix)*guide;
fibreAxis=mat3(modelViewMatrix)*shaftAxis;
vec3 transformed=anchor+arc+t*guide;
vColor.rgb*=mix(.85,1.10,strandRand.x)*(.72+.40*t)*(1.-.05*down);
vColor.a=(.69+.18*strandRand.y)*(.98-.55*t*t);
`;

// Neighbouring vertices on the same tube ring differ by radius * (n1 - n2).
// Recover that radius and the shaft direction once, including the finer brows.
function silkFrame(g){
  const {position,normal}=g.attributes;
  const frame=new Float32BufferAttribute(position.count*4,4);
  const n=new Vector3(),a=new Vector3(),b=new Vector3();
  for(let i=0;i<position.count;i++){
    const p=i>0?i-1:i,q=i+1<position.count?i+1:i;
    n.fromBufferAttribute(position,i);
    const l=a.fromBufferAttribute(position,p).distanceTo(n);
    const r=b.fromBufferAttribute(position,q).distanceTo(n);
    const prev=!r||(l>0&&l<r);
    n.fromBufferAttribute(normal,i);
    a.fromBufferAttribute(normal,prev?p:q);
    const radius=(prev?l:r)/Math.max(1e-6,n.distanceTo(a));
    b.crossVectors(n,a).normalize().multiplyScalar(prev?-1:1);
    frame.setXYZW(i,b.x,b.y,b.z,radius);
  }
  g.setAttribute('silkFrame',frame);
}

// Balance the photographed coat with the actual room light. Back-facing parts
// of a curved fibre use the surface normal, including on a silhouette.
export function fitFurTouch(model,mobile,light,surfaceMap){
  const fur=model.getObjectByName('Mikan_Groom');
  if(!fur)return null;
  const base=fur.geometry;
  const ruff=model.getObjectByName('Ruff');
  const coatPose={value:new Vector2()};
  fur.geometry=fibres(base,mobile);
  base.dispose();
  const contact={value:new Vector4()},direction={value:new Vector3()};
  const oldTouch={value:new Vector4()},trailingTouch={value:new Vector4()};
  const oldSweep={value:new Vector3()},trailingSweep={value:new Vector3()};
  function anchor(name,x,y,z){
    const bone=model.getObjectByName(name);
    const local=bone.worldToLocal(fur.localToWorld(new Vector3(x,y,z)));
    const uniform={value:new Vector3()};
    function follow(){fur.worldToLocal(bone.localToWorld(uniform.value.copy(local)))}
    return {uniform,follow};
  }
  const chin=anchor('jaw',0,.104,.055);
  const left=anchor('pawL',.003,.015,.075),right=anchor('pawR',-.078,.014,.015);
  const handWeight={value:new Vector2()};
  const handPads={value:Array.from({length:13},()=>new Vector4())};
  const fallDirection={value:new Vector3()};
  const toCoat=new Matrix4(),padLocal=new Vector3();
  function placeHand(probes,camera,ratio,alpha,grip){
    if(!probes){handWeight.value.set(0,0);return}
    handWeight.value.set(alpha,alpha*Math.min(1,.11+1.20*grip));
    toCoat.copy(fur.matrixWorld).invert().multiply(camera.matrixWorld);
    fallDirection.value.set(.23,-.36,-1).transformDirection(toCoat);
    function place(probe,index,width){
      padLocal.copy(probe.p).applyMatrix4(toCoat);
      const r=probe.radius*ratio*width;
      handPads.value[index].set(padLocal.x,padLocal.y,padLocal.z,index<11?1/(r*r):r);
    }
    for(let i=0;i<5;i++){
      place(probes[i],i,1.10);
      place(probes[i+5],i+5,1.28);
    }
    place(probes[10],10,1.69);
    place(probes[14],11,2.37);
    place(probes[16],12,1.50);
  }
  const silkViewport={value:new Vector2()};
  const updates=new Set();
  model.traverse(obj=>{
    if(!obj.isMesh||!obj.isSkinnedMesh||obj.userData.proxy)return;
    const m=obj.material,isFur=obj===fur;
    if(m.name==='Silk'){
      // Only the front wall contributes. Both walls would blend the same hair twice.
      silkFrame(obj.geometry);
      obj.onBeforeRender=r=>r.getDrawingBufferSize(silkViewport.value);
      m.transparent=true;m.opacity=.54;m.depthWrite=false;m.side=FrontSide;m.roughness=.92;
      m.toneMapped=false;
      m.onBeforeCompile=s=>{
        s.uniforms.dusk=light.dusk;
        s.uniforms.silkViewport=silkViewport;
        s.vertexShader=`uniform vec2 silkViewport;
attribute vec4 silkFrame;
varying vec2 silkSample;
`+s.vertexShader.replace('#include <project_vertex>',`
#include <project_vertex>
// Cover neighbouring pixels even when the tapered tip is subpixel.
float px=max(1e-7,-2.*mvPosition.z/(silkViewport.y*projectionMatrix[1][1]));
float silkScale=length(modelViewMatrix[0].xyz);
float radius=(silkFrame.w+.000068)*silkScale/px;
vec3 tangentVS=normalMatrix*mat3(skinMatrix)*silkFrame.xyz;
vec3 across=cross(tangentVS,mvPosition.xyz);
across*=inversesqrt(max(dot(across,across),1e-10));
vec3 radial=normalize(transformedNormal);
silkSample=vec2(dot(across,radial)*(radius+1.45),radius);
mvPosition.xyz+=radial*(1.45*px+.000068*silkScale);
gl_Position=projectionMatrix*mvPosition;
`);
        s.fragmentShader='uniform float dusk;\nvarying vec2 silkSample;\n'+s.fragmentShader.replace('#include <opaque_fragment>',`
// Approximate pixel coverage with a Gaussian across the projected shaft.
float width=sqrt(.30+.37*silkSample.y*silkSample.y);
float x=silkSample.x/width;
diffuseColor.a*=min(1.,silkSample.y/width)*exp(-.5*x*x);
outgoingLight=mix(vec3(.95,.857,.688),vec3(.48,.359,.238),dusk);
#include <opaque_fragment>`);
      };
    }
    if(updates.has(m)||['Iris','Onyx','Glaze','Silk'].includes(m.name))return;
    updates.add(m);
    const facial=m.name==='Peach'||m.name==='Portrait';
    const muzzle=obj.name==='Mikan_Face';
    const flexible=isFur||!facial||muzzle;
    // The skin must stay opaque even at grazing angles. At the nape the
    // resting pose folds it almost parallel to the line of sight.
    if(isFur){
      m.color.setRGB(.90,.87,.85);
      m.side=DoubleSide;
      // Draw over the opaque skin with depth testing and normal MSAA.
      // Blend RGB per sample, leaving canvas alpha intact so the page
      // background cannot shine through fine fur as the camera turns.
      obj.renderOrder=1;
      m.blending=CustomBlending;
      m.blendSrc=SrcAlphaFactor;m.blendDst=OneMinusSrcAlphaFactor;
      m.blendSrcAlpha=ZeroFactor;m.blendDstAlpha=OneFactor;
      obj.receiveShadow=false;obj.castShadow=false;
    }
    m.roughness=.91;
    m.toneMapped=false;
    m.envMapIntensity=.62;
    m.onBeforeCompile=shader=>{
      if(surfaceMap&&!facial)shadeCoat(shader,surfaceMap);
      shader.uniforms.coatContact=contact;
      shader.uniforms.coatDirection=direction;
      Object.assign(shader.uniforms,light,{oldTouch,trailingTouch,oldSweep,trailingSweep,handWeight,handPads,fallDirection,
        chinLow:chin.uniform,mittenLeft:left.uniform,mittenRight:right.uniform});
      shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\n'+contactShader+(isFur?clusterShader:''));
      if(isFur){
        if(fur.geometry.hasAttribute('restOffset')){
          shader.uniforms.coatPose=coatPose;
          shader.vertexShader='uniform vec2 coatPose;\nattribute vec3 restOffset, liftOffset;\n'+shader.vertexShader;
          shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',
            '#include <begin_vertex>\ntransformed+=coatPose.x*restOffset+coatPose.y*liftOffset;');
        }
        shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',liftHair+(mobile?'width*=2.1;':''))
          .replace('#include <skinning_vertex>',`#include <skinning_vertex>
            vec3 toEye=cameraPosition-(modelMatrix*vec4(transformed,1.)).xyz;
            vec3 broad=normalize(cross(toEye*mat3(modelMatrix),shaftAxis)+.000001*across);
            transformed+=width*strand.z*(1.-.68*t)*broad;`);
        shader.fragmentShader='varying vec3 fibreAxis;\n'+shader.fragmentShader.replace('#include <normal_fragment_begin>',
          ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0','1.0'));
      }
      if(facial){
        // The nose leather and the turned-in lid edge share a moisture mask
        // from the sculpt, kept separate from the colour and ambient term.
        shader.vertexShader='attribute float _moisture;\nvarying float moisture;\n'+shader.vertexShader
          .replace('#include <begin_vertex>','#include <begin_vertex>\nmoisture=_moisture;');
        shader.fragmentShader='varying float moisture;\n'+shader.fragmentShader
          .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.326,moisture);');
      }
      if(flexible){
        const where=muzzle?'smoothstep(.035,.054,abs(position.x))*smoothstep(.022,.047,length(position.xy-vec2(0.,.167)))':'1.';
        shader.vertexShader=shader.vertexShader.replace('#include <skinning_vertex>',
          '#include <skinning_vertex>\ntransformed=mix(transformed,brush(transformed,normalize(objectNormal),'+(isFur?'t':'0.')+'),'+where+');');
      }
      shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>','coatLighting(transformed);\nroomPt=(modelMatrix*vec4(transformed,1.)).xyz;\n#include <project_vertex>');
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\n'+windowBeam+'\nvarying vec2 coatLight;');
      shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
        vec3 bounced=outgoingLight*vec3(.99,1.0,1.01);
        float ambient=${facial?'.70':'.48'};
        outgoingLight=mix(bounced,diffuseColor.rgb,ambient);
        ${facial?'outgoingLight+=moisture*(.72*reflectedLight.directSpecular+.85*reflectedLight.indirectSpecular);':''}
        outgoingLight*=mix(vec3(.245,.191,.157),vec3(1.),smoothstep(-.044,.161,roomPt.y));
        outgoingLight*=1.-vec3(.88,.95,1.)*coatLight.x;
        // The portrait pigment bypasses the renderer's tone mapping. Relight
        // it in world space so the lamp stays on the right as the cat turns.
        vec3 nWorld=inverseTransformDirection(normal,viewMatrix);
        float gold=max(0.,.13+.87*dot(nWorld,normalize(vec3(.81,.5,-.38))));
        float moon=max(0.,.12+.88*dot(nWorld,normalize(vec3(-.72,.43,-.34))));
        vec3 evening=vec3(.305,.264,.289)+vec3(.69,.407,.195)*gold+vec3(.115,.196,.355)*moon;
        // Broad window light and a cooler return from the opposite wall.
        float wrap=smoothstep(-.73,.96,dot(nWorld,vec3(-.72,.625,-.30)));
        float windowLight=beamAt(roomPt);
        vec3 day=vec3(.75,.785,.86)+vec3(.34,.277,.158)*windowLight;
        day*=mix(vec3(.655,.712,.827),vec3(1.324,1.235,1.138),wrap);
        float nearSeat=1.-smoothstep(.04,.53,roomPt.y);
        outgoingLight*=1.-nearSeat*vec3(.25,.29,.31)*(.46-.42*nWorld.y);
        outgoingLight*=mix(day,evening,dusk);
        ${facial?'':`
          float facing=clamp(.5+.5*nWorld.y,0.,1.);
          outgoingLight*=mix(vec3(.55,.565,.622),vec3(1.26,1.23,1.16),facing);`}
        ${isFur?`
          vec3 eye=normalize(vViewPosition);
          float tilt=abs(dot(normal,eye));
          diffuseColor.a=vColor.a*(1.-.17*tilt);
          outgoingLight*=1.+.085*coatLight.y;
          // Broad fibre highlight along the shaft, plus soft transmission
          // through the backlit tips. Fade both into contact shadows.
          #if NUM_DIR_LIGHTS > 0
          vec3 key=directionalLights[0].direction;
          float catchLight=clamp(.34+.66*dot(normal,key),0.,1.);
          float silk=1.-pow2(dot(normalize(fibreAxis),normalize(eye+key)));
          float glint=pow2(pow2(silk))*catchLight;
          float halo=pow2(1.-tilt)*(.30+.85*catchLight);
          vec3 tint=mix(vec3(1.,.79,.56),vec3(.32,.27,.25),dusk);
          outgoingLight+=tint*(.183*halo+.050*glint)*(1.-coatLight.x)
            *smoothstep(0.,.24,roomPt.y);
          #endif`:''}
        if(firefly.w>0.){
          vec3 toFly=firefly.xyz-roomPt;
          float light=firefly.w/(1.+12.*dot(toFly,toFly));
          light*=.39+.61*max(0.,dot(nWorld,normalize(toFly)));
          outgoingLight+=light*vec3(.87,.51,.13)*(.19+diffuseColor.rgb);
        }
        // Roll off the hot side of the orange coat without flattening the shadows.
        vec3 peak=max(outgoingLight-.61,vec3(0.));
        outgoingLight-=peak*peak/(peak+.414);
        #include <opaque_fragment>`);
    };
    m.customProgramCacheKey=()=>'mikan-coat-'+[isFur,flexible,facial,muzzle,!!surfaceMap].join('-');
    m.needsUpdate=true;
  });
  const current=new Vector3(),previous=new Vector3(),motion=new Vector3();
  const marker=new Vector3();
  let strength=0;
  function touch(hit,s,lean=0){
    const nuzzle=s?.gesture==='hover';
    if(!hit?.point||(nuzzle&&lean<.12)){strength=0;return}
    fur.worldToLocal(current.fromArray(hit.point));
    motion.subVectors(current,previous);
    const travel=motion.length();
    if(!strength||travel>=.033){
      marker.copy(current);direction.value.set(0,0,0);
    }else if(travel>.0001){
      if(current.distanceToSquared(marker)>.000136){
        trailingTouch.value.copy(oldTouch.value);
        trailingSweep.value.copy(oldSweep.value);
        oldTouch.value.set(marker.x,marker.y,marker.z,contact.value.w*.89);
        oldSweep.value.copy(direction.value);
        marker.copy(current);
      }
      direction.value.lerp(motion.multiplyScalar(1/travel),.41);
    }
    previous.copy(current);
    contact.value.set(current.x,current.y,current.z,travel>.037?0:contact.value.w);
    strength=nuzzle?.65*lean:MathUtils.clamp(.46+(s?.pressure||0)*.61,0,1);
  }
  return {touch,placeHand,release(){strength=0},update(dt){
    chin.follow();left.follow();right.follow();
    if(ruff?.morphTargetInfluences){
      const {Resting,Lifted}=ruff.morphTargetDictionary,w=ruff.morphTargetInfluences;
      coatPose.value.set(w[Resting]||0,w[Lifted]||0);
    }
    contact.value.w=MathUtils.damp(contact.value.w,strength,strength?17:6,dt);
    oldTouch.value.w*=Math.exp(-4.55*dt);
    trailingTouch.value.w*=Math.exp(-4.1*dt);
    if(strength<.02)direction.value.multiplyScalar(Math.exp(-2.9*dt));
  }};
}
