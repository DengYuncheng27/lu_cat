import * as T from 'three';

// Render the underside of the deformed skin from cushion height. A tighter
// penumbra at the toes and a wider falloff under the body share one depth pass.
export function cushionShadow(scene,renderer,rig,mobile=false){
  const size=mobile?256:512,span=3.08,layer=4;
  const taps=mobile?3:7,step=512/size;
  const target=depth=>new T.WebGLRenderTarget(size,size,{depthBuffer:depth,format:T.RGBAFormat,type:T.UnsignedByteType});
  const heights=target(true),blurX=target(false),blurY=target(false);
  const below=new T.OrthographicCamera(-span/2,span/2,span/2,-span/2,.002,.79);
  below.position.y=-.052;below.rotation.x=Math.PI/2;below.layers.set(layer);
  for(const mesh of rig.renderMeshes){
    if(/^(Ruff|Mitten|Haunch|Plume|Mikan_Face)/.test(mesh.name))mesh.layers.enable(layer);
  }
  const depth=new T.ShaderMaterial({
    side:T.DoubleSide,
    vertexShader:`
      #include <common>
      #include <skinning_pars_vertex>
      #include <morphtarget_pars_vertex>
      varying float distanceFromSeat;
      void main(){
        #include <skinbase_vertex>
        #include <begin_vertex>
        #include <morphtarget_vertex>
        #include <skinning_vertex>
        vec4 world=modelMatrix*vec4(transformed,1.);
        distanceFromSeat=max(world.y-.007,0.);
        gl_Position=projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader:`
      varying float distanceFromSeat;
      void main(){
        vec3 amount=exp(-distanceFromSeat*vec3(30.,9.,3.5));
        amount.z*=1.-smoothstep(.4,.72,distanceFromSeat);
        gl_FragColor=vec4(amount,1.);
      }`
  });
  const blurScene=new T.Scene(),screen=new T.OrthographicCamera(-1,1,1,-1,0,1);
  const blur=new T.ShaderMaterial({
    uniforms:{field:{value:null},axis:{value:new T.Vector2()}},
    depthTest:false,depthWrite:false,
    vertexShader:'varying vec2 coord; void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:`
      varying vec2 coord;
      uniform sampler2D field;
      uniform vec2 axis;
      void main(){
        vec3 v=vec3(0.);
        for(int i=-${taps};i<=${taps};i++){
          float t=float(i);
          float w=exp(-t*t*.096*${step*step}.0)*.175*${step}.0;
          v.x+=texture2D(field,coord+axis*(1.32*t)).r*w;
          // Use the same seat samples for the paws and the softer body shadow.
          vec2 wide=texture2D(field,coord+axis*(5.85*t)).gb;
          v.y+=wide.x*w;
          v.z+=wide.y*exp(-t*t*.038*${step*step}.0)*.114*${step}.0;
        }
        gl_FragColor=vec4(v,1.);
      }`
  });
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),blur);quad.frustumCulled=false;blurScene.add(quad);
  const shade=new T.ShaderMaterial({
    uniforms:{penumbra:{value:blurY.texture}},
    transparent:true,depthWrite:false,
    vertexShader:'varying vec2 coord; void main(){coord=vec2(uv.x,1.-uv.y);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`
      varying vec2 coord;
      uniform sampler2D penumbra;
      void main(){
        vec3 a=texture2D(penumbra,coord).rgb;
        gl_FragColor=vec4(.084,.047,.035,min(.82,dot(a,vec3(.43,.34,.31))));
      }`
  });
  const patch=new T.Mesh(new T.PlaneGeometry(span,span),shade);
  patch.rotation.x=-Math.PI/2;patch.position.y=.002;patch.renderOrder=1;scene.add(patch);
  const oldColor=new T.Color();
  function update(x=0,z=0){
    below.position.x=patch.position.x=x;
    below.position.z=patch.position.z=z;
    const oldTarget=renderer.getRenderTarget(),oldBackground=scene.background;
    const oldShadow=renderer.shadowMap.enabled,oldAlpha=renderer.getClearAlpha();
    renderer.getClearColor(oldColor);
    renderer.shadowMap.enabled=false;
    scene.background=null;
    scene.overrideMaterial=depth;
    renderer.setRenderTarget(heights);renderer.setClearColor(0,1);renderer.render(scene,below);
    scene.overrideMaterial=null;scene.background=oldBackground;
    blur.uniforms.field.value=heights.texture;blur.uniforms.axis.value.set(1/size,0);
    renderer.setRenderTarget(blurX);renderer.render(blurScene,screen);
    blur.uniforms.field.value=blurX.texture;blur.uniforms.axis.value.set(0,1/size);
    renderer.setRenderTarget(blurY);renderer.render(blurScene,screen);
    renderer.setRenderTarget(oldTarget);renderer.setClearColor(oldColor,oldAlpha);
    renderer.shadowMap.enabled=oldShadow;
  }
  function dispose(){
    for(const resource of [heights,blurX,blurY,quad.geometry,blur,depth])resource.dispose();
  }
  return {update,dispose};
}
