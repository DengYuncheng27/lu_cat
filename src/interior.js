import * as T from 'three';
import {fabricMap,sequence} from './sunlight.js';
import {bench,softShade} from './room.js';
import {buildGarden} from './garden.js';
import {furnishHome} from './furniture.js';

function parquet(){
  return fabricMap(1024,1024,(c,w,h)=>{
    const random=sequence(1081);
    c.fillStyle='#573925';c.fillRect(0,0,w,h);
    for(let i=0;i<16;i++){
      const offset=Math.floor(random()*512),y=i*64;
      for(let x=offset-512;x<w;x+=512){
        const light=48+random()*13;
        c.fillStyle='hsl('+(28+random()*4)+',42%,'+light+'%)';
        c.fillRect(x,y,511,63);
        c.save();c.beginPath();c.rect(x,y,511,63);c.clip();
        for(let j=0;j<164;j++){
          const start=y+random()*64;
          const bow=Math.sin(start*.15)*2.3+random()*3;
          c.strokeStyle=j%2?'#ffdea531':'#47260520';c.lineWidth=.2+random()*.73;
          c.beginPath();c.moveTo(x,start);
          c.bezierCurveTo(x+204,start+bow,x+270,start-bow*1.5,x+520,start+bow);c.stroke();
        }
        c.restore();
      }
    }
  },4,4);
}

function weaveRug(){
  return fabricMap(1536,1024,(c,w,h)=>{
    const rand=sequence(4242);
    c.fillStyle='#c2a279';c.fillRect(0,0,w,h);
    for(const [pad,stroke,color] of [[9,7,'#79534a'],[19,5,'#eee2c9'],[55,60,'#8e5140'],[86,9,'#72513c'],[97,9,'#f0d2a0'],[121,12,'#b17451'],[136,2,'#8c6446']]){
      c.strokeStyle=color;c.lineWidth=stroke;c.strokeRect(pad,pad,w-pad*2,h-pad*2);
    }
    const lozenge=(x,y,r,color)=>{
      c.fillStyle=color;c.beginPath();c.moveTo(x,y-r);
      for(let i=1;i<4;i++)c.lineTo(x+r*Math.sin(i*1.571),y-r*Math.cos(i*1.571));c.closePath();c.fill();
    };
    for(let i=0;i<w/64;i++)for(let j=0;j<h/64;j++){
      const frame=i===0||i===23||j===0||j===15;
      if(frame){
        const x=i===0?55:i===23?w-55:i*64+32,y=j===0?55:j===15?h-55:j*64+32;
        lozenge(x,y,24,'#e2c693');lozenge(x,y,14,'#485852');lozenge(x,y,5,'#c8b17c');
      }else if(i>1&&i<22&&j>1&&j<14&&(i+j)%2)lozenge(i*64+32,j*64+32,8,'#d9bb93');
    }
    for(let i=0;i<h;i+=2){
      c.fillStyle='rgba(63,27,8,'+(.04+.1*rand())+')';c.fillRect(0,i,w,1);
    }
    for(let i=0;i<26000;i++){
      c.fillStyle=i%2?'#ffe7b440':'#41271930';c.fillRect(w*rand(),h*rand(),2+rand()*13,1.1);
    }
  });
}

