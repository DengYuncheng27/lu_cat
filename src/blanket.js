import * as T from 'three';
import {fabricMap,sequence} from './sunlight.js';

function twill(){
  return fabricMap(512,512,c=>{
    const random=sequence(14);
    c.fillStyle='#818181';c.fillRect(0,0,512,512);
    for(let i=-1;i<=32;i++)for(let j=-1;j<=64;j++){
      const x=i*16,y=j*8;
      for(const k of [-1,1]){
        const v=154+Math.floor(35*random());
        c.lineCap='round';c.strokeStyle='#606060';c.lineWidth=6;
        c.beginPath();c.moveTo(x,y+6);c.quadraticCurveTo(x+k*5,y+3,x+k*6,y-4);c.stroke();
        c.strokeStyle='rgb('+v+','+v+','+v+')';c.lineWidth=5;c.stroke();
        c.strokeStyle='rgba(255,255,255,.40)';c.lineWidth=1.3;
        c.beginPath();c.moveTo(x+k,y+3);c.quadraticCurveTo(x+k*3,y+2,x+k*5,y-4);c.stroke();
      }
    }
  },3.25,3.3);
}

function cushion(group,light,map,color,x,y,z,w,h,d,angle){
  const pillow=new T.Group();group.add(pillow);
  pillow.position.set(x,y,z);pillow.rotation.set(-.29,angle,.23*angle);
  const edge=[],n=128,rows=34;
  const sign=(x,e)=>Math.sign(x)*Math.pow(Math.abs(x),e);
  const p=[],uv=[],faces=[];
  for(let k=0;k<=rows;k++){
    const t=k*Math.PI/rows-Math.PI/2,depth=sign(Math.sin(t),1.4),r=Math.pow(Math.max(0,Math.cos(t)),.63);
    for(let i=0;i<=n;i++){
      const a=Math.PI*2*i/n,cs=Math.cos(a),sn=Math.sin(a);
      const len=(cs**6+sn**6)**(-1/6),u=cs*len,v=sn*len;
      const corners=Math.pow(u*v*r*r,3)**2;
      const wrinkles=(.008*Math.sin(14*a+.6)+.005*Math.cos(31*a))*Math.exp(-t*t*3);
      const b=(1-wrinkles)*r,xx=w*u*b*.5,yy=h*v*b*.5;
      const crease=.038*Math.cos(21*a+2*t)*Math.exp(-((Math.abs(t)-.39)**2)/.12);
      const zz=d*.5*depth*(1-.82*corners+.022*Math.sin(a*9)*r)+.065*corners+crease*r;
      p.push(xx,yy,zz);uv.push(.5+u*b*.5,.5+v*b*.5);
      if(k===rows/2&&i<n)edge.push(new T.Vector3(xx,yy,zz));
      if(k<rows&&i<n){
        const j=k*(n+1)+i;faces.push(j,j+1,j+n+1,j+1,j+n+2,j+n+1);
      }
    }
  }
  const geo=new T.BufferGeometry();geo.setIndex(faces);
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.computeVertexNormals();
  const mat=light.receive(new T.MeshStandardMaterial({map,color,bumpMap:map,bumpScale:.004,roughness:.95}));
  mat.color.multiplyScalar(2.2);
  const mesh=new T.Mesh(geo,mat);pillow.add(mesh);
  mesh.receiveShadow=mesh.castShadow=true;
  const trim=new T.TubeGeometry(new T.CatmullRomCurve3(edge,true),184,.012,6,true);
  const cord=new T.Mesh(trim,new T.MeshStandardMaterial({color:'#dfc69d',roughness:1}));
  mesh.material.transparent=cord.material.transparent=true;
  pillow.add(cord);return pillow;
}

