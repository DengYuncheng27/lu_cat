import {Color,Matrix4,Quaternion,Vector3,Vector4} from 'three';

// Analytical self-occlusion follows the changing space between fingers.
// Work in the same local frame as the skinned vertex, including when the
// arm is mirrored. A finger cannot shadow its own outward facing surface.
const creases=`
uniform vec4 knuckles[15];
uniform float padLoad[5];
uniform vec3 pressAxis;
varying float foldLight,blush;
void compressPads(inout vec3 p,float nail){
  blush=0.;
  for(int i=0;i<5;i++){
    vec4 tip=knuckles[3*i+2];
    vec3 d=p-tip.xyz;
    float zone=1.-smoothstep(.84,4.75,dot(d,d)/(tip.w*tip.w));
    float touch=padLoad[i]*zone*(1.-nail);
    float front=max(dot(d,pressAxis),0.);
    // Only the soft tissue gives under pressure. Preserve the nail and
    // allow a tiny amount of lateral spread around the loaded pad.
    vec3 across=d-pressAxis*front;
    p+=touch*smoothstep(.0,.005,front)*(.047*across-.102*front*pressAxis);
    blush=max(blush,touch);
  }
}
float cavity(vec3 p, vec3 n, vec4 a, vec4 b) {
  vec3 ab=b.xyz-a.xyz;
  float u=clamp(dot(p-a.xyz,ab)/dot(ab,ab),0.,1.);
  vec3 ray=a.xyz+u*ab-p;
  float r=mix(a.w,b.w,u);
  float d=dot(ray,ray)+.06*r*r;
  float horizon=clamp((dot(n,ray)+.46*r)*inversesqrt(d),0.,1.);
  return max(r*r/d-.045,0.)*horizon;
}
float fingerShadow(vec3 p,vec3 n){
  float f=0.;
  for(int i=0;i<15;i+=3){
    f+=max(cavity(p,n,knuckles[i],knuckles[i+1]),
           cavity(p,n,knuckles[i+1],knuckles[i+2]));
  }
  return min(.53,.54*f)+.27*(1.-smoothstep(-.004,.014,p.y));
}`;