const wallColor='#e4d8c4';
function architecture(scene,groups,light){
  const {floor}=bench;
  const plaster=new T.MeshStandardMaterial({color:wallColor,roughness:.97});
  const trim=new T.MeshStandardMaterial({color:'#ae7e52',roughness:.71});
  function beam(group,mat,x,y,z,w,h,d){
    const m=new T.Mesh(new T.BoxGeometry(w,h,d),mat);
    m.position.set(x,y,z);m.receiveShadow=true;group.add(m);
  }
  function ground(w,d,y,map){
    const mat=light.receive(new T.MeshStandardMaterial({map,roughness:.93}));
    const top=new T.Mesh(new T.PlaneGeometry(w,d),mat);
    top.rotation.x=-Math.PI/2;top.position.y=y;top.receiveShadow=true;scene.add(top);
  }
  ground(34,34,floor,parquet());
  ground(12.9,8.6,floor+.019,weaveRug());
  // Ambient occlusion under the seat persists when the sun goes down.
  const contact=softShade(scene,.06,floor+.027,.04,13.4,7.9,.78);
  contact.material.map.dispose();
  contact.material.map=fabricMap(384,256,c=>{
    c.filter='blur(23px)';
    c.fillStyle='#26170f';c.fillRect(56,57,272,142);
  });
  for(const x of [-3.86,3.86])for(const z of [-1.405,1.405])softShade(scene,x,floor+.03,z,.95,.75,.67);
  const wallTop=10;
  const panel=(a,b,y0,y1)=>beam(groups.back,plaster,(a+b)/2,(y0+y1)/2,-7.052,b-a,y1-y0,.10);
  panel(-10.06,-9.35,floor,wallTop);panel(1.8,10.06,floor,wallTop);
  panel(-9.35,1.8,floor,-.20);panel(-9.35,1.8,7.15,wallTop);
  beam(groups.front,plaster,0,(floor+wallTop)/2,7.05,20.1,wallTop-floor,.10);
  for(const sign of [-1,1]){
    const side=sign<0?groups.left:groups.right,wall=sign<0?groups.back:groups.front;
    beam(side,plaster,sign*10.05,(floor+wallTop)/2,0,.10,wallTop-floor,14);
    beam(wall,trim,0,floor+.12,sign*6.96,20,.24,.09);
    beam(side,trim,sign*9.96,floor+.12,0,.09,.24,14);
  }
}

