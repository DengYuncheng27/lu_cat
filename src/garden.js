import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

const V=(...p)=>new T.Vector3(...p),tau=Math.PI*2;
const random=seed=>()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
const left=-9.35,right=1.8,center=(left+right)/2;
function put(parent,name,geometry,material){
  const mesh=new T.Mesh(geometry,material);
  mesh.name=name;
  parent.add(mesh);
  return mesh;
}

// Paint the same distant rooftops and ridges in two lights. A half cylinder
// surrounds the opening so oblique views always have a horizon.
function horizon(parent,night){
  const canvas=document.createElement('canvas'),w=2048,h=720;
  canvas.width=w;canvas.height=h*2;
  const g=canvas.getContext('2d');
  function disk(x,y,r,color){
    g.fillStyle=color;g.beginPath();g.arc(x,y,r,0,tau);g.fill();
  }
  function glow(x,y,r,color){
    const grad=g.createRadialGradient(x,y,0,x,y,r);
    grad.addColorStop(0,color);grad.addColorStop(1,color.slice(0,7)+'00');
    disk(x,y,r,grad);
  }
  for(const dusk of [false,true]){
    g.save();
    if(dusk)g.translate(0,h);
    const rand=random(8321),stars=random(192),a=dusk?'#182f5d':'#9fd5eb',b=dusk?'#718ba7':'#fffceb';
    const sky=g.createLinearGradient(0,0,0,480);
    sky.addColorStop(0,a);sky.addColorStop(1,b);g.fillStyle=sky;g.fillRect(0,0,w,h);
    if(dusk){
      for(let i=0;i<180;i++)disk(stars()*w,stars()*395,.32+stars()*.98,'#ffefd8a0');
      // Compensate for the cylindrical projection at the moon's elevation.
      glow(1084,345,119,'#f7ecd586');
      g.save();g.translate(1084,345);g.scale(1,.88);
      disk(0,0,22,'#fff9df');g.clip();
      for(let j=0;j<48;j++)disk(stars()*46-23,stars()*45-26,1+stars()*5,'#a280640f');
      g.restore();
    }else{
      glow(920,290,457,'#fffad6');
      for(let i=0;i<42;i++){
        g.save();g.translate(stars()*w,125+stars()*275);g.scale(1,.22);
        glow(0,0,60+stars()*195,'#ffffff83');g.restore();
      }
    }
    const ridges=dusk?['#5a7990','#47637d','#304e62','#243d54']:['#c1dada','#bed1c0','#a9c092','#8eac72'];
    for(let k=0;k<4;k++){
      g.fillStyle=ridges[k];
      let noise=0;
      for(let x=0;x<w;x+=2){
        noise=noise*.88+(rand()-.5)*2;
        const edge=408+k*37+Math.sin(x*.014+k*2)*18+Math.sin(x*.033+2*k)*5+
          Math.sin(x*.005-k)*26+noise;
        g.fillRect(x,edge,2,h-edge);
        if(k>1)disk(x,edge,rand()*(k-1)*9,ridges[k]);
      }
    }
    for(let i=0;i<34;i++){
      const x=63*i+rand()*20,y=475+rand()*73,s=24+rand()*35;
      g.fillStyle=dusk?'#344a62':'#f4e9cd';g.fillRect(x-s,y,s*2,s*1.5);
      const tile=rand();
      g.fillStyle=dusk?'#263c54':tile>.5?'#8d9c9e':'#c5a38a';
      g.beginPath();g.moveTo(x-s-6,y);g.lineTo(x-s*.55,y-s*.6);g.lineTo(x+s*.55,y-s*.6);
      g.lineTo(x+s+6,y);g.fill();
      g.fillStyle=dusk?'#364b64':'#ebdfce';
      g.fillRect(x-s*.59,y-s*.6-2,s*1.18,2);
      g.fillStyle=dusk?'#1f3247':'#758580';
      g.fillRect(x-s-6,y-3,s*2+12,4);
      g.fillRect(x-s*.72,y-s*.42-10,s*.13,s*.42);
      for(let j=-1;j<=1;j++){
        const lit=rand()>.41;
        if(dusk&&lit)glow(x+j*s*.53,y+15,30,'#ffc88196');
        g.fillStyle=dusk?(lit?'#ffdf9c':'#344551'):'#b5bda7';
        g.fillRect(x+j*s*.53-6,y+8,11,14);
      }
    }
    for(let i=0;i<1250;i++){
      const x=rand()*w,y=553+Math.sin(x*.026)*14+rand()*93;
      disk(x,y,7+rand()*15,dusk?'#1d344a':(rand()>.55?'#89a672':'#99b57c'));
    }
    g.fillStyle=dusk?'#1d344a':'#91ad72';g.fillRect(0,612,w,h-612);
    g.restore();
  }
  const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;
  const sky=put(parent,'GardenHorizon',new T.CylinderGeometry(11.3,11.3,32,52,1,false,Math.PI/2,Math.PI),new T.ShaderMaterial({
    side:T.BackSide,uniforms:{sky:{value:texture},night},
    vertexShader:`
      varying vec3 p;
      void main(){p=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`
      uniform sampler2D sky; uniform float night; varying vec3 p;
      void main(){
        vec2 uv=vec2(.5+atan(p.x,-p.z)/3.14159,.5*clamp((p.y+3.2)/14.,.008,.992));
        gl_FragColor=mix(texture2D(sky,uv+vec2(0.,.5)),texture2D(sky,uv),night);
        #include <colorspace_fragment>
      }`
  }));
  sky.position.set(center,0,-7.4);
  sky.material.addEventListener('dispose',()=>texture.dispose());
}

function join(parts){
  const geometry=mergeGeometries(parts);
  parts.forEach(p=>p.dispose());
  return geometry;
}

// Thin rebated timber sashes with painted faces and exposed oak at the edge.
function windowFrame(parent){
  const pieces=[],width=right-left;
  function rail(x,y,z,w,h,d,color,r=.016){
    const piece=new RoundedBoxGeometry(w,h,d,1,Math.min(r,w*.43,h*.43,d*.43));
    const tint=new T.Color(color),colors=new Float32Array(piece.attributes.position.count*3);
    for(let i=0;i<colors.length;i+=3)tint.toArray(colors,i);
    piece.setAttribute('color',new T.BufferAttribute(colors,3));piece.translate(x,y,z);
    pieces.push(piece);
  }
  const ivory='#f6efdf',honey='#d9b990',shadow='#9f876c';
  for(const x of [left,right]){
    rail(x,3.48,-7,.22,7.56,.46,honey);
    rail(x,3.48,-6.795,.245,7.57,.14,ivory);
  }
  for(const y of [-.13,7.09]){
    rail(center,y,-7,width,.19,.35,ivory);
    rail(center,y,-6.785,width,.075,.12,honey);
  }
  rail(center,-.27,-6.84,width+.55,.18,.9,'#c19767',.034);
  rail(center,-.48,-6.91,width+.29,.24,.39,'#b48661');
  rail(center,-.37,-6.73,width+.36,.045,.15,shadow);
  for(const x of [left+width*.323,left+width*.675]){
    // Keep the profile continuous even when it projects to just a few pixels.
    rail(x,3.46,-6.971,.163,7.1,.307,ivory,.041);
    rail(x,1.56,-6.772,.080,.38,.09,'#947250');
    rail(x,1.43,-6.705,.053,.29,.096,'#cfb07d');
  }
  rail(center,5.48,-7,width,.122,.175,honey);
  rail(center,5.5,-6.89,width,.093,.114,ivory);
  rail(center,7.52,-6.27,width+1.04,.087,.087,'#99734d',.043);
  for(const x of [left-.41,right+.41])rail(x,7.52,-6.27,.214,.138,.138,'#b4976f',.068);
  put(parent,'WindowSashes',join(pieces),new T.MeshStandardMaterial({roughness:.72,vertexColors:true}));
}

// Pre-folded linen sheers. Move only the loose ends in a slow breeze.
function drapes(parent,clock,night){
  const pieces=[];
  for(const sign of [-1,1]){
    const geo=new T.PlaneGeometry(1,1,108,30),{position,uv}=geo.attributes;
    for(let i=0;i<position.count;i++){
      const u=uv.getX(i),v=uv.getY(i),loose=1-v;
      const fold=6.7*u+loose*(.045*Math.sin(19*u+sign)+.039*Math.cos(8*v+u*11));
      const wave=Math.sin(tau*fold)+.28*Math.sin(14.5*fold+1.8);
      const side=sign<0?left:right;
      const width=1.58+.54*loose+.25*Math.sin(v*tau-2.3)+.08*sign;
      const x=side+sign*(.39-u*width+.13*Math.sin(v*4.1+sign*.7));
      const y=-1.455+8.96*v+loose**5*(.035*wave+.025*Math.sin(u*11+sign));
      const z=-6.27+(.096+loose*.046)*wave+.15*Math.sin(v*3.2)+.31*loose**3;
      position.setXYZ(i,x,y,z);
    }
    geo.computeVertexNormals();pieces.push(geo);
  }
  const material=new T.MeshStandardMaterial({
    color:'#fff9e9',roughness:1,side:T.DoubleSide,transparent:true,opacity:.66,
    depthWrite:false,forceSinglePass:true,emissive:'#eadcc6'
  });
  material.onBeforeCompile=shader=>{
    shader.uniforms.breeze=clock;shader.uniforms.dusk=night;
    shader.vertexShader='uniform float breeze; varying vec2 clothUV;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',`
        #include <begin_vertex>
        clothUV=uv;
        float air=sin(.84*breeze+.48*position.y+1.17*position.x)+.32*sin(1.63*breeze+.82*position.y);
        transformed.z+=.092*air*(1.-uv.y);
        transformed.x+=.073*air*(1.-uv.y);
      `);
    shader.fragmentShader='varying vec2 clothUV; uniform float dusk;\n'+shader.fragmentShader.replace(
      '#include <opaque_fragment>',`
        float hem=1.-smoothstep(.023,.0245,min(clothUV.y,1.-clothUV.y));
        float edge=1.-smoothstep(.011,.017,min(clothUV.x,1.-clothUV.x));
        float yarn=.026*sin(clothUV.x*266.)+.012*sin(clothUV.x*617.);
        diffuseColor.a=clamp(diffuseColor.a+.244*hem+.195*edge+yarn+.046*dusk,.0,1.);
        #include <opaque_fragment>`);
  };
  const cloth=put(parent,'SheerCurtains',join(pieces),material);
  cloth.renderOrder=-1;
  return material;
}

// All stems and curled leaves share one indexed mesh. Position-based gusts
// let neighbouring leaves move together, without separating their roots.
function grove(parent,breeze,night){
  const rand=random(43195),pos=[],rgb=[],index=[];
  function vertex(p,c,shade=1){
    pos.push(p.x,p.y,Math.min(p.z,-7.21));rgb.push(c.r*shade,c.g*shade,c.b*shade);
  }
  const bark=new T.Color('#836d50');
  function twig(a,b,r,bow=.3){
    const mid=a.clone().lerp(b,.57).add(V(bow*(rand()-.5),bow*(rand()-.58),bow*(rand()-.5)));
    const curve=new T.QuadraticBezierCurve3(a,mid,b);
    const sides=5,n=r>.05?9:3;
    for(let i=0;i<=n;i++){
      const t=i/n,o=curve.getPoint(t),tangent=curve.getTangent(t);
      const x=tangent.clone().cross(V(0,0,1)).normalize(),y=x.clone().cross(tangent);
      const size=r*(1-.73*t),start=pos.length/3;
      for(let j=0;j<sides;j++){
        const angle=tau*j/sides,s=Math.sin(angle),c=Math.cos(angle);
        vertex(o.clone().addScaledVector(x,c*size).addScaledVector(y,s*size),bark,.54+.20*s+.28*t);
        if(i<n){
          const u=start+j,v=start+(j+1)%sides;
          index.push(u,v,u+sides,v,v+sides,u+sides);
        }
      }
    }
    return curve;
  }
  const palette=['#365442','#557548','#78994d','#a0b554','#cada80','#f4efb1'].map(c=>new T.Color(c));
  const flower=new T.Color('#fff5d5');
  function leaf(o,angle,l,tint){
    const s=Math.sin(angle),c=Math.cos(angle);
    const tip=V(c,rand()-.52,s).multiplyScalar(l);
    const width=V(-s,(rand()-.5)*1.1,c).multiplyScalar(l*.23);
    const mid=o.clone().addScaledVector(tip,.54);
    const start=pos.length/3;
    vertex(o,tint,.63);
    vertex(mid.clone().sub(width),tint,.87);
    vertex(mid.clone().add(V(0,.17*l,0)),tint,1.08);
    vertex(mid.clone().add(width),tint,.75);
    vertex(o.clone().add(tip),tint,1.12);
    const k=start;index.push(k,k+1,k+2,k,k+2,k+3,k+2,k+1,k+4,k+3,k+2,k+4);
  }
  function crown(p,size,lit,count,blossom=false){
    for(let i=0;i<count;i++){
      const rot=rand()*tau,rad=Math.sqrt(rand())*size,v=rand()-.5;
      const q=V(Math.sin(rot)*rad,v*size*.76,Math.cos(rot)*rad).add(p);
      const value=lit+.32*v+rand()*.58-.27-rad*.07;
      const tint=palette[T.MathUtils.clamp(Math.round(value*5),0,5)];
      leaf(q,rot+1.76*rand()-.88,(.125+rand()*.30)*Math.min(1,size*1.85),tint);
      if(blossom&&v>.2&&rand()>.86)for(let j=0;j<5;j++)leaf(q,1.257*j,.071,flower);
    }
  }
  for(const [x,z,reach] of [[-9.4,-9.37,5.6],[2.5,-10.58,-4.8],[-7.9,-13.52,3.76]]){
    const trunk=twig(V(x,-2,z),V(x+reach*.135,9.4,z-.78),.39,3);
    for(let k=0;k<12;k++){
      const h=.24+k*.056,base=trunk.getPoint(h);
      const delta=reach*(k%4===0?-.64:.35+rand()*.64);
      const tip=base.clone().add(V(delta,.9+rand()*2.1,rand()*2.6-1.15));
      const limb=twig(base,tip,.10*(1-h*.65),1.33);
      for(let j=0;j<6;j++){
        const u=.25+.75*j/5;
        const start=limb.getPoint(u);
        const bud=start.clone().add(V((rand()-.49)*1.6,.3+rand(),(rand()-.5)*1.62));
        twig(start,bud,.025,.42);
        crown(bud,.56+rand()*.54,.28+rand()*.46,53);
      }
    }
  }
  // Low bright foliage outside the sill and a second layer of dark shrubs.
  for(let row=0;row<2;row++)for(let i=-12;i<12;i++){
    const x=center+i*.72,z=-9.35-row*3.1-rand()*.92;
    const y=.30+row*.42+Math.sin(i*.86)*.48+rand()*.39;
    crown(V(x,y,z),1.12,.38+rand()*.34,117,true);
    crown(V(x,y-.77,z),1.25,.28,78);
  }
  // Each floret follows the slope of its hydrangea head.
  const pink=new T.Color('#f6abb0'),lilac=new T.Color('#a4b6ef'),ivory=new T.Color('#fff4df');
  function hydrangea(base,r,tint){
    crown(base.clone().add(V(0,-r*1.41,-.14)),r*2.7,.39,48);
    for(let i=0;i<17;i++){
      const t=i*2.39996,v=i/18,u=Math.sqrt(1-v*v);
      const normal=V(Math.cos(t)*u,v,Math.sin(t)*u).applyAxisAngle(V(1,0,0),.8);
      const o=base.clone().addScaledVector(normal,r*(.95+rand()*.1));
      const tangent=V(0,0,1).cross(normal).normalize(),cross=normal.clone().cross(tangent);
      const color=tint.clone().lerp(ivory,.07+.45*rand()).multiplyScalar(.77+.36*normal.y);
      const length=r*(.29+rand()*.15);
      for(let j=0;j<4;j++){
        const a=t+j*tau/4,along=tangent.clone().multiplyScalar(Math.cos(a)).addScaledVector(cross,Math.sin(a));
        const mid=o.clone().addScaledVector(along,length*.64).addScaledVector(normal,length*.17);
        const side=normal.clone().cross(along).multiplyScalar(length*.43);
        const k=pos.length/3;
        vertex(o,color,.54);
        vertex(mid.clone().add(side),color,.89);
        vertex(mid.clone().addScaledVector(along,length*.36),color,1.27);
        vertex(mid.sub(side),color,1.08);
        index.push(k,k+1,k+2,k,k+2,k+3);
      }
    }
  }
  for(const [x,y,tint] of [[-7.56,.49,pink],[-5.1,.38,lilac],[-3.88,.18,lilac],[-.68,.53,pink],[.62,.29,ivory]]){
    for(let i=-1;i<=1;i++){
      const base=V(x+i*.42,y+Math.cos(i*2)*.14+rand()*.18,-7.8-rand()*.22);
      hydrangea(base,.16+rand()*.084,tint);
    }
  }
  const grass=new T.Color('#879751'),step=.48;
  for(let j=0;j<=21;j++)for(let i=0;i<=46;i++){
    const k=pos.length/3,x=center+(i-23)*step,z=-7.2-j*step;
    vertex(V(x,-1.19+rand()*.059,z),grass,.78+.31*rand()+.14*Math.cos(x*.9-z*1.32));
    if(j<21&&i<46)index.push(k,k+1,k+47,k+1,k+47,k+48);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));geo.setIndex(index);
  put(parent,'GardenTrees',geo,new T.ShaderMaterial({
    uniforms:{breeze,night},vertexColors:true,side:T.DoubleSide,
    vertexShader:`
      uniform float breeze,night;
      varying vec3 shade;
      void main(){
        vec3 p=position;
        float gust=sin(breeze*1.29+p.x*.64+p.z*.8)+.38*sin(breeze*2.18+p.y*2.+p.z);
        p.x+=.037*gust;
        p.y+=.021*gust*sin(p.z*2.9+p.y*2.);
        vec3 light=color*(1.+.13*sin(p.y*3.+p.z*1.7+gust));
        float haze=smoothstep(8.,15.,-p.z);
        vec3 day=mix(light,vec3(1.,1.,.76),.035+.28*haze);
        vec3 blue=mix(light.g*vec3(.06,.117,.207),vec3(.106,.174,.251),.064+.18*haze);
        shade=mix(day,blue,night);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying vec3 shade;
      void main(){
        gl_FragColor=vec4(shade,1.);
        #include <colorspace_fragment>
      }`
  }));
}

// A sulphur butterfly makes an occasional pass, pausing at the flowers.
function butterfly(parent,breeze){
  const pos=[],rgb=[],index=[];
  const yellow=new T.Color('#ffda48'),cream=new T.Color('#fff2a4'),umber=new T.Color('#844f25');
  const outline=[[0,.31],[.6,.72],[.97,.79],[1,.62],[.91,.26],[.68,.06],
    [.72,-.25],[.59,-.48],[.35,-.57],[.16,-.48],[0,-.1]];
  function vertex(x,y,tint){
    pos.push(x*.212,y*.212,0);rgb.push(tint.r,tint.g,tint.b);
  }
  for(const sign of [-1,1]){
    const root=pos.length/3;
    vertex(0,0,yellow);
    for(const [x,y] of outline){
      const k=pos.length/3;
      vertex(sign*x*.82,y*.82,y>0?yellow:cream);
      vertex(sign*x,y,x>.89?umber:cream);
      if(k>root+1)index.push(root,k-2,k,k-2,k-1,k+1,k-2,k+1,k);
    }
  }
  const k=pos.length/3;
  vertex(0,.42,umber);vertex(.047,.16,umber);vertex(0,-.46,umber);vertex(-.047,.16,umber);
  index.push(k,k+1,k+2,k,k+2,k+3);
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));geo.setIndex(index);
  const material=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});
  material.onBeforeCompile=shader=>{
    shader.uniforms.breeze=breeze;
    shader.vertexShader='uniform float breeze;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',`
        #include <begin_vertex>
        float angle=.43+sin(breeze*33.+sin(breeze*6.))*.86;
        transformed.x*=cos(angle);
        transformed.z+=sin(angle)*abs(position.x);`);
  };
  const insect=put(parent,'GardenButterfly',geo,material);
  const path=new T.CatmullRomCurve3([
    V(-10,1.9,-7.55),V(-7.1,1.17,-7.56),V(-5.9,1.52,-7.82),
    V(-5.02,.96,-7.58),V(-4.88,1.08,-7.54),V(-3.95,2.01,-7.78),
    V(-2.53,1.97,-7.64),V(-1.18,1.28,-7.68),V(-.72,1.13,-7.49),
    V(-.52,1.32,-7.55),V(.24,2.29,-7.62),V(2.72,2.77,-8.1)
  ]);
  return dusk=>{
    const t=breeze.value,s=(t%37)/13;
    insect.visible=s<1&&t>0&&dusk<.76;
    if(!insect.visible)return;
    insect.scale.setScalar(1-T.MathUtils.smoothstep(dusk,.18,.76));
    path.getPoint(s,insect.position);
    insect.position.y+=.077*Math.sin(t*5.)+.037*Math.sin(t*12.);
    insect.rotation.set(.56+.22*Math.cos(t*4.),.38*Math.sin(t*5.),-.9+.53*Math.cos(t*1.92));
  };
}

