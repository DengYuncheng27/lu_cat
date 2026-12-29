import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

const floor=-1.68, tau=Math.PI*2;
const v=(x,y,z)=>new T.Vector3(x,y,z);
const oak='#ca9864',dark='#73432b',walnut='#985d36',milk='#f6e7cd',sage='#7a8974',clay='#b96040';
const covers=['#345558','#c5a06b','#ecdcba','#b15538','#6b7361','#745445','#abb5a6','#cc8953'];

function canvasMap(w,h,paint){
  const canvas=document.createElement('canvas');
  canvas.width=w;canvas.height=h;
  paint(canvas.getContext('2d'),w,h);
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;
  return map;
}

// A few continuous, slightly wandering growth lines give end rails and
// long boards distinct cuts. Everything uses a fixed seed across visits.
function timber(random){
  return canvasMap(512,256,(g,w,h)=>{
    g.fillStyle='#f2efea';g.fillRect(0,0,w,h);
    for(let i=0;i<620;i++){
      const y=random()*h,k=random()*4,dy=2*Math.sin(y*.05);
      g.beginPath();
      for(let x=0;x<=w;x+=8){
        const bend=Math.exp(-((x-350)**2/7800+(y-58)**2/270))*7;
        g.lineTo(x,y+Math.sin(8*x/w+.042*y)*dy+Math.sin(.065*x+k)*.47+bend);
      }
      g.lineWidth=.3+random()**4*3.5;
      g.strokeStyle=random()<.58?'#76432725':'#fffaf257';
      g.stroke();
    }
  });
}

function weave(random){
  return canvasMap(256,256,(g,w,h)=>{
    g.fillStyle='#fbf6ef';g.fillRect(0,0,w,h);
    for(let i=0;i<w;i+=2){
      g.fillStyle='rgba(91,63,41,'+(.05+random()*.12)+')';g.fillRect(i,0,1,h);
      g.fillStyle='rgba(91,63,41,'+(.04+random()*.10)+')';g.fillRect(0,i,w,1);
    }
    for(let i=0;i<3800;i++){
      g.fillStyle=i%2?'#69492b18':'#fff9e86a';
      g.fillRect(random()*w,random()*h,3,1);
    }
  });
}

// Build in local coordinates, then keep only one static draw per material
// per wall, so orbiting can hide a whole side without hiding other props.
function finish(root,wall){
  root.updateMatrixWorld(true);
  const batches=new Map();
  root.traverse(o=>{
    if(!o.isMesh)return;
    const g=o.geometry;
    g.applyMatrix4(o.matrixWorld);
    const {position,uv}=g.attributes;
    // Rounded boards come unindexed. Keep the indices on curved surfaces
    // so batching doesn't expand every stitched edge into six vertices.
    if(!g.index)g.setIndex(Array.from({length:position.count},(_,i)=>i));
    const {tint,alpha,vertical}=o.userData;
    const stride=o.material.transparent?4:3;
    const color=new Float32Array(position.count*stride);
    for(let i=0;i<position.count;i++){
      tint.toArray(color,i*stride);
      if(stride===4)color[i*stride+3]=alpha;
      if(vertical)uv.setXY(i,uv.getY(i),uv.getX(i));
    }
    g.setAttribute('color',new T.BufferAttribute(color,stride));
    if(!batches.has(o.material))batches.set(o.material,[]);
    batches.get(o.material).push(g);
  });
  for(const [mat,items] of batches){
    const mesh=new T.Mesh(mergeGeometries(items),mat);
    mesh.name='Household · '+mat.name;
    mesh.castShadow=mesh.receiveShadow=mat.isMeshStandardMaterial===true;
    wall.add(mesh);
  }
}

