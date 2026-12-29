import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {fabricMap,sequence} from './sunlight.js';

const V=(...v)=>new T.Vector3(...v);
const {sin,cos}=Math;
const phase=Math.asin(.14/.78);

// The window is fixed in the room. Ease into a figure eight relative to the
// cat, dipping to the paw at 5.5 s. A sampled path also works when seeking.
function flight(out,t,x){
  const u=t-5.5,s=T.MathUtils.smoothstep(Math.min(t,10-t),0,2);
  const arc=s*(1-s),dip=Math.exp(-5.8*u*u);
  const lift=.15*cos(2.95*u-2)+.062*sin(5.98*u-1.42)+.029*sin(12.9*u);
  const across=x-.5+.78*sin(1.62*u+phase);
  const y=1.64-.39*dip+(1-dip)*lift;
  const z=1.24+.081*sin(3.24*u)+.04*cos(4.15*u);
  return out.set(
    -2.6+(across+2.6)*s+(t<2?1.9:-2.3)*arc,
    2.1+(y-2.1)*s+3.06*arc,
    -6.6+(z+6.6)*s
  );
}

// The overlapping forewing and hindwing are painted at the same hinge.
// Fine scales, veins and the dark tips survive close-ups without extra meshes.
function wingPrint(){
  return fabricMap(384,576,c=>{
    const random=sequence(7109);
    function vein(path,width=1.8){
      c.lineWidth=width;c.strokeStyle='#89561e76';c.stroke(new Path2D(path));
    }
    function spot(x,y,r,color){
      c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();
    }
    function wing(outline,front){
      c.save();
      const edge=new Path2D(outline);
      const wash=c.createRadialGradient(5,291,18,19,299,382);
      wash.addColorStop(0,'#cf7d23');wash.addColorStop(.22,'#ffca42');
      wash.addColorStop(.63,front?'#ffe572':'#ffea97');wash.addColorStop(1,'#fff8cd');
      c.fillStyle=wash;c.fill(edge);c.clip(edge);
      if(front){
        c.fillStyle='#704021';
        c.fill(new Path2D('M 142 56 Q 219 35 282 67 L 298 55 Q 315 91 321 125 L 333 117 Q 349 165 316 254 L 386 271 V 0 H 131 Z'));
        vein('M 4 275 Q 103 131 228 111 L 203 160 L 192 206 Q 120 210 4 282 M 203 160 Q 114 184 4 275',3);
        vein('M 5 270 Q 115 115 331 15 M 175 109 Q 225 74 313 72 L 357 46 M 285 73 L 368 94 M 228 111 L 369 143 M 219 128 Q 284 148 364 195 M 203 160 L 352 237 M 192 206 L 331 280 M 66 254 Q 157 230 304 308 M 34 269 L 202 328');
        for(const [x,y,r] of [[315,51,10],[339,80,9],[346,115,7],[347,153,5]])spot(x,y,r,'#ffeba3');
        spot(213,154,11,'#925120');spot(212,154,5,'#f6c35e');
      }else{
        vein('M 5 274 Q 132 281 151 369 L 92 402 Q 49 352 5 274 M 151 369 L 268 365 M 127 383 L 268 415 M 105 394 L 226 486 M 92 402 L 175 521 M 65 357 L 112 534 M 42 339 L 52 494',2.2);
        spot(121,386,11,'#ba7b35');spot(121,386,8,'#fff7cd');
      }
      c.strokeStyle='#874c21c9';c.lineWidth=9;c.stroke(edge);
      c.strokeStyle='#fff6c283';c.lineWidth=3;c.stroke(edge);
      for(let i=0;i<3300;i++)spot(random()*384,random()*576,.5+random()*1.7,i%2?'#864f3027':'#fffce646');
      c.restore();
    }
    wing('M 4 269 Q 323 201 277 369 Q 283 404 248 447 Q 241 480 207 491 Q 177 526 132 515 Q 65 521 39 447 Q 9 370 4 269 Z',false);
    wing('M 4 277 C 70 152 197 56 315 28 C 367 12 380 68 357 169 Q 328 302 217 314 Q 134 308 4 282 Z',true);
  });
}

