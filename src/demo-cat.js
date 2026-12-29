import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

// 芝麻 is built in bind space, in metres. A single bone palette drives both
// the visible animal and the raycast surfaces used by the interaction rig.
export function createDemoCat(){
  const model=new T.Group(),bones={},origins={},indices={},joints=[];
  const point=p=>new T.Vector3(...p);
  function bone(name,parent,xyz){
    const b=new T.Bone();
    b.name=name;
    b.position.copy(point(xyz));
    if(parent)b.position.sub(origins[parent]);
    origins[name]=point(xyz);
    if(parent)bones[parent].add(b);
    indices[name]=joints.length;
    joints.push(b);
    bones[name]=b;
  }
  const sides=[['L',1],['R',-1]];
  const knots=[[.056,.064,-.227],[.115,.042,-.234],[.169,.032,-.197],
    [.185,.030,-.126],[.176,.030,-.065],[.151,.030,-.011],[.125,.030,.027],
    [.113,.031,.056],[.118,.033,.093],[.144,.043,.117]];
  const tailBones=knots.map((_,i)=>'tail'+i);
  bone('spine',null,[.04,.083,-.09]);
  bone('chest','spine',[0,.087,-.019]);
  bone('neck','chest',[0,.115,.007]);
  bone('head','neck',[0,.156,.036]);
  bone('jaw','head',[0,.124,.081]);
  const targets={
    body:[.051,.173,-.092],forehead:[0,.201,.111],nose:[0,.142,.145],
    chin:[0,.105,.122],cheekL:[.073,.143,.101],cheekR:[-.073,.143,.101]
  };
  for(const [s,k] of sides){
    bone('ear'+s,'head',[k*.058,.206,.036]);
    bone('eye'+s,'head',[k*.037,.166,.100]);
    bone('foreLower'+s,'chest',[k*.045,.048,-.008]);
    bone('pastern'+s,'foreLower'+s,[k*.046,.029,.060]);
    const paw=[k*.047,.024,.084];
    bone('paw'+s,'pastern'+s,paw);
    targets['paw'+s]=[paw[0],.041,.097];
    for(let i=0;i<4;i++)bone('toe'+(i+1)+s,'paw'+s,[paw[0]+.012*(i-1.5),.018,.097]);
    bone('hindLower'+s,'spine',[.063+k*.060,.063,-.139]);
    bone('hindPaw'+s,'hindLower'+s,[.048+k*.073,.028,-.066]);
  }
  knots.forEach((p,i)=>bone(tailBones[i],i?tailBones[i-1]:'spine',p));
  bones.spine.updateMatrixWorld(true);
  const skeleton=new T.Skeleton(joints);

  const coal=new T.Color('#373949'),milk=new T.Color('#fff6e4');
  const coat=new T.MeshPhysicalMaterial({vertexColors:true,roughness:.91,sheen:.42,sheenColor:0xd4c1b2});
  const matte=color=>new T.MeshStandardMaterial({color,roughness:.78});
  const ivory=matte('#fff6e4'),dark=matte('#373949'),pink=matte('#e99a99');
  const ink=new T.MeshBasicMaterial({color:'#261d2b'}),thread=matte('#fff5db');
  function skin(geometry,material,name,binding,part){
    const positions=geometry.attributes.position;
    const index=new Uint16Array(positions.count*4),weights=new Float32Array(index.length);
    const constant=typeof binding==='string';
    for(let i=0;i<positions.count;i++){
      const [a,b=a,w=0]=constant?[binding]:binding(i,positions);
      index[4*i]=indices[a];index[4*i+1]=indices[b];
      weights[4*i]=1-w;weights[4*i+1]=w;
    }
    geometry.setAttribute('skinIndex',new T.Uint16BufferAttribute(index,4));
    geometry.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4));
    const mesh=new T.SkinnedMesh(geometry,material);
    mesh.name=name;
    if(part)mesh.userData.part=part;
    else if(part===null)mesh.userData.detail=true;
    mesh.bind(skeleton,new T.Matrix4());
    model.add(mesh);
    return mesh;
  }
  function oval(name,binding,part,center,size,material,shape,segments=40){
    const g=new T.SphereGeometry(1,segments,Math.round(segments*.68)),p=g.attributes.position;
    const colors=[],v=new T.Vector3();
    for(let i=0;i<p.count;i++){
      v.fromBufferAttribute(p,i);
      const tint=shape?.(v);
      if(material===coat)colors.push(tint.r,tint.g,tint.b);
      p.setXYZ(i,center[0]+v.x*size[0],center[1]+v.y*size[1],center[2]+v.z*size[2]);
    }
    if(colors.length)g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    if(shape)g.computeVertexNormals();
    return skin(g,material,name,binding,part);
  }
  const band=(a,d=.018)=>T.MathUtils.smoothstep(a,-d,d);
  const blend=(a,b,t)=>a.clone().lerp(b,t);
  oval('Ruff_body',(i,p)=>['spine','chest',T.MathUtils.smoothstep(p.getZ(i),-.128,-.008)],
    'body',[.032,.088,-.089],[.102,.092,.167],coat,v=>{
      const patch=band(.70*v.z-.59*v.y-.59+.07*Math.sin(5*v.x));
      v.x-=.34*v.z;v.y+=.06*v.z;
      return blend(coal,milk,patch);
    },90);
  oval('Ruff_bib','chest','body',[0,.085,.012],[.079,.083,.077],ivory);
  for(const [s,k] of sides){
    const leg='paw'+s,back='hindPaw'+s;
    oval('Haunch'+s,'hindLower'+s,back,[.064+k*.045,.08,-.158],[.077,.084,.097],coat,v=>
      blend(coal,milk,band(-v.y-.83+v.z*.17)),64);
    oval('Mitten_back'+s,back,back,[.046+k*.073,.022,-.058],[.041,.024,.052],ivory);
    // Follow the elbow near the chest, and the wrist under the white sock.
    // One rigid oval would pull away from the paw during a high reach.
    const forearm=(i,p)=>['foreLower'+s,'pastern'+s,T.MathUtils.smoothstep(p.getZ(i),-.008,.062)];
    oval('Ruff_arm'+s,forearm,leg,[k*.047,.037,.024],[.035,.037,.076],coat,v=>{
      v.y-=.24*v.z;
      return blend(coal,milk,band(v.z-.04+.055*Math.cos(v.x*6)));
    },56);
    oval('Mitten'+s,'paw'+s,leg,[k*.047,.023,.086],[.033,.024,.037],ivory);
    for(let i=0;i<4;i++){
      const offset=i-1.5;
      oval('Mitten_toe'+i+s,'toe'+(i+1)+s,leg,[k*.047+.013*offset,.017,.110-.003*offset**2],[.010,.014,.013],ivory,null,22);
    }
  }
  const line=new T.CatmullRomCurve3(knots.map(point));
  const tube=new T.TubeGeometry(line,108,.027,22,false),tints=[];
  const ring=(i,g=tube)=>g.attributes.uv.getX(i);
  for(let i=0;i<tube.attributes.position.count;i++){
    const t=ring(i),p=line.getPointAt(t),v=new T.Vector3().fromBufferAttribute(tube.attributes.position,i);
    const width=(1.04-.18*t)*Math.sqrt(1-T.MathUtils.smoothstep(t,.937,1)**2);
    v.sub(p).multiplyScalar(width).add(p);
    tube.attributes.position.setXYZ(i,v.x,v.y,v.z);
    const shade=blend(coal,milk,band(t-.78));
    tints.push(shade.r,shade.g,shade.b);
  }
  tube.setAttribute('color',new T.Float32BufferAttribute(tints,3));
  tube.computeVertexNormals();
  skin(tube,coat,'Plume',i=>{
    const pos=line.getUtoTmapping(ring(i))*(knots.length-1),j=Math.min(knots.length-2,Math.floor(pos));
    return [tailBones[j],tailBones[j+1],pos-j];
  });

  // The blaze and the two ink patches are painted directly on the curved face.
  oval('Mikan_Face','head','head',[0,.158,.043],[.105,.088,.087],coat,v=>{
    const {x,y,z}=v;
    const edge=.098+.84*T.MathUtils.smoothstep(.23-y,0,.85)**1.45;
    const blaze=Math.min(edge-Math.abs(x+.027*Math.sin(y*6)+.012),z+.03);
    const white=Math.max(blaze,-y-.66+.16*z);
    v.x*=1-.145*y;
    return blend(coal,milk,band(white,.04));
  },192);
  const collar=new T.TorusGeometry(.080,.007,20,84);
  collar.rotateX(Math.PI*.5);
  collar.translate(0,.087,.011);
  skin(collar,matte('#b84335'),'Collar','chest','body');
  const brass=new T.MeshStandardMaterial({color:'#f1b341',roughness:.31,metalness:.55});
  const loop=new T.TorusGeometry(.006,.0015,10,32);
  loop.translate(0,.080,.099);
  skin(loop,brass,'Loop','chest',null);
  oval('Bell','chest','body',[0,.064,.098],[.014,.014,.014],brass);
  const rim=new T.TorusGeometry(.0136,.0011,10,40);
  rim.rotateX(Math.PI*.5);rim.translate(0,.064,.098);
  skin(rim,brass,'Rim','chest',null);
  oval('Clapper','chest',null,[0,.059,.111],[.0024,.0024,.0008],ink,null,16);
  const noseMat=matte('#bc6b68');
  oval('Chin','jaw','chin',[0,.117,.111],[.034,.021,.023],ivory);
  for(const [s,k] of sides){
    const ear='ear'+s;
    function taper(v){
      const u=(v.y+1)*.5;
      v.x=v.x*(1.03-.74*u)+k*(.35*u-.13);
      v.z*=1-.48*u;
    }
    oval('Ear'+s,ear,ear,[k*.067,.223,.033],[.049,.055,.032],dark,taper,62);
    oval('Pinna'+s,ear,ear,[k*.067,.226,.047],[.036,.040,.020],pink,taper,60);
    oval('Cheek'+s,'head','head',[k*.017,.132,.118],[.028,.021,.021],ivory);
    const pad=matte('#b18879');
    for(const [x,y] of [[.024,.137],[.028,.132],[.033,.137]]){
      const z=.118+.021*Math.sqrt(1-((x-.017)/.028)**2-((y-.132)/.021)**2);
      oval('Freckle','head',null,[k*x,y,z],[.0013,.0012,.001],pad,null,10);
    }
    const mouth=new T.CatmullRomCurve3([[0,.136,.136],[0,.127,.135],[k*.008,.123,.136],[k*.017,.126,.138]].map(point));
    skin(new T.TubeGeometry(mouth,22,.00125,8),ink,'Mouth'+s,'head',null);
    const hairs=[-.9,0,.94].map(y=>{
      const curve=new T.CatmullRomCurve3([[k*.034,.133+y*.005,.134],[k*.073,.133+y*.012,.142],[k*.128,.125+y*.024,.137]].map(point));
      return new T.TubeGeometry(curve,18,.00056,5);
    });
    const cluster=mergeGeometries(hairs),rest=cluster.attributes.position,raised=rest.clone();
    for(let i=0;i<rest.count;i++){
      const u=ring(i,cluster);
      raised.setY(i,rest.getY(i)+u*u*.022);
      raised.setZ(i,rest.getZ(i)-u*.012);
    }
    cluster.morphAttributes.position=[raised];
    skin(cluster,thread,'Whiskers'+s,'head',null);
    makeEye(bones['eye'+s],s,k);
  }
  oval('Nose','head','nose',[0,.142,.138],[.011,.0066,.0065],noseMat,v=>{v.x*=1+.51*v.y});
  model.add(bones.spine);
  model.updateMatrixWorld(true);
  model.userData.rigProfile={
    targets,tailBones,length:2.1,focalAngle:32,compositionDistance:.745,
    defaultFocus:[.034,.130,-.048],sideFocus:[.035,.130,-.056],
    views:{front:[.65,.19],side:[1.54,.19],rear:[3.32,.34],overhead:[.16,1.33],face:[.14,.09]},
    nap:{rotation:{head:[.17,.04,-.10],earL:[.16,.08,-.16],earR:[.16,-.08,.16]},
      translation:{neck:[.012,-.033,.013],head:[.006,-.002,.005]}}
  };
  const nod=(name,axis,angles)=>new T.QuaternionKeyframeTrack(name+'.quaternion',[0,2,4,6,8],
    angles.flatMap(a=>new T.Quaternion().setFromAxisAngle(point(axis),a).toArray()),T.InterpolateLinear);
  const idle=new T.AnimationClip('Idle',8,[
    nod('head',[0,1,0],[.16,.21,.13,.09,.16]),
    nod('earL',[0,0,1],[0,.018,-.04,.025,0]),
    nod('tail6',[0,1,0],[0,.092,0,-.09,0])
  ]);
  return {scene:model,animations:[idle]};
}