function mountainPrint(g,w,h,random){
  const sky=g.createLinearGradient(0,0,0,h);
  sky.addColorStop(0,'#e4d5b6');sky.addColorStop(.55,'#f8e8c6');sky.addColorStop(1,'#8caba0');
  g.fillStyle=sky;g.fillRect(0,0,w,h);
  g.fillStyle='#d47443';g.beginPath();g.arc(249,159,68,0,tau);g.fill();
  for(const [color,curve] of [
    ['#b6b99f',[0,183,75,192,120,263,238,250,355,226,410,257]],
    ['#799084',[0,259,91,261,175,300,253,249,365,176,407,194]],
    ['#405d57',[0,222,82,196,127,316,211,305,294,322,400,307]]
  ]){
    g.fillStyle=color;g.beginPath();g.moveTo(0,337);g.lineTo(0,curve[1]);
    g.bezierCurveTo(...curve.slice(2,8));g.quadraticCurveTo(...curve.slice(8));g.lineTo(w,337);g.fill();
  }
  for(let i=0;i<120;i++){
    const y=339+random()*170;
    g.fillStyle=i%2?'#fff8d999':'#36554a55';g.fillRect(random()*w,y,8+random()*64,1+random());
    if(i%3===0){g.fillStyle='#efd8a4';g.fillRect(218+random()*36,y,16+random()*34,2)}
  }
  g.fillStyle='#223e36';
  for(const [x,y,s] of [[10,281,1.1],[44,336,.82],[92,375,.8],[133,429,.53],[169,448,.57]]){
    g.save();g.translate(x,y);g.scale(s,s);g.fillRect(-2,0,4,285);
    for(let i=0;i<12;i++){
      g.beginPath();g.moveTo(0,12*i);g.lineTo(14+i*3,34+15*i);
      g.lineTo(0,23+15*i);g.lineTo(-14-i*3,34+15*i);g.fill();
    }
    g.restore();
  }
  g.beginPath();g.moveTo(0,403);g.quadraticCurveTo(135,425,246,520);g.lineTo(0,h);g.fill();
}

function sleepingCat(g,w,h){
  g.fillStyle='#294e45';g.fillRect(0,0,w,h);
  g.fillStyle='#e0ab61';g.beginPath();g.arc(112,98,58,0,tau);g.fill();
  g.fillStyle='#557765';g.beginPath();g.moveTo(0,418);
  g.bezierCurveTo(35,292,142,377,400,126);g.lineTo(w,h);g.lineTo(0,h);g.fill();
  const shape=(color,d)=>{
    g.fillStyle=color;g.fill(new Path2D(d));
  };
  const ginger='#df914a',rust='#a04e2c',cream='#f8dec0';
  shape(ginger,'M66 369C66 164 358 124 359 336C359 419 258 454 136 421Z');
  shape(rust,'M225 197Q247 203 260 231L256 197Q240 194 225 197M281 207Q293 219 302 244L302 218Z');
  shape(cream,'M95 404Q135 359 199 373Q243 369 276 391Q167 439 95 404');
  shape(ginger,'M60 317L57 224L106 255Q133 246 163 255L216 224L208 315Q210 379 135 380Q59 377 60 317');
  shape(rust,'M101 258L123 282L119 254M133 251L147 281L156 251M66 240L71 275L88 263M205 240L180 264L201 276');
  shape(cream,'M61 328Q104 341 132 315Q166 342 208 328Q197 380 135 380Q75 380 61 328');
  g.fillStyle='#4c3029';g.beginPath();g.ellipse(134,334,10,6,0,0,tau);g.fill();
  g.strokeStyle='#4c3029';g.lineCap='round';g.lineWidth=5;
  g.stroke(new Path2D('M88 311Q100 322 112 311M157 311Q169 322 181 311'));
  g.strokeStyle=ginger;g.lineWidth=32;g.stroke(new Path2D('M336 355Q321 431 175 419'));
  g.strokeStyle=rust;g.lineWidth=8;g.stroke(new Path2D('M242 405L244 429M268 400L274 423M297 391L305 409'));
}

function print(random,draw){
  return canvasMap(400,520,(g,w,h)=>{
    draw(g,w,h,random);
    for(let i=0;i<28000;i++){
      g.fillStyle=i%2?'#f3dbbc34':'#6946321e';g.fillRect(random()*w,random()*h,1.5,1.5);
    }
  });
}