function knitThrow(parent,light,strands){
  const W=100,H=108;
  const p=[],uv=[],color=[],indices=[];
  const leaf=new T.Color('#5b7970').multiplyScalar(2.15);
  const oat=new T.Color('#f1dcb6').multiplyScalar(2.18),gold=new T.Color('#c28a4e').multiplyScalar(2.1);
  function drape(s,t){
    const x=2.22+1.84*s+.068*Math.sin(t*6.2+s*4)+.17*t;
    const fold=Math.sin(s*25+.45*Math.sin(t*7))*.039+.027*Math.cos(s*41+.73*t)+.008*Math.sin(s*84-t*4);
    const along=1.39+1.74*t+.067*Math.sin(s*11)*Math.pow(t,3);
    const radius=.237+.79*fold;
    const a=Math.min(Math.PI/2,Math.max(0,(along-1.825)/.228));
    const v=Math.max(0,along-1.825-Math.PI*.114);
    const y=T.MathUtils.lerp(.012,-.143+radius*Math.cos(a)-v+.009*Math.cos(18*t+5*s),
      T.MathUtils.smoothstep(t,0,.19));
    const z=Math.min(1.825,along)+radius*Math.sin(a)+.038*v*v+.034*v*Math.cos(s*27-v);
    return new T.Vector3(x,y,z);
  }
  for(let j=0;j<=H;j++)for(let i=0;i<=W;i++){
    const s=i/W,t=j/H,point=drape(s,t);
    p.push(...point.toArray());uv.push(s,t);
    const tint=i<2||i>W-2||j<2||[82,83,90,91,100,101,107,108].includes(j)?oat:
      j>85&&j<89?gold:leaf;
    color.push(tint.r,tint.g,tint.b);
    if(i<W&&j<H){const a=j*(W+1)+i;indices.push(a,a+W+1,a+1,a+1,a+W+1,a+W+2)}
  }
  const g=new T.BufferGeometry();g.setIndex(indices);
  g.setAttribute('position',new T.Float32BufferAttribute(p,3));
  g.setAttribute('color',new T.Float32BufferAttribute(color,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.computeVertexNormals();
  const mat=light.receive(new T.MeshStandardMaterial({vertexColors:true,map:strands,bumpMap:strands,bumpScale:.009,roughness:.95,side:T.DoubleSide}));
  const blanket=new T.Mesh(g,mat);blanket.receiveShadow=true;parent.add(blanket);
  const yarn=new T.InstancedMesh(new T.CylinderGeometry(.012,.008,1,5),new T.MeshStandardMaterial({color:'#d7c2a1'}),108);
  const point=new T.Object3D(),random=sequence(812);
  for(let i=0;i<yarn.count;i++){
    point.position.copy(drape(i/(yarn.count-1),1));
    point.scale.y=.104+random()*.127;
    point.rotation.set(random()*.27-.39,0,(random()-.5)*.51);
    point.position.y-=point.scale.y*.464;point.position.z+=.013;
    point.updateMatrix();yarn.setMatrixAt(i,point.matrix);
  }
  parent.add(yarn);
}

export function softGoods(seat,light){
  const wool=twill();
  const back=cushion(seat,light,wool,'#466555',-3.32,.591,-1.48,1.84,1.4,.79,-.20);
  const small=cushion(seat,light,wool,'#b8663d',-3.83,.39,-.96,1.09,.97,.63,.37);
  knitThrow(seat,light,wool);
  return (x,view)=>{
    // Keep the camera side of the cat clear when looking over her shoulder.
    const lateral=Math.abs((-3.4-x)*view.z+1.16*view.x);
    const height=view.y*Math.hypot(3.4+x,1.16);
    const smooth=T.MathUtils.smoothstep;
    const opacity=1-smooth(-view.z,.03,.28)*(1-smooth(lateral,.99,1.53))*(1-smooth(height,.65,1.30));
    for(const group of [back,small]){
      group.visible=opacity>.01;
      for(const m of group.children)m.material.opacity=opacity;
    }
    return opacity;
  };
}