function butterfly(){
  const body=new T.Group(),parts=[];
  function add(geo,color){
    const rgb=new T.Color(color),count=geo.attributes.position.count;
    const colors=new Float32Array(count*3);
    for(let i=0;i<count;i++)rgb.toArray(colors,i*3);
    geo.setAttribute('color',new T.BufferAttribute(colors,3));parts.push(geo);
  }
  function bead(x,y,z,r,h,tint){
    add(new T.SphereGeometry(1,10,7).scale(r,h,r).translate(x,y,z),tint);
  }
  bead(0,-.026,0,.006,.041,'#9d5f28');
  bead(0,.007,0,.011,.023,'#754728');
  bead(0,.031,0,.008,.009,'#533122');
  for(const side of [-1,1]){
    bead(side*.005,.034,.004,.004,.005,'#291816');
    const end=V(side*.03,.084,.006);
    const hair=new T.QuadraticBezierCurve3(V(side*.004,.035,.003),V(side*.009,.071,.018),end);
    add(new T.TubeGeometry(hair,9,.00083,5),'#5e3d2a');
    bead(end.x,end.y,end.z,.0018,.0034,'#4a2e1d');
  }
  const trunk=new T.Mesh(mergeGeometries(parts),new T.MeshStandardMaterial({vertexColors:true,roughness:.82}));
  parts.forEach(p=>p.dispose());
  body.add(trunk);
  const print=wingPrint();
  const wingMaterial=new T.MeshStandardMaterial({
    map:print,emissiveMap:print,emissive:0xffffff,emissiveIntensity:.27,roughness:.8,
    side:T.DoubleSide,transparent:true,forceSinglePass:true,alphaTest:.025,depthWrite:false
  });
  const wing=new T.PlaneGeometry(.186,.279,16,18),{position,uv}=wing.attributes;
  for(let i=0;i<position.count;i++){
    const u=uv.getX(i),v=uv.getY(i);
    position.setXYZ(i,u*.186+.001,(v-.51)*.279,.012*sin(u*3.8)-.031*u*(v-.52));
  }
  wing.computeVertexNormals();
  const right=new T.Mesh(wing,wingMaterial),left=right.clone();
  left.scale.x=-1;
  body.add(left,right);
  function animate(t,dusk,velocity){
    body.scale.setScalar(1-.49*dusk);
    body.position.y=.018*dusk;
    body.rotation.set(.22+.8*Math.tanh(velocity.z)+.16*sin(t*7.7),
      .34*sin(t*3.1)+.1*velocity.y,-.89*Math.tanh(velocity.x*1.24)+.11*cos(t*5.5),'ZXY');
    const beat=38*t+.86*sin(6.4*t);
    const fold=.37+.92*sin(beat)+.083*sin(2*beat+.95);
    left.rotation.y=fold;right.rotation.y=-fold;
    right.scale.set(1-.45*dusk,1-.73*dusk,1);
    left.scale.set(-right.scale.x,right.scale.y,1);
    wingMaterial.opacity=1-.81*dusk;
  }
  return {body,animate};
}

// A fading series of glows, positioned by flight time rather than frame history.
function firefly(){
  const count=14,intensity={value:0};
  const material=new T.ShaderMaterial({
    uniforms:{intensity},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      varying vec2 coord;varying float age;
      void main(){
        age=float(gl_InstanceID)/${count}.;
        coord=uv*2.-1.;
        vec4 center=modelViewMatrix*instanceMatrix[3];
        if(age==0.)center.z+=.016;
        float size=age==0.?1.:.24-.12*age;
        gl_Position=projectionMatrix*(center+vec4(position*size,0.));
      }`,
    fragmentShader:`
      uniform float intensity;varying vec2 coord;varying float age;
      void main(){
        float r=dot(coord,coord);
        float core=exp(-r*119.);
        float halo=exp(-r*6.)*.21+exp(-r*29.)*.32;
        float glow=age==0.?halo+core:exp(-r*10.)*.136*pow(1.-age,1.6);
        gl_FragColor=vec4(mix(vec3(1.,.44,.076),vec3(1.,.94,.53),core),glow*intensity);
        #include <colorspace_fragment>
      }`
  });
  const trail=new T.InstancedMesh(new T.PlaneGeometry(.53,.53),material,count);
  trail.frustumCulled=false;trail.renderOrder=2;
  const matrix=new T.Matrix4(),offset=V();
  function animate(t,x,dusk,speed,position){
    trail.visible=dusk>.001;
    if(!trail.visible)return;
    intensity.value=dusk*(.98+.13*cos(t*5.76)+.08*sin(t*9.04));
    const step=Math.min(.015,.015/Math.max(speed,.01));
    for(let i=0;i<count;i++){
      flight(offset,t-step*i,x).sub(position);
      trail.setMatrixAt(i,matrix.makeTranslation(offset.x,offset.y,offset.z));
    }
    trail.instanceMatrix.needsUpdate=true;
  }
  return {trail,animate};
}

export function createVisitor(scene){
  const visitor=new T.Group(),{position}=visitor;
  const insect=butterfly(),light=firefly();
  visitor.name='WindowVisitor';visitor.visible=false;
  visitor.add(insect.body,light.trail);
  scene.add(visitor);
  const velocity=V(),previous=V();
  function update(t,night,x,z=0){
    visitor.visible=t>=0&&t<10;
    if(!visitor.visible)return;
    const dusk=T.MathUtils.smoothstep(night,0,1);
    flight(position,t,x);
    flight(velocity,t+.01,x).sub(flight(previous,t-.01,x)).multiplyScalar(50);
    insect.animate(t,dusk,velocity);
    light.animate(t,x,dusk,velocity.length(),position);
    position.z+=z;
  }
  return {position,update};
}
