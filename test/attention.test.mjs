import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Bone,Euler,Quaternion} from 'three';
import {followBall} from '../src/attention.js';

test('the neck shares the turn and the eyes keep following when the ball crosses the paws',()=>{
  const torso=new Bone(),neck=new Bone(),head=new Bone(),earL=new Bone(),earR=new Bone();
  torso.add(neck);neck.add(head);head.add(earL,earR);
  neck.position.y=.9;head.position.z=.16;
  const track=followBall({neck,head,earL,earR});
  const ball={x:1.6,z:.96,height:0},route={yaw:0,lift:1,cycle:0};
  const play={ball,route,chasing:true,phase:'walk'};
  const orientation=new Quaternion(),angle=new Euler(0,0,0,'YXZ');
  let prev=0;
  function frame(){
    torso.rotation.y=route.yaw;
    for(const b of [neck,head,earL,earR])b.quaternion.identity();
    const look={x:0,y:0,weight:0};
    track(1/60,play,look,1);
    angle.setFromQuaternion(head.getWorldQuaternion(orientation),'YXZ');
    assert.ok(Math.abs(angle.y-prev)<.08);
    prev=angle.y;
    return look;
  }
  for(let i=0;i<76;i++)frame();
  assert.ok(angle.y>.82&&neck.rotation.y>.18&&head.rotation.y>.36);
  for(let i=1;i<=96;i++){
    const p=i/96;
    route.yaw=.68*p;route.cycle=2*p;
    ball.x=1.6-3.2*p;
    const look=frame();
    if(i===48)assert.ok(angle.x>.49&&look.x<0);
  }
  assert.ok(angle.y<-.75);
});