export function furnishHome({back,left,right,front}){
  let seed=88235;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const surface=(name,map=null,extra={})=>new T.MeshStandardMaterial({
    name,map,vertexColors:true,roughness:.8,...extra
  });
  const plain=surface('ceramic',null,{roughness:.55});
  const wood=surface('oak',timber(random));
  const cloth=surface('cotton',weave(random));
  const rice=surface('lampshade',cloth.map,{side:T.DoubleSide,emissive:'#ffad57'});
  const leaf=surface('leaf',canvasMap(128,256,(g,w,h)=>{
    const tint=g.createLinearGradient(0,0,w,0);
    for(const [t,c] of [[0,'#e4dabb'],[.48,'#e1e6ca'],[.52,'#c1c2af'],[1,'#fbf8df']])tint.addColorStop(t,c);
    g.fillStyle=tint;g.fillRect(0,0,w,h);
    g.fillStyle='#f7e4b6b8';g.fillRect(63,0,2,h);
    for(let i=1;i<10;i++)for(const x of [0,w]){
      const y=i*26;
      g.strokeStyle='#fffbce8c';g.beginPath();g.moveTo(64,y);
      g.quadraticCurveTo(x,y-32,x,y-65);g.stroke();
    }
  }),{side:T.DoubleSide,roughness:.65});
  const shadow=new T.MeshBasicMaterial({name:'contact',transparent:true,depthWrite:false,
    vertexColors:true,map:canvasMap(96,96,g=>{
      const falloff=g.createRadialGradient(48,48,0,48,48,48);
      for(const [r,a] of [[0,1],[.43,.81],[.68,.35],[.86,.07],[1,0]])falloff.addColorStop(r,'rgba(255,255,255,'+a+')');
      g.fillStyle=falloff;g.fillRect(0,0,96,96);
    })
  });
  const lamp=[3.49,2.31,-5.90];
  const group=(p,x=0,y=0,z=0,angle=0)=>{
    const o=new T.Group();
    o.position.set(x,y,z);o.rotation.y=angle;p.add(o);
    return o;
  };
  function part(p,geo,x,y,z,c,m=plain,alpha=1){
    const o=new T.Mesh(geo,m);
    o.position.set(x,y,z);o.userData={tint:new T.Color(c),alpha};
    p.add(o);
    return o;
  }
  function box(p,x,y,z,w,h,d,c,m=plain,r=0){
    const shape=r?new RoundedBoxGeometry(w,h,d,1,Math.min(r,w*.48,h*.48,d*.48)):new T.BoxGeometry(w,h,d);
    const o=part(p,shape,x,y,z,c,m);
    o.userData.vertical=m===wood&&h>w*1.1;
    return o;
  }
  const oval=(p,x,y,z,sx,sy,sz,c,m=plain)=>{
    const o=part(p,new T.SphereGeometry(1,18,10),x,y,z,c,m);
    o.scale.set(sx,sy,sz);return o;
  };
  function cone(p,x,y,z,top,base,h,c,m=plain,n=24){
    const o=part(p,new T.CylinderGeometry(top,base,h,n),x,y,z,c,m);
    o.userData.vertical=m===wood&&h>top+base;
    return o;
  }
  const ring=(p,x,y,z,r,t,c,m=plain,n=40)=>{
    const o=part(p,new T.TorusGeometry(r,t,6,n),x,y,z,c,m);
    o.rotation.x=Math.PI/2;return o;
  };
  function rail(p,a,b,r,c,m=wood,r2=r){
    const A=v(...a),B=v(...b),mid=A.clone().lerp(B,.5);
    const o=cone(p,...mid.toArray(),r2,r,A.distanceTo(B),c,m,12);
    o.quaternion.setFromUnitVectors(v(0,1,0),B.sub(A).normalize());
    return o;
  }
  function shade(p,x,y,z,w,d,alpha=.42){
    const o=part(p,new T.PlaneGeometry(w,d),x,y+.006,z,'#371e11',shadow,alpha);
    o.rotation.x=-Math.PI/2;
  }
  function panelShadow(p,x,y,z,w,h,alpha=.25){
    part(p,new T.PlaneGeometry(w,h),x,y,z,'#452514',shadow,alpha);
  }
  function pot(p,x,y,z,profile,c){
    const path=profile.map(([r,h])=>new T.Vector2(r,h));
    return part(p,new T.LatheGeometry(path,32),x,y,z,c,plain);
  }
  function library(p,x,y,z,count,unit,tilt=0){
    const width=count*unit;
    shade(p,x+width/2,y,z,width*1.45,1.5);
    for(let i=0;i<count;i++){
      const w=unit*(.80+random()*.17),h=.78+random()*.49,d=.76+random()*.25;
      const b=group(p,x+(i+.5)*unit,y,z+random()*.10);
      b.rotation.z=-tilt;
      b.position.y+=w*.5*Math.sin(tilt);
      const c=covers[(i+Math.floor(random()*3))%covers.length];
      box(b,0,h/2,0,w,h,d,c,plain,.022);
      box(b,0,h-.008,-.012,w*.77,.018,d-.047,'#e8d8b9');
      for(const dy of i%2?[.10,.135,h-.093]:[.15,h-.09]){
        box(b,0,dy,d/2+.002,w*.9,.012,.006,'#efc78a');
      }
      if(i%3===1)box(b,0,h*.64,d/2+.002,w*.62,h*.28,.007,milk);
      if(i%3!==1)for(let j=0;j<3;j++)box(b,0,h*.58+j*.065,d/2+.002,w*(.47-.08*j),.021,.006,'#ead9b9');
    }
  }
  function stack(p,x,y,z,n=3){
    shade(p,x,y,z,1.86,1.50);
    for(let i=0;i<n;i++){
      const b=group(p,x,y+i*.165,z,(random()-.5)*.29);
      const w=1.27-.062*i,c=[clay,'#355a56','#ceb076'][i%3];
      box(b,0,.082,0,w-.04,.14,.84,'#eddec0');
      for(const h of [.01,.155])box(b,0,h,0,w,.02,.88,c);
      box(b,-w*.49,.082,0,.04,.154,.88,c);
    }
  }
  function artwork(p,x,y,z,w,h,draw){
    const frame=group(p,x,y,z);
    panelShadow(frame,.045,-.08,-.024,w*1.40,h*1.40,.44);
    box(frame,0,0,.025,w,h,.06,'#f4ead4');
    for(const k of [-1,1]){
      box(frame,k*w*.5,0,.05,.070,h+.07,.12,dark,wood,.01);
      box(frame,0,k*h*.5,.05,w,.070,.12,dark,wood,.01);
    }
    part(frame,new T.PlaneGeometry(w-.45,h-.50),0,.039,.058,'#ffffff',surface('woodcut',print(random,draw)));
  }

  function light(p){
    const g=group(p,lamp[0],2.44,lamp[2]);
    shade(g,0,0,0,1.43,1.24,.57);
    const celadon='#73897a',brass='#bb8942';
    pot(g,0,0,0,[[.001,0],[.28,0],[.31,.06],[.31,.10],[.39,.26],[.4,.4],[.37,.53],[.27,.66],[.13,.73],[.12,.87],[.001,.87]],celadon);
    for(const h of [.11,.14])ring(g,0,h,0,.32+(h-.11)*.52,.01,'#d3c496');
    cone(g,0,1.19,0,.053,.053,.75,brass);
    cone(g,0,.87,0,.15,.15,.045,brass);
    const shadeY=lamp[1]-floor-2.44;
    const positions=[],uv=[],faces=[],sides=112;
    for(let i=0;i<=sides;i++){
      const a=tau*i/sides;
      for(let j=0;j<=1;j++){
        const r=.81-.38*j+(i%2)*.046;
        positions.push(Math.cos(a)*r,j*.94-.47,Math.sin(a)*r);
        uv.push(i/sides,j);
      }
      const n=i*2;
      if(i<sides)faces.push(n,n+1,n+2,n+2,n+1,n+3);
    }
    const shadeShape=new T.BufferGeometry();
    shadeShape.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    shadeShape.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    shadeShape.setIndex(faces);
    const pleats=shadeShape.toNonIndexed();pleats.computeVertexNormals();
    part(g,pleats,0,shadeY,0,'#fff2d5',rice);
    ring(g,0,shadeY-.47,0,.833,.023,'#e6bb7c',cloth);
    ring(g,0,shadeY+.47,0,.453,.019,'#e6bb7c',cloth);
    oval(g,0,shadeY-.05,0,.25,.32,.25,'#fff3cb',rice);
    rail(g,[.14,shadeY,0],[.14,shadeY-.73,0],.008,brass,plain);
    oval(g,.14,shadeY-.73,0,.035,.047,.035,brass);
  }

  function plant(p,x,y,z,s,depth=1){
    const g=group(p,x,y,z);
    g.scale.set(s,s,s*depth);
    shade(g,0,0,0,1.74,1.40,.51);
    const glaze='#bd7752';
    pot(g,0,0,0,[[.01,0],[.37,0],[.40,.06],[.5,.68],[.51,.83],[.47,.83],[.45,.69]],glaze);
    ring(g,0,.82,0,.50,.041,glaze);
    ring(g,0,.69,0,.50,.016,'#e2a47a');
    cone(g,0,.74,0,.48,.47,.025,'#392d22');
    const stalk='#69603a';
    const branches=[[[0,.73,0],[.10,3.20,-.09]],[[.026,1.38,-.025],[-.43,2.17,.11]],[[.046,1.8,-.046],[.46,2.61,.01]]];
    for(const [start,end] of branches)rail(g,start,end,.035,stalk,plain,.010);
    for(let i=0;i<29;i++){
      const branch=i<16?0:(i<23?1:2);
      const [base,tip]=branches[branch];
      const a=i*2.4+.37+(branch ? .86 : 0);
      const t=.09+(branch ? ((i-16)%7)*.148 : i/16*.96);
      const reach=branch ? .27 : .39+random()*.35-t*t*.24;
      const origin=v(...base).lerp(v(...tip),t);
      const out=v(Math.cos(a),0,Math.sin(a));
      const cross=v(-out.z,0,out.x);
      const start=origin.clone().addScaledVector(out,reach*.60);
      start.y+=.24;
      rail(g,origin.toArray(),start.toArray(),.016,stalk,plain,.010);
      const len=(branch ? .64 : .78)+random()*.21-.23*t,wide=.24+random()*.10-.055*t*t;
      const pos=[],uv=[],faces=[];
      for(let j=0;j<=9;j++){
        const u=j/9,bend=Math.sin(Math.PI*u),w=wide*bend**.73;
        const c=start.clone().addScaledVector(out,u*len);
        c.y+=u*(.84*t-.38+.16*Math.sin(a*3))+.17*bend;
        for(const k of [-1,0,1]){
          const q=c.clone().addScaledVector(cross,k*w);
          q.y+=(.23*Math.sin(a*6)*k-.24*Math.abs(k))*w;
          pos.push(...q.toArray());uv.push(.5+.5*k,u);
        }
        if(j<9)for(let h=0;h<2;h++){
          const n=3*j+h;faces.push(n,n+1,n+3,n+1,n+4,n+3);
        }
      }
      const shape=new T.BufferGeometry();
      shape.setAttribute('position',new T.Float32BufferAttribute(pos,3));
      shape.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
      shape.setIndex(faces);shape.computeVertexNormals();
      part(g,shape,0,0,0,['#475e3a','#39553a','#5c7244','#798c50','#5b7746'][i%5],leaf);
    }
  }

  function cabinet(p){
    const g=group(p,5.95,0,-5.93);
    shade(g,0,0,0,10.0,3.45,.41);
    for(const x of [-3.17,3.17])for(const z of [-.56,.56]){
      cone(g,x,.22,z,.105,.077,.44,dark,wood);
      shade(g,x,0,z,.69,.50,.57);
    }
    box(g,0,1.39,-.74,6.88,1.88,.08,'#603a25',wood);
    for(const x of [-3.38,-.90,1.16,3.38])box(g,x,1.4,0,.115,1.90,1.55,walnut,wood,.018);
    for(const y of [.45,2.37])box(g,0,y,0,6.98,.14,1.62,'#b47747',wood,.024);
    box(g,-2.14,.534,0,2.34,.028,1.50,dark,wood);
    library(g,-3.24,.55,.035,7,.162);
    library(g,-1.611,.55,.08,2,.18,.26);
    box(g,.13,1.41,.60,1.91,1.73,.19,dark,wood,.018);
    for(let i=0;i<24;i++)box(g,-.778+i*.079,1.41,.723,.050,1.72,.08,'#c98957',wood,.009);
    for(const y of [.963,1.85]){
      box(g,2.27,y,.677,2.07,.847,.144,'#bd7e4c',wood,.018);
      panelShadow(g,2.27,y-.016,.75,1.05,.20,.35);
      for(const x of [1.99,2.55])rail(g,[x,y,.748],[x,y,.831],.022,dark);
      box(g,2.27,y,.84,.74,.075,.083,'#735136',wood,.026);
    }
    stack(g,-.64,2.44,.14);
    shade(g,-.56,2.94,.12,.78,.57,.42);
    pot(g,-.56,2.94,.12,[[0,0],[.17,0],[.2,.05],[.245,.32],[.22,.32],[.19,.22]],milk);
    cone(g,-.56,3.21,.12,.22,.22,.02,'#674223');
    const handle=ring(g,-.32,3.12,.12,.104,.03,milk);handle.rotation.x=0;
    plant(p,8.24,2.44,-5.84,1.02,.79);
    light(p);
    artwork(p,5.80,5.03,-6.92,2.73,3.44,mountainPrint);
  }

  // A full seam on the cushion keeps its silhouette soft even from behind.
  function pad(p,x,y,z,w,h,d,c,cord,m=cloth){
    const o=group(p,x,y,z);
    const curve=x=>Math.sign(x)*Math.pow(Math.abs(x),.45);
    const shape=new T.SphereGeometry(1,32,20),a=shape.attributes.position;
    for(let i=0;i<a.count;i++){
      const cx=curve(a.getX(i)),cy=curve(a.getY(i)),cz=curve(a.getZ(i));
      a.setXYZ(i,w*.5*cx,h*.5*cy,d*.5*cz);
      shape.attributes.uv.setXY(i,.5+.45*cx,.5+.41*cz+cy*.085);
    }
    shape.computeVertexNormals();
    part(o,shape,0,0,0,c,m);
    const knots=Array.from({length:56},(_,i)=>{
      const r=i*tau/56;
      return v(w*.5*curve(Math.cos(r)),0,d*.5*curve(Math.sin(r)));
    });
    part(o,new T.TubeGeometry(new T.CatmullRomCurve3(knots,true),72,.012,5,true),0,0,0,cord,cloth);
    return o;
  }

  function armchair(p){
    const chair=group(p,-7.58,0,-1.87,.995);
    shade(chair,0,0,0,5.65,4.77,.34);
    for(const k of [-1,1]){
      const x=1.49*k;
      // Only the inner front foot rests on the raised edge of the rug.
      const rug=k===1 ? .019 : 0;
      rail(chair,[x,rug+.011,1.30],[x,2.54,.97],.099,walnut,wood,.14);
      rail(chair,[x,.014,-1.45],[x,2.57,-.92],.093,walnut,wood,.14);
      rail(chair,[x,1.30,.98],[x,1.26,-1.28],.12,walnut);
      rail(chair,[x,1.28,-.74],[x,3.79,-1.42],.11,walnut);
      box(chair,x,2.58,0,.34,.175,2.78,oak,wood,.085).rotation.x=.044;
      shade(chair,x,rug,1.30,.7,.59,.55);
      shade(chair,x,0,-1.45,.7,.59,.55);
      for(const z of [-1.07,1.12])oval(chair,x+k*.12,1.31,z,.037,.055,.055,'#58331e');
    }
    box(chair,0,1.32,0,3.04,.27,2.38,walnut,wood,.073);
    for(const h of [1.63,2.28,3.00,3.61])box(chair,0,h,-1.03-(h-1.28)*.255,3.05,.176,.10,oak,wood,.040);
    pad(chair,0,1.71,.04,2.84,.68,2.74,sage,'#667055');
    const backrest=pad(chair,0,2.91,-.92,2.83,.78,2.52,'#89957f','#707d63');
    backrest.rotation.x=1.305;
    shade(chair,-.53,2.044,-.21,2.05,1.28,.31);
    const pillow=pad(chair,-.49,2.64,-.087,1.44,.64,1.40,'#be6743','#8a442c');
    pillow.rotation.set(1.20,-.28,.13,'YXZ');
    // A woven throw drapes over the far arm, then spills down in folds.
    const hem=new T.CatmullRomCurve3([
      [1.075,1.885],[1.26,2.30],[1.35,2.674],[1.61,2.682],[1.75,2.48],[1.79,1.6],[1.81,.91]
    ].map(([x,y])=>v(x,y,0)));
    const pos=[],uv=[],idx=[];
    for(let j=0;j<=30;j++){
      const t=j/30,b=hem.getPointAt(t);
      for(let i=0;i<=26;i++){
        const u=i/26,a=tau*u;
        const x=b.x+.045*Math.cos(4*a+t)*t+.021*Math.sin(6*a);
        const y=b.y+.06*Math.cos(3*a-.32*t)*t**4-.047*Math.min(t,.6);
        const z=-.54+u*1.17+t*.2;
        pos.push(x,y+.036,z);uv.push(u,t);
        const n=27*j+i;
        if(j<30&&i<26)idx.push(n,n+1,n+27,n+1,n+28,n+27);
        if(j===30)rail(chair,[x,y+.044,z],[x+.021,y-.11-random()*.076,z+.007],.011,milk,cloth,.008);
      }
    }
    const fabric=new T.BufferGeometry();
    fabric.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    fabric.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    fabric.setIndex(idx);fabric.computeVertexNormals();
    const blanket=surface('striped throw',canvasMap(256,256,(g,w,h)=>{
      g.drawImage(cloth.map.image,0,0,w,h);
      for(const start of [20,223]){
        g.fillStyle='#995f3c87';g.fillRect(start,0,8,h);
        g.fillRect(start+11,0,3,h);
      }
      g.fillRect(0,233,w,3);g.fillRect(0,240,w,1);
    }),{side:T.DoubleSide});
    part(chair,fabric,0,0,0,milk,blanket);

    const table=group(p,-7.69,0,1.35);
    shade(table,0,0,0,3.8,3.5,.30);
    for(let i=0;i<3;i++){
      const x=Math.sin(i*tau/3),z=Math.cos(i*tau/3);
      rail(table,[x*.82,.014,z*.82],[x*.58,1.74,z*.58],.068,walnut,wood,.108);
      shade(table,x*.82,0,z*.82,.58,.55,.52);
    }
    cone(table,0,1.72,0,1.09,1.046,.124,oak,wood,48);
    stack(table,0,1.782,0,2);
    plant(p,-8.20,0,4.17,1.22);
  }

  function tower(p){
    const g=group(p,8.13,0,1.11,-1.40);
    shade(g,0,0,0,5.41,3.60,.43);
    box(g,0,.12,0,3.79,.24,2.25,'#dbad7f',wood,.089);
    const rope=surface('sisal',canvasMap(256,256,(ctx,w,h)=>{
      ctx.drawImage(cloth.map.image,0,0,w,h);
      for(let y=0;y<h;y+=8){
        const shade=ctx.createLinearGradient(0,y,0,y+8);
        for(const [at,c] of [[0,'#4b280c99'],[.23,'#f0d1a34d'],[.5,'#ffe8bb44'],[1,'#64390d96']])shade.addColorStop(at,c);
        ctx.fillStyle=shade;ctx.fillRect(0,y,w,8);
        for(let x=0;x<w;x+=5){
          ctx.beginPath();ctx.moveTo(x,y+7);ctx.lineTo(x+4,y+1);ctx.strokeStyle='#894d203d';ctx.stroke();
        }
      }
    }));
    rope.map.wrapT=T.RepeatWrapping;
    function post(x,base,top,z=0){
      const h=top-base;
      const mesh=cone(g,x,base+h*.5,z,.282,.282,h,'#d4ad79',rope);
      const uv=mesh.geometry.attributes.uv;
      for(let i=0;i<uv.count;i++)uv.setY(i,uv.getY(i)*h/1.65);
      for(const y of [base+.07,top-.07])cone(g,x,y,z,.312,.312,.14,oak,wood);
      shade(g,x,base,z,1.4,1.18,.54);
    }
    // Open shell with a real cut-out, a recessed dark lining and a pillow.
    const hut=group(g,-.65,.24,0);
    const facade=new T.Shape();
    facade.moveTo(-1.06,0);facade.lineTo(1.06,0);facade.lineTo(1.06,1.82);
    facade.lineTo(-1.06,1.82);facade.closePath();
    const door=new T.Path();door.absarc(0,.89,.655,0,tau,true);facade.holes.push(door);
    const panel=new T.ExtrudeGeometry(facade,{depth:.085,bevelEnabled:false,curveSegments:24});
    const {position,uv}=panel.attributes;
    for(let i=0;i<position.count;i++)uv.setXY(i,position.getX(i)/2.12+.5,position.getY(i)/1.82);
    part(hut,panel,0,0,.838,'#ddae7b',wood);
    ring(hut,0,.89,.924,.673,.034,'#bd874f',wood).rotation.x=0;
    for(const k of [-1,1])box(hut,k*1.015,.91,-.014,.09,1.82,1.74,oak,wood);
    box(hut,0,.91,-.835,2.12,1.82,.09,'#463029',wood);
    pad(hut,0,.145,.083,1.94,.31,1.40,'#ad8060','#8d6a4f');
    box(g,-.65,2.16,0,2.30,.205,2.0,milk,cloth,.085);
    post(1.21,.24,3.35);
    post(-.83,2.262,4.85);
    box(g,1.22,3.41,0,1.67,.15,1.69,oak,wood,.072);
    pad(g,1.22,3.54,0,1.68,.20,1.71,milk,'#dacdb9');
    cone(g,-.83,4.91,0,1.16,1.125,.149,oak,wood,48);
    const nest=ring(g,-.83,5.14,0,1.02,.16,milk,cloth,48);
    nest.scale.z=1.36;
    oval(g,-.83,5.043,0,.996,.168,.996,'#d1c0aa',cloth);
    rail(g,[-.06,4.858,.65],[-.06,3.34,.65],.012,walnut);
    oval(g,-.06,3.25,.65,.18,.18,.18,clay,cloth);
  }

  function readingCorner(p){
    const g=group(p,1.17,0,5.93,Math.PI);
    shade(g,0,0,0,10.0,3.58,.35);
    for(const x of [-3.60,3.60])for(const z of [-.57,.57]){
      rail(g,[x,.012,z],[x*.95,1.52,z*.76],.084,walnut,wood,.108);
      shade(g,x,0,z,.60,.61,.46);
    }
    box(g,0,1.37,0,6.98,.26,1.21,walnut,wood,.035);
    box(g,0,1.56,0,7.83,.17,1.72,oak,wood,.053);
    for(let i=0;i<9;i++)box(g,0,.39,-.55+.138*i,7.05,.084,.105,walnut,wood,.021);
    pad(g,-1.45,1.796,0,4.49,.36,1.58,'#9aa089','#737d6d');
    shade(g,-2.47,1.972,0,1.95,.84,.36);
    const pillow=pad(g,-2.47,2.57,-.42,1.58,.61,1.36,'#d59b56','#a67944');
    pillow.rotation.set(1.206,.06,-.29,'YXZ');
    // A small walnut radio with a cane grille and a brass tuning dial.
    const radio=group(g,2.43,1.65,-.09,-.08);
    shade(radio,0,0,0,2.99,1.33,.48);
    box(radio,0,.603,0,1.91,1.167,.88,walnut,wood,.122);
    box(radio,0,.596,.446,1.73,.98,.066,'#503524',wood,.029);
    box(radio,-.292,.597,.485,1.026,.91,.032,'#d0ac77',cloth,.014);
    for(let i=0;i<28;i++)box(radio,-.79+i*.037,.595,.505,.013,.884,.012,'#946d4a');
    box(radio,.53,.824,.497,.493,.37,.048,'#364642',plain,.016);
    box(radio,.53,.821,.526,.430,.011,.004,'#cbbd94');
    for(let i=0;i<13;i++)box(radio,.32+i*.035,.873,.529,.009,i%3?.026:.056,.005,milk);
    box(radio,.59,.822,.533,.014,.264,.006,'#e79d51');
    for(const x of [.40,.68])cone(radio,x,.356,.557,.103,.117,.154,'#dfc290').rotation.x=Math.PI*.5;
    const shelf=group(g,.04,3.95,-.514);
    box(shelf,0,0,0,6.99,.13,1.032,oak,wood,.028);
    for(const x of [-2.75,2.75]){
      box(shelf,x,-.495,-.458,.089,.908,.069,walnut,wood);
      rail(shelf,[x,-.80,-.447],[x,-.072,.27],.036,walnut);
    }
    library(shelf,1.14,.069,-.05,10,.188);
    stack(shelf,-2.54,.065,0,3);
    shade(shelf,.42,.069,0,.9,.8,.42);
    pot(shelf,.42,.069,0,[[0,0],[.24,0],[.33,.19],[.30,.47],[.15,.68],[.146,1.12],[.125,1.12],[.125,.72]],clay);
    artwork(g,-.95,5.36,-1.016,1.92,2.54,sleepingCat);
    plant(p,-4.97,0,5.90,1.08,.78);
  }

  for(const [wall,decorate] of [[back,cabinet],[left,armchair],[right,tower],[front,readingCorner]]){
    const room=new T.Group();room.position.y=floor;
    decorate(room);finish(room,wall);
  }

  function update(night){rice.emissiveIntensity=.25+night*1.53}
  update(0);
  return {lamp,update};
}