// The room has its own depth pass. A thin-lens blur grows with the distance
// behind the animal. Both passes use the same camera, including when orbiting.
function lens(renderer,scene,camera){
  const half=renderer.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType;
  const source=new T.WebGLRenderTarget(4,4,{type:half,minFilter:T.LinearMipmapLinearFilter,generateMipmaps:true});
  const target=new T.WebGLRenderTarget(4,4,{type:half,depthBuffer:false});
  source.depthTexture=new T.DepthTexture(4,4,T.UnsignedIntType);
  scene.background=target.texture;
  const uniforms={
    image:{value:source.texture},distances:{value:source.depthTexture},
    screenSize:{value:new T.Vector2()},planes:{value:new T.Vector2()},focus:{value:6},aperture:{value:1}
  };
  const material=new T.ShaderMaterial({uniforms,depthTest:false,depthWrite:false,
    vertexShader:`
      varying vec2 coord;
      void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:`
      uniform sampler2D image,distances;
      uniform vec2 screenSize,planes;
      uniform float focus,aperture;
      varying vec2 coord;
      float depth(vec2 uv){
        return planes.x*planes.y/mix(planes.y,planes.x,texture2D(distances,uv).x);
      }
      void main(){
        float dist=depth(coord);
        float blur=aperture*clamp(abs(dist-focus)/dist,0.,.91);
        float lod=max(0.,log2(max(1.,blur*.47)));
        vec3 sum=texture2D(image,coord,lod).rgb;
        float ao=0.;
        vec2 dir=vec2(.69,.724);
        for(int i=0;i<12;i++){
          dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
          vec2 ds=dir*sqrt((float(i)+.5)/12.)/screenSize;
          sum+=texture2D(image,coord+ds*blur,lod).rgb;
          float g=dist-depth(coord+ds*13.);
          ao+=smoothstep(.024,.21,g)*(1.-smoothstep(.21,.96,g));
        }
        vec2 offset=coord-.5;
        float edge=1.-.64*dot(offset,offset);
        gl_FragColor=vec4(sum*(.94-.029*ao)*edge/13.,1.);
      }`
  });
  const flat=new T.OrthographicCamera(-1,1,1,-1,0,1);
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),material);quad.frustumCulled=false;
  const prior=new T.Matrix4();
  let priorFov=0,last=-1,prevNight=-1;
  function draw(room,time,distance,night,quiet){
    const size=renderer.getDrawingBufferSize(uniforms.screenSize.value);
    const ratio=Math.min(1,1730/size.x,1130/size.y);
    size.multiplyScalar(ratio).floor();
    const resized=source.width!==size.x||source.height!==size.y;
    if(!resized&&prevNight===night&&priorFov===camera.fov&&prior.equals(camera.matrixWorld)&&
      (quiet||time-last<1/25))return;
    prior.copy(camera.matrixWorld);priorFov=camera.fov;last=time;prevNight=night;
    if(resized){source.setSize(size.x,size.y);target.setSize(size.x,size.y)}
    uniforms.planes.value.set(camera.near,camera.far);
    uniforms.focus.value=distance;
    const height=2*distance*Math.tan(camera.fov*Math.PI/360);
    uniforms.aperture.value=size.y*T.MathUtils.clamp(.076/height-.0098,.002,.062);
    const prev=renderer.getRenderTarget();
    renderer.setRenderTarget(source);renderer.render(room,camera);
    renderer.setRenderTarget(target);renderer.render(quad,flat);
    renderer.setRenderTarget(prev);
  }
  return {draw,dispose(){source.dispose();target.dispose();material.dispose();quad.geometry.dispose()}};
}

// Bake the room once with all four walls present, before the camera can
// hide the wall it is looking through. The cushion itself is in the sharp
// foreground pass, so stand in for it here only while baking its shadow.
function bakeRoom(renderer,camera,room,sun){
  sun.castShadow=true;
  sun.shadow.mapSize.setScalar(1536);
  Object.assign(sun.shadow.camera,{left:-13.6,right:13.6,bottom:-13.6,top:13.6,near:1,far:39});
  sun.shadow.autoUpdate=false;sun.shadow.needsUpdate=true;
  sun.shadow.radius=12;sun.shadow.blurSamples=10;
  sun.shadow.bias=-.00052;sun.shadow.normalBias=.008;
  const occluder=new T.Mesh(new T.BoxGeometry(bench.width-.10,.85,bench.depth-.18),new T.MeshBasicMaterial());
  occluder.position.y=-.48;occluder.castShadow=true;room.add(occluder);
  const tmp=new T.WebGLRenderTarget(8,8),prev=renderer.getRenderTarget();
  renderer.shadowMap.needsUpdate=true;
  renderer.setRenderTarget(tmp);renderer.render(room,camera);renderer.setRenderTarget(prev);
  renderer.shadowMap.needsUpdate=true;
  room.remove(occluder);occluder.geometry.dispose();occluder.material.dispose();tmp.dispose();
}

export function interior(scene,camera,renderer,light){
  const room=new T.Scene();
  room.background=new T.Color(wallColor);
  room.environment=scene.environment;
  room.environmentRotation.copy(scene.environmentRotation);
  const groups={back:new T.Group(),front:new T.Group(),left:new T.Group(),right:new T.Group()};
  room.add(...Object.values(groups));
  architecture(room,groups,light);
  const garden=buildGarden(groups.back);
  const furniture=furnishHome(groups);
  const lamp=new T.PointLight(0xffb36a,0,10,1.85);
  lamp.position.fromArray(furniture.lamp);
  const sky=new T.HemisphereLight(0xfff8e8,0xe8b485,1);
  const sun=new T.DirectionalLight(0xffebcd,1.6);sun.position.set(-7.5,13.7,-9.3);
  room.add(lamp,sky,sun);
  bakeRoom(renderer,camera,room,sun);
  const effect=lens(renderer,scene,camera);
  const day=new T.Color(0xfff9ed),nightLight=new T.Color(0x91baff),moon=new T.Color(0x6189e4);
  const base=new T.Color(wallColor),dim=new T.Color('#1b2438');
  const lampArea=new T.Box3().setFromCenterAndSize(lamp.position,new T.Vector3(1.48,1.90,1.43));
  const pane=new T.Plane(new T.Vector3(0,0,1),6.86),at=new T.Vector3();
  function spotAt(ray){
    if(!groups.back.visible||ray.direction.z>=-.12)return null;
    if(ray.intersectsBox(lampArea))return {lamp:true};
    if(ray.intersectPlane(pane,at)&&at.x>-9.28&&at.x<1.65&&at.y>.02&&at.y<7.15)return {window:true};
    return null;
  }
  function update(time,quiet,night,distance,view,visiting){
    groups.back.visible=view.z>-.25;
    groups.front.visible=view.z<.25;
    groups.right.visible=view.x<.25;
    groups.left.visible=view.x>-.25;
    garden(time,quiet,night,visiting);furniture.update(night);
    room.background.lerpColors(base,dim,night);
    lamp.intensity=.28+9.2*night;
    sky.color.lerpColors(day,nightLight,night);
    sky.intensity=1.03-.72*night;sun.color.lerpColors(day,moon,night);
    sun.intensity=2.09-1.48*night;
    room.environmentIntensity=.42-.32*night;
    effect.draw(room,time,distance,night,quiet);
  }
  return {update,spotAt,room,dispose(){sun.shadow.dispose();effect.dispose()}};
}