// All eye surfaces follow the same gaze and blink controls as the main rig.
function makeEye(socket,s,k){
  const radius=.030,center=new T.Group();
  center.rotation.y=k*.14;
  socket.add(center);
  function surface(name,g,m){
    const mesh=new T.Mesh(g,m);
    mesh.name=name+s;
    mesh.userData.detail=true;
    center.add(mesh);
    return mesh;
  }
  surface('Outline',new T.SphereGeometry(radius,48,32),new T.MeshStandardMaterial({color:'#1b1823'}));
  // Subdivide the disk along the radius to lay it over the round eyeball.
  const disk=new T.RingGeometry(0,radius*.916,72,20);
  const p=disk.attributes.position;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i);
    p.setZ(i,Math.sqrt(radius**2-x*x-y*y)+.00022);
  }
  disk.computeVertexNormals();
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=256;
  const ctx=canvas.getContext('2d'),gradient=ctx.createLinearGradient(128,0,128,256);
  gradient.addColorStop(0,'#436961');gradient.addColorStop(.55,'#99bd83');gradient.addColorStop(1,'#f8db83');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,256,256);
  ctx.translate(128,128);
  for(let i=0;i<140;i++){
    ctx.rotate(Math.PI/70);
    ctx.strokeStyle=i%2?'#40552947':'#fff69a57';
    ctx.beginPath();ctx.moveTo(60+16*Math.sin(19*i),0);ctx.lineTo(119+6*Math.cos(i*3),.8);ctx.stroke();
  }
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  surface('Amber',disk,new T.MeshStandardMaterial({map:texture}));
  const pupil=new T.SphereGeometry(1,36,24);
  pupil.scale(.0128,.017,.0058);pupil.translate(0,0,.026);
  const wider=pupil.attributes.position.clone();
  for(let i=0;i<wider.count;i++)wider.setX(i,1.39*wider.getX(i));
  pupil.morphAttributes.position=[wider];
  surface('Pupil',pupil,new T.MeshStandardMaterial());
  surface('Cornea',new T.SphereGeometry(radius+.0022,48,32),new T.MeshStandardMaterial());
  for(const [x,y,r] of [[-.006,.008,.0037],[.005,-.006,.00155]]){
    const light=surface('Sparkle',new T.SphereGeometry(r,16,10),new T.MeshBasicMaterial({color:0xfffbea}));
    light.scale.z=.1;light.position.set(x,y,Math.sqrt(.0318**2-x*x-y*y));
  }
  function eyelids(closed){
    const g=new T.PlaneGeometry(1,1,46,33),p=g.attributes.position;
    for(let i=0;i<p.count;i++){
      const a=p.getX(i)*Math.PI,sign=p.getY(i)>=0?1:-1;
      const seam=(1-closed)*1.28-.012;
      const b=sign*T.MathUtils.lerp(seam,2.75,(Math.abs(p.getY(i))*33-.5)/16)-.16*closed;
      const r=.0338;
      p.setXYZ(i,r*Math.sin(a),r*Math.cos(a)*Math.sin(b),r*Math.cos(a)*Math.cos(b));
    }
    return g;
  }
  // The halves meet only at full closure. Remove the join across the opening.
  const keys=[0,.25,.5,.75,1].map(t=>{
    const g=eyelids(t),indices=g.index.array;
    g.setIndex([...indices.slice(0,16*46*6),...indices.slice(17*46*6)]);
    g.computeVertexNormals();
    return g;
  });
  const lids=keys.shift();
  for(const channel of ['position','normal'])lids.morphAttributes[channel]=keys.map(g=>g.attributes[channel]);
  const shades=[];
  for(let i=0;i<lids.attributes.uv.count;i++){
    const rim=Math.abs(lids.attributes.uv.getY(i)-.5)<.025;
    shades.push(...new T.Color(rim?'#110d18':'#454454').toArray());
  }
  lids.setAttribute('color',new T.Float32BufferAttribute(shades,3));
  surface('Lids',lids,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.85}));
}
