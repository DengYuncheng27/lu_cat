import * as T from 'three';
import {softShade} from './room.js';
import {fabricMap} from './sunlight.js';
import {createYarn} from './yarn.js';
import {ballRadius} from './play.js';

// A loose end trails behind the rolling ball. Relax its length constraints on
// the cushion, where friction quickly absorbs any motion left by a bounce.
function looseEnd(scene,ball){
  const links=28,length=.031;
  const points=Array.from({length:links+1},(_,i)=>{
    const f=i/links;
    return new T.Vector3(ball.x+.61*f,.011,ball.z+.23*f+.096*Math.sin(f*7));
  });
  const old=points.map(p=>p.clone());
  const delta=new T.Vector3(),up=new T.Vector3(0,1,0),cursor=new T.Object3D();
  const thread=new T.InstancedMesh(new T.CylinderGeometry(.011,.011,1,6),
    new T.MeshStandardMaterial({color:'#ab4133',roughness:.96}),links);
  thread.frustumCulled=false;scene.add(thread);
  return function update(dt,snap){
    const a=points[0];
    if(snap){
      delta.set(ball.x-a.x,0,ball.z-a.z);
      for(let i=1;i<=links;i++)old[i].copy(points[i].add(delta));
    }
    a.set(ball.x,.082+ball.height,ball.z);
    const drag=Math.exp(-19*dt);
    for(let i=1;i<=links;i++){
      const p=points[i];
      delta.subVectors(p,old[i]);old[i].copy(p);
      p.addScaledVector(delta,drag);p.y-=21*dt*dt;
    }
    for(let j=0;j<5;j++)for(let i=1;i<=links;i++){
      const p=points[i],prev=points[i-1];delta.subVectors(p,prev);
      const amount=Math.max(0,1-length/Math.max(.00001,delta.length()));
      if(i>1)prev.addScaledVector(delta,.5*amount);
      p.addScaledVector(delta,i>1?-.5*amount:-amount);
      p.y=Math.max(.012,p.y);
    }
    for(let i=0;i<links;i++){
      delta.subVectors(points[i+1],points[i]);
      cursor.position.copy(points[i]).addScaledVector(delta,.5);
      cursor.scale.y=delta.length()+.003;
      cursor.quaternion.setFromUnitVectors(up,delta.normalize());
      cursor.updateMatrix();thread.setMatrixAt(i,cursor.matrix);
    }
    thread.instanceMatrix.needsUpdate=true;
  };
}

function destination(scene){
  const print=fabricMap(128,128,c=>{
    c.fillStyle='#fff2d4';
    for(const [x,y,w,h,a] of [[64,81,26,19,0],[31,57,9,13,-.37],[52,37,10,14,-.2],[76,37,10,14,.2],[97,57,9,13,.37]]){
      c.beginPath();c.ellipse(x,y,w,h,a,0,Math.PI*2);c.fill();
    }
    c.lineWidth=3;c.strokeStyle='#fff0cc';c.beginPath();c.arc(64,64,60,0,Math.PI*2);c.stroke();
  });
  const mark=new T.Mesh(new T.PlaneGeometry(.6,.6),new T.MeshBasicMaterial({
    map:print,transparent:true,depthWrite:false,toneMapped:false
  }));
  scene.add(mark);
  mark.rotation.x=-Math.PI/2;
  return (state,camera)=>{
    mark.visible=state.marker>0;
    if(!mark.visible)return;
    const pulse=Math.sin((state.route.time+state.age)*2.15);
    mark.position.set(state.destination,.023,.05);
    mark.material.opacity=state.marker*(.82+.14*pulse);
    mark.scale.setScalar(.91+.056*pulse);
    mark.scale.y*=Math.min(2.2,camera.position.distanceTo(mark.position)/camera.position.y);
  };
}

export function createToy(scene,state,quiet){
  const {ball}=state;
  const yarn=createYarn(ballRadius),marker=destination(scene);
  scene.add(yarn);
  const shade=softShade(scene,ball.x,.004,ball.z,.69,.60,.60);
  const trail=looseEnd(scene,ball);
  const axis=new T.Vector3(),bounds=new T.Sphere(yarn.position,ballRadius*1.1);
  yarn.position.set(ball.x,ballRadius,ball.z);
  function update(dt,camera){
    axis.set(ball.z-yarn.position.z,0,yarn.position.x-ball.x);
    const step=axis.length();
    if(step&&!quiet)yarn.rotateOnWorldAxis(axis.normalize(),step/ballRadius);
    yarn.position.set(ball.x,ballRadius+ball.height-.007,ball.z);
    shade.position.set(ball.x,.004,ball.z);
    shade.material.opacity=.63/(1+6*ball.height);
    shade.scale.setScalar(1+1.45*ball.height);
    trail(dt,quiet);marker(state,camera);
  }
  return {update,bounds};
}
