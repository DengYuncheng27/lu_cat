import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mountCatScene,sceneContext} from '../src/scene.js';
import {mountLightScene} from '../src/light-scene.js';

test('3D keeps the requested WebGL 2 context, with a default-attributes retry',()=>{
  const gl={isContextLost:()=>false},calls=[];
  const canvas={getContext(type,attributes){
    assert.equal(type,'webgl2');
    calls.push(attributes);return gl;
  }};
  assert.equal(sceneContext(canvas),gl);
  assert.deepEqual(calls,[{antialias:true,powerPreference:'high-performance'}]);
  assert.equal(sceneContext({getContext:(type,attrs)=>attrs.antialias?null:gl}),gl);
});

test('unavailable, denied or lost WebGL does not start the model loader',async()=>{
  for(const getContext of [()=>null,()=>{throw Error('unavailable')},()=>({isContextLost:()=>true})]){
    assert.equal(await mountCatScene({getContext}),null);
  }
});

test('light scene keeps the displayed view interactive while another image loads',async t=>{
  const pending=Promise.withResolvers(),views=[],frames=[];
  const assets={front:'front',hits:'hits',side:'side',rear:'rear',face:'face'};
  // One 4x2 silhouette per camera. Only the sleeping nose and body are marked.
  const pixels=new Uint8ClampedArray(20*4*4);
  pixels[(2*20+2)*4]=105;pixels[(0*20+2)*4]=35;
  const context={drawImage(image){frames.push(image.src)},getImageData:()=>({data:pixels})};
  const canvas={clientWidth:800,clientHeight:400,getContext:()=>context,
    getBoundingClientRect:()=>({left:10,top:20}),setAttribute(){},removeAttribute(){}};
  const globals={Image:class {
    naturalWidth=20;naturalHeight=4;
    async decode(){
      if(this.src==='side')return pending.promise;
      if(this.src==='rear')throw Error('offline');
    }
  },devicePixelRatio:1,document:{createElement:()=>({getContext:()=>context})}};
  for(const [key,value] of Object.entries(globals)){
    const original=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{value,configurable:true});
    t.after(()=>original?Object.defineProperty(globalThis,key,original):delete globalThis[key]);
  }
  const scene=await mountLightScene(canvas,assets,{onReaction(){},onCameraChange:v=>views.push(v),reduced:{matches:true}});
  t.after(()=>scene.dispose());
  assert.deepEqual(frames,['hits','front']);
  const load=scene.setView('side');
  assert.equal(scene.hit(470,100).part,'body');
  scene.setPose('nap');
  assert.equal(scene.hit(470,100).part,'nose');
  scene.pet(scene.hit(470,100),{gesture:'tap'});
  assert.equal(scene.getPose().asleep,false);
  await scene.setView('face');
  pending.resolve();await load;
  assert.equal(frames.at(-1),'face');
  await scene.setView('rear');
  assert.equal(scene.getView(),'face');
  assert.equal(views.at(-1),'face');
  assert.equal(frames.at(-1),'face');
});