function fireflies(parent,breeze,night){
  const geo=new T.PlaneGeometry(.56,.56),rand=random(85);
  const material=new T.ShaderMaterial({
    uniforms:{breeze,night},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      uniform float breeze;
      varying float intensity;
      varying vec2 coord;
      void main(){
        float phase=instanceMatrix[3].x*32.;
        float t=breeze*(.58+.3*sin(phase))+phase;
        vec3 p=instanceMatrix[3].xyz;
        p.x+=.29*cos(t)+.121*sin(t*1.54);
        p.y+=.21*sin(t*1.6)+.18*cos(t);
        coord=uv*2.-1.;
        intensity=.06+.9*pow(.5+.5*sin(phase+t*2.),3.);
        gl_Position=projectionMatrix*(modelViewMatrix*vec4(p,1.)+vec4(position,0.));
      }`,
    fragmentShader:`
      uniform float night; varying float intensity; varying vec2 coord;
      void main(){
        float r=dot(coord,coord);
        float glow=exp(-r*160.)+.26*exp(-r*5.);
        gl_FragColor=vec4(1.,.8,.27,glow*intensity*night);
        #include <colorspace_fragment>
      }`
  });
  const swarm=new T.InstancedMesh(geo,material,26);
  for(let i=0;i<swarm.count;i++)swarm.setMatrixAt(i,new T.Matrix4().makeTranslation(
    left+rand()*(right-left),.05+rand()**2*4.4,-7.48-rand()*.69));
  swarm.name='GardenFireflies';swarm.renderOrder=-2;parent.add(swarm);
  return swarm;
}

export function buildGarden(back){
  const breeze={value:0},night={value:0};
  horizon(back,night);
  grove(back,breeze,night);
  windowFrame(back);
  const fabric=drapes(back,breeze,night),swarm=fireflies(back,breeze,night);
  const fly=butterfly(back,breeze);
  return (time,quiet,dusk=0,visiting=false)=>{
    breeze.value=quiet?0:time;
    night.value=dusk;
    swarm.visible=dusk>.022;
    fly(visiting?1:dusk);
    fabric.emissiveIntensity=.39*(1-dusk)+.017;
  };
}