// The five distal centres and radii use the same rest coordinates as the
// skin. A contact stays attached to the pulp when the nail rolls away.
export function prepareHand(gltf,dusk){
  const root=gltf.scene,profile=root.getObjectByName('TouchRig').userData.handProfile;
  const bones={},axes={},pads={},fingers=profile.fingers;
  const visibility={value:1},contact={value:0};
  const knuckles={value:Array.from({length:15},()=>new Vector4())};
  const padLoad={value:new Float32Array(5)},pressAxis={value:new Vector3()};
  root.traverse(o=>{
    if(o.isBone)bones[o.name]=o;
    if(!o.isSkinnedMesh)return;
    o.frustumCulled=false;
    const skin=o.name==='Hand',mat=o.material;
    o.castShadow=false;
    o.receiveShadow=false;
    mat.map.anisotropy=6;
    mat.alphaToCoverage=true;
    mat.map.needsUpdate=true;
    mat.toneMapped=false;
    mat.roughness=skin?.60:.91;
    mat.envMapIntensity=skin?.40:.38;
    mat.color=new Color().setRGB(1,1,1);
    mat.bumpMap=mat.map;
    mat.bumpScale=skin?.00032:.00115;
    mat.onBeforeCompile=s=>{
      s.uniforms.reachOpacity=visibility;s.uniforms.dusk=dusk;
      s.uniforms.touchWeight=contact;
      s.fragmentShader='uniform float reachOpacity,dusk;\nuniform float touchWeight;\n'+s.fragmentShader;
      // The forearm comes from the viewer. Compress only the last few
      // centimetres of its depth range against the cushion, so the cuff
      // always exits the frame above the fabric. Keep silhouettes and
      // the fingers' relative depth intact.
      s.vertexShader=s.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
        float seatHeight=(modelMatrix*vec4(transformed,1.)).y;
        if(seatHeight<.086){
          float safeY=.006+.0064/(.166-seatHeight);
          float distanceRatio=(cameraPosition.y-safeY)/(cameraPosition.y-seatHeight);
          vec4 adjusted=projectionMatrix*vec4(mvPosition.xyz*distanceRatio,1.);
          gl_Position.z=adjusted.z*gl_Position.w/adjusted.w;
        }`);
      if(skin){
        Object.assign(s.uniforms,{knuckles,padLoad,pressAxis});
        s.vertexShader=creases+'\nattribute float _keratin;\nvarying float varnish;\n'+
            s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvarnish=_keratin;')
              .replace('#include <skinning_vertex>','#include <skinning_vertex>\nfoldLight=fingerShadow(transformed,normalize(objectNormal));\ncompressPads(transformed,varnish);');
        s.fragmentShader='varying float foldLight,blush; varying float varnish;\n'+s.fragmentShader
          .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
            roughnessFactor=mix(.59,.335,varnish);`);
      }
      s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>',`
        float lightness=dot(diffuseColor.rgb,vec3(.30,.59,.11));
        vec3 albedo=mix(vec3(lightness),diffuseColor.rgb,${skin?'.82':'.74'});
        vec3 N=normalize(normal);
        vec3 V=normalize(vViewPosition);
        float wrap=max(dot(N,normalize(vec3(-.36,.39,.84))),0.);
        float rim=pow(1.-clamp(dot(N,V),0.,1.),2.);
        vec3 bounced=albedo*(.47+.60*wrap);
        outgoingLight=mix(outgoingLight,bounced,${skin?'.54':'.51'});
        ${skin?`
          outgoingLight*=vec3(.993,.987,.992);
          outgoingLight+=vec3(.076,.038,.016)*rim;
          outgoingLight+=varnish*(.46*reflectedLight.directSpecular+.60*reflectedLight.indirectSpecular);
          outgoingLight*=1.-foldLight*vec3(.77,.95,1.);
          outgoingLight*=1.-vec3(.01,.027,.033)*touchWeight;
          outgoingLight*=1.+vec3(.041,-.052,-.066)*blush;`:`
          outgoingLight*=vec3(.915,.924,.949);
          outgoingLight+=vec3(.073,.059,.044)*rim;`}
        outgoingLight*=mix(vec3(1.),vec3(.51,.42,.41),dusk);
        if(reachOpacity<1.){
          float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
          diffuseColor.a=clamp(reachOpacity+.23*(grain-.5),0.,1.);
          if(diffuseColor.a<.005)discard;
        }
        #include <opaque_fragment>`);
    };
    mat.customProgramCacheKey=()=>skin?'hand-skin':'hand-sleeve';
    mat.needsUpdate=true;
  });
  for(const [key,v] of Object.entries(profile.axes))axes[key]=new Vector3().fromArray(v);
  root.updateMatrixWorld(true);
  for(const [key,a] of Object.entries(profile.tips)){
    const owner=bones[a.joint];
    const anchor=owner.worldToLocal(new Vector3().fromArray(a.center));
    pads[key]={bone:owner,anchor,radius:a.radius};
  }
  const q=new Quaternion(),zAxis=new Vector3(0,0,1);
  function curl(name,angle,side=0){
    const b=bones[name];
    b.quaternion.setFromAxisAngle(axes[name],-angle);
    if(side)b.quaternion.premultiply(q.setFromAxisAngle(zAxis,side));
  }
  const inverse=new Matrix4(),point=new Vector3();
  function shade(tips,lift=0){
    inverse.copy(root.matrix).invert();
    pressAxis.value.set(0,0,-1).transformDirection(inverse);
    if(tips)for(let k=0;k<5;k++){
      const gap=tips[k].gap+lift;
      padLoad.value[k]=contact.value*Math.max(0,Math.min(1,1.-gap/.009));
    }
    inverse.copy(root.matrixWorld).invert();
    let j=0;
    for(const key in fingers){
      const chain=fingers[key],pad=pads[key];
      for(let i=0;i<3;i++){
        if(i===2)point.copy(pad.anchor).applyMatrix4(pad.bone.matrixWorld);
        else point.setFromMatrixPosition(bones[chain[i]].matrixWorld);
        point.applyMatrix4(inverse);
        knuckles.value[j++].set(point.x,point.y,point.z,pad.radius*(i===0?1.43:i===1?1.19:1));
      }
    }
  }
  function pose(angles,tilt,roll,swing,fold){
    bones.wrist.rotation.set(tilt,roll,swing,'ZXY');
    bones.ringCarpal.rotation.set(-.047*fold,-.063*fold,.026*fold,'XYZ');
    bones.littleCarpal.rotation.set(-.10*fold,-.116*fold,.051*fold,'XYZ');
    for(const key in fingers){
      const [a,b,c,d]=angles[key],chain=fingers[key];
      curl(chain[0],a,d);
      curl(chain[1],b);
      curl(chain[2],c);
    }
    root.updateMatrixWorld(true);
  }
  shade();
  return {root,bones,pads,pose,shade,visibility,contact,fingers};
}
