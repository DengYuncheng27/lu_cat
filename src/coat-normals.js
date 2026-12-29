import {DataTexture,FloatType,RGBAFormat} from 'three';

// Reconstruct area-weighted normals on the same continuous surface that
// drives the coat. Position blending alone cannot rotate a normal when
// adjacent points slide apart or a soft corrective changes the contour.
function accumulate(v,faces,out){
  out.fill(0);
  for(let i=0;i<faces.length;i+=3){
    const a=3*faces[i],b=3*faces[i+1],c=3*faces[i+2];
    const x=v[b]-v[a],y=v[b+1]-v[a+1],z=v[b+2]-v[a+2];
    const u=v[c]-v[a],w=v[c+1]-v[a+1],t=v[c+2]-v[a+2];
    const nx=y*t-z*w,ny=z*u-x*t,nz=x*w-y*u;
    out[a]+=nx;out[a+1]+=ny;out[a+2]+=nz;
    out[b]+=nx;out[b+1]+=ny;out[b+2]+=nz;
    out[c]+=nx;out[c+1]+=ny;out[c+2]+=nz;
  }
}

export function coatNormals(field,points,first,unpack){
  const vertices=unpack(field.vertices,Float32Array),faces=unpack(field.faces);
  if(vertices.length!==points.length*3||!faces.length||faces.length%3||faces.some(i=>i>=points.length)){
    throw Error('Invalid coat surface');
  }
  const rest=new Float32Array(vertices.length),position=new Float32Array(vertices.length),normal=new Float32Array(vertices.length);
  accumulate(vertices,faces,rest);
  const width=128,height=Math.ceil((first+points.length)/width);
  const data=new Float32Array(width*height*4),map=new DataTexture(data,width,height,RGBAFormat,FloatType);
  function update(){
    for(let i=0,j=0;i<points.length;i++,j+=3){
      const e=points[i],x=vertices[j],y=vertices[j+1],z=vertices[j+2];
      position[j]=e[0]*x+e[4]*y+e[8]*z+e[12];
      position[j+1]=e[1]*x+e[5]*y+e[9]*z+e[13];
      position[j+2]=e[2]*x+e[6]*y+e[10]*z+e[14];
    }
    accumulate(position,faces,normal);
    // Pass only the difference in world space. Ordinary bones occupy the
    // zero prefix. This preserves small details of the high-resolution skin.
    for(let i=0,j=0,k=first*4;i<points.length;i++,j+=3,k+=4){
      const e=points[i],x=rest[j],y=rest[j+1],z=rest[j+2];
      const u=e[0]*x+e[4]*y+e[8]*z,v=e[1]*x+e[5]*y+e[9]*z,w=e[2]*x+e[6]*y+e[10]*z;
      const a=normal[j],b=normal[j+1],c=normal[j+2];
      const posed=a*a+b*b+c*c,skinned=u*u+v*v+w*w;
      const valid=posed>1e-24&&skinned>1e-24;
      const gain=valid?1/Math.sqrt(posed):0,base=valid?1/Math.sqrt(skinned):0;
      data[k]=a*gain-u*base;
      data[k+1]=b*gain-v*base;
      data[k+2]=c*gain-w*base;
    }
    map.needsUpdate=true;
  }
  return {map,update};
}

export function shadeCoat(shader,map){
  shader.uniforms.coatSurface={value:map};
  shader.vertexShader=`
    uniform highp sampler2D coatSurface;
    vec3 coatDelta(float index){
      int i=int(index),w=textureSize(coatSurface,0).x;
      return texelFetch(coatSurface,ivec2(i%w,i/w),0).xyz;
    }
  `+shader.vertexShader.replace('#include <skinnormal_vertex>',`
    #include <skinnormal_vertex>
    vec3 offsetN=skinWeight.x*coatDelta(skinIndex.x)
      +skinWeight.y*coatDelta(skinIndex.y)+skinWeight.z*coatDelta(skinIndex.z);
    objectNormal=normalize(objectNormal)+mat3(bindMatrixInverse)*offsetN/length(bindMatrixInverse[0].xyz);
  `);
}
