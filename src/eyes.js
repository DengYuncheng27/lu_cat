import {MathUtils,Euler,Quaternion,Color,Vector3} from 'three';

const {clamp,damp}=MathUtils;
const rotation=new Quaternion(),euler=new Euler();
const smooth=x=>{x=clamp(x,0,1);return x*x*(3-2*x)};

// Eyelid loops are sculpted at quarter-closures. At most two neighbouring
// keys can contribute, including during a sudden blink or a slow wake-up.
function close(lid,x){
  const a=clamp(x,0,1)*4;
  for(let i=0;i<4;i++)lid[i]=Math.max(0,1-Math.abs(a-(i+1)));
}

export function installEyes(model,{dusk,firefly}){
  const eyes=['L','R'].map((side,i)=>{
    const globe=model.getObjectByName('eye'+side);
    const iris=model.getObjectByName('Amber'+side);
    const pupil=model.getObjectByName('Pupil'+side);
    const cornea=model.getObjectByName('Cornea'+side);
    const lid=model.getObjectByName('Lids'+side);
    for(const surface of [iris,pupil,cornea]){
      surface.castShadow=false;
      surface.receiveShadow=false;
    }
    const lens=cornea.material;
    lens.transparent=true; lens.depthWrite=false;
    lens.roughness=.08; lens.opacity=.12;
    lens.color.setRGB(.018,.025,.031);
    // The window stays fixed in the room. The optical reflection moves
    // across the curved cornea as the cat turns and the viewer walks around.
    lens.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,{dusk,firefly});
      shader.fragmentShader='uniform float dusk; uniform vec4 firefly;\n'+shader.fragmentShader;
      shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',
        `vec3 incident=normalize(vViewPosition);
        vec3 refl=inverseTransformDirection(reflect(-incident,normal),viewMatrix);
        float fresnel=pow(1.0-max(0.0,dot(normal,incident)),3.0);
        vec2 loc=(refl.xy-vec2(-.30,.375))*vec2(.52,1.0);
        float windowpane=1.0-smoothstep(.119,.187,max(abs(loc.x+loc.y*.085),abs(loc.y+.73*loc.x*loc.x-.109*loc.x)));
        windowpane*=smoothstep(.45,.8,refl.z);
        windowpane*=.37+.63*smoothstep(-.14,.15,loc.y);
        windowpane*=.48+.52*smoothstep(.004,.012,abs(loc.x-.052+.042*loc.y));
        windowpane*=.66+.34*smoothstep(.004,.019,abs(loc.y+.054-.14*loc.x));
        // Light also scatters in the transparent dome below the window.
        float arch=exp(-11.*dot(refl.xy-vec2(-.10,.327),refl.xy-vec2(-.10,.327)));
        float bounce=smoothstep(.56,.92,-refl.y)*(.25+.75*fresnel);
        float glint=1.-smoothstep(.026,.074,length(loc-vec2(-.071,.071)));
        float sill=exp(-65.*pow(abs(refl.y+.565+refl.x*refl.x*.18),2.));
        float veil=smoothstep(.02,.43,refl.y)*(1.-smoothstep(.46,.91,refl.y));
        float light=1.0-smoothstep(.015,.055,length(refl.xy-vec2(-.52,.163)));
        vec3 cool=vec3(.58,.71,.87);
        outgoingLight=cool*(.10+.99*windowpane+1.85*light+.47*arch+2.59*glint+.19*veil)
          +vec3(.53,.395,.25)*(bounce+.36*sill)+reflectedLight.indirectSpecular*1.81;
        vec3 fly=(viewMatrix*vec4(firefly.xyz,1.)).xyz+vViewPosition;
        float gleam=firefly.w*pow(max(0.,dot(normalize(fly),reflect(-incident,normal))),182.);
        outgoingLight=outgoingLight*mix(vec3(1.),vec3(.59,.68,.91),dusk)+gleam*vec3(3.,1.72,.46);
        diffuseColor.a=clamp(.031+.71*gleam+.30*fresnel+.53*windowpane+.68*light+.22*arch+.18*bounce+.66*glint+.04*veil+.045*sill,.018,.98);
        #include <opaque_fragment>`);
    };
    lens.customProgramCacheKey=()=>'mikan-cornea-1';
    const shade={value:.1};
    iris.material=iris.material.clone();
    iris.material.roughness=.84;
    iris.material.toneMapped=false;
    iris.material.onBeforeCompile=shader=>{
      shader.uniforms.lidDrop=shade;shader.uniforms.dusk=dusk;
      shader.fragmentShader='uniform float lidDrop,dusk;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
        vec3 pigment=mix(diffuseColor.rgb,outgoingLight,.25);
        float l=dot(pigment,vec3(.3,.59,.11));
        float v=vMapUv.y;
        vec3 iris=mix(vec3(l)*vec3(1.24,1.035,.76),pigment,.74);
        float edge=1.-.59*smoothstep(.41,.51,distance(vMapUv,vec2(.5)));
        float lid=.42+.77*smoothstep(.22+.32*lidDrop,.73+.17*lidDrop,v);
        float ring=smoothstep(.29,.402,distance(vMapUv,vec2(.5)));
        outgoingLight=iris*edge*lid*vec3(1.35,1.30,1.09)*(1.16-.16*ring);
        // A narrow pool of transmitted daylight along the far limbus.
        float inner=distance(vMapUv,vec2(.53,.465));
        float caustic=exp(-570.*(inner-.373)*(inner-.373))*smoothstep(.5,.83,v);
        outgoingLight+=iris*vec3(.605,.52,.255)*caustic*edge;
        outgoingLight*=mix(vec3(1.),vec3(.62,.55,.49),dusk);
        #include <opaque_fragment>`);
    };
    iris.material.envMapIntensity=.40;
    pupil.material.roughness=.92;
    pupil.material.envMapIntensity=.04;
    pupil.material.color=new Color(.0006,.00043,.00038);
    return {globe,shade,blinkUntil:-1,squint:0,side:i?-1:1,lid:lid.morphTargetInfluences,pupil:pupil.morphTargetInfluences};
  });
  const point=new Vector3();
  // Measure from each moving eyeball, so a finger sweeping across a brow
  // closes the near eyelid first and never triggers on the back of the head.
  function sense(hit,s,t){
    if(hit?.part!=='head')return;
    for(const eye of eyes){
      eye.globe.worldToLocal(point.fromArray(hit.point));
      if(point.z>.0015&&point.lengthSq()<(s.down?.00049:.000318)){
        eye.blinkUntil=t+.185;
      }
    }
  }
  let x=0,y=0,soft=.026,size=.848,since=-10,next=2.25,slow=false;
  let glanceX=0,glanceY=0,glanceAt=1.72;
  function update(dt,t,{gazeX,gazeY,attention,relax,lean,nap,side,alert,quiet,look,moving}){
    if(t>next){
      slow=!moving&&(Math.random()<.39||relax>.38);
      since=t;next=t+3.1+Math.random()*4.5;
    }
    const age=t-since,shut=slow?.28:.11,hold=slow?.18:.057,open=slow?.51:.185;
    if(t>glanceAt){
      // Rest on a detail in the room, then return to the visitor.
      const pause=Math.random()<.45;
      glanceX=pause?0:(Math.random()-.5)*.178;
      glanceY=pause?0:(Math.random()-.44)*.109;
      glanceAt=t+1.53+2.75*Math.random();
    }
    // Make the eyes lead the ears and neck. During a rub the cat eases her
    // gaze away from the contacting hand and looks back when it leaves.
    const focus=attention*(1-.79*lean);
    const drift=quiet?0:(1-focus)*(1-nap)*(1-look.weight)*(1-alert);
    const sx=glanceX+.013*Math.sin(t*1.44)+.011*Math.sin(t*.53);
    const sy=glanceY+.012*Math.sin(t*.74);
    x=damp(x,clamp(look.x+gazeX*focus*.172+drift*sx,-.238,.238),12,dt);
    y=damp(y,clamp(look.y+gazeY*focus*.145+drift*sy-.021+.025*alert,-.174,.18),11,dt);
    soft=damp(soft,Math.max(.021+.014*Math.sin(t*.82)-alert*.103-.047*attention-.062*look.weight,relax,Math.min(1.055,lean*1.32)),5.9,dt);
    size=damp(size,clamp(.847+.125*dusk.value+.074*attention+.093*look.weight+.024*Math.cos(t*.53)+.125*alert+.12*nap,0,1),2.93,dt);
    for(const eye of eyes){
      eye.globe.quaternion.multiply(rotation.setFromEuler(euler.set(-y,x-eye.side*.026*focus,0,'XYZ')));
      const wink=soft+.06*lean*side*eye.side*(1-smooth((soft-.75)*4));
      const localAge=age-(eye.side>0?(slow?.023:.009):0);
      const blink=smooth(localAge/shut)*(1-smooth((localAge-shut-hold)/open));
      const guarded=t<eye.blinkUntil;
      const paired=t<eyes[eye.side>0?1:0].blinkUntil;
      eye.squint=damp(eye.squint,guarded?1:paired?.53:0,guarded?24:paired?14:5.6,dt);
      const closure=Math.max(blink,wink,nap,eye.squint);
      close(eye.lid,closure);
      eye.shade.value=closure;
      eye.pupil[0]=size;
    }
  }
  return {update,sense};
}
