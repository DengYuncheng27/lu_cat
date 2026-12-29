import * as T from 'three';

export function sequence(seed){
  return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
}

export function fabricMap(width,height,paint,repeatX=1,repeatY=1){
  const canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  paint(canvas.getContext('2d'),width,height);
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  texture.wrapS=texture.wrapT=T.RepeatWrapping;
  texture.repeat.set(repeatX,repeatY);
  texture.anisotropy=4;
  return texture;
}

// Foreground and background share the same glass, even as the cat moves.
export const windowBeam=`
  varying vec3 roomPt;
  uniform sampler2D casement;
  uniform float dusk,drift;
  uniform vec4 firefly;
  float beamAt(vec3 p){
    vec2 loc=p.xz+p.y*vec2(.69,.89);
    vec2 pane=vec2(loc.x-.68*loc.y,loc.y)/vec2(12.3,12.7)+vec2(.528,.580);
    pane.x+=.003*sin(pane.y*24.+drift)+.002*sin(pane.x*42.+drift*.69);
    return texture2D(casement,pane).r;
  }
`;

// The window casts a pattern across the rug, the seat and the wooden frame.
// Use the height of each surface so a patch breaks correctly at an edge.
export function createSunlight(){
  const random=sequence(95151);
  const light=fabricMap(1024,1024,(c,w,h)=>{
    c.fillStyle='black';c.fillRect(0,0,w,h);
    c.filter='blur(10px)';
    for(let k=0;k<4;k++)for(let j=0;j<2;j++){
      c.fillStyle='white';c.fillRect(87+218*k,48+436*j,187,401);
    }
    c.filter='blur(8px)';
    for(let i=0;i<51;i++){
      const a=random()*Math.PI*2,r=.245+.24*random();
      const x=512+w*r*Math.cos(a),y=512+h*r*Math.sin(a);
      c.fillStyle='rgba(0,0,0,.45)';
      for(let j=0;j<18;j++){
        const t=random()*6.28,span=random()*132;
        c.beginPath();c.ellipse(x+span*Math.cos(t),y+span*Math.sin(t),16+12*random(),8+8*random(),t,0,6.29);c.fill();
      }
    }
    c.filter='none';
  });
  light.wrapS=light.wrapT=T.ClampToEdgeWrapping;
  light.colorSpace=T.NoColorSpace;
  const uniforms={casement:{value:light},dusk:{value:0},drift:{value:0},firefly:{value:new T.Vector4(0,0,0,0)}};
  function receive(material){
    material.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,uniforms);
      shader.vertexShader='varying vec3 roomPt;\n'+shader.vertexShader.replace('#include <project_vertex>',
        'roomPt=(modelMatrix*vec4(transformed,1.)).xyz;\n#include <project_vertex>');
      shader.fragmentShader=windowBeam+shader.fragmentShader.replace('#include <opaque_fragment>',`
        float windowBeam=beamAt(roomPt);
        vec3 shade=mix(vec3(.47,.53,.65),vec3(.95,.91,.89),dusk);
        vec3 light=mix(vec3(1.33,1.11,.81),vec3(.07,.15,.33),dusk);
        outgoingLight*=shade+light*windowBeam;
        outgoingLight*=mix(vec3(1.),mix(vec3(.80,.90,1.10),vec3(1.32,1.04,.84),smoothstep(-3.,4.,roomPt.x)),dusk);
        #include <opaque_fragment>`);
    };
    return material;
  }
  return {receive,uniforms,update(time,night,visitor){
    const glow=uniforms.firefly.value;glow.w=0;
    if(visitor&&night>0)glow.set(visitor.x,visitor.y,visitor.z,night*(.97+.13*Math.cos(time*5.76)));
    uniforms.drift.value=time*.47;uniforms.dusk.value=night;
  },dispose(){light.dispose()}};
}
