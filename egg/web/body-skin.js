// Project the same pore field in bind metres across material boundaries.
// Keep the finger atlas, with a smooth return over the distal forearm.
export function finishBodySkin(material,role,pores){
  if(!pores||!['arms','legs','shoulders'].includes(role))return
  const compile=material.onBeforeCompile,key=material.customProgramCacheKey()
  material.onBeforeCompile=function(shader,renderer){
    compile.call(this,shader,renderer)
    if(!shader.fragmentShader.includes('varying vec3 skinRest;'))return
    shader.uniforms.bodyPores={value:pores}
    shader.vertexShader='varying vec3 grainAxis;\n'+shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\n grainAxis=normal;')
    shader.fragmentShader='uniform sampler2D bodyPores; varying vec3 grainAxis;\n'+shader.fragmentShader
      .replace('#include <map_fragment>',`
        // 512 samples per 160 mm on each projection. Normalize the weights
        // so the surface never darkens as a limb turns between the planes.
        vec3 tissue=skinRest*.00625;
        vec3 planes=pow(abs(normalize(grainAxis)),vec3(4.));
        planes/=max(.001,planes.x+planes.y+planes.z);
        vec3 pores=planes.x*texture2D(bodyPores,tissue.zy).rgb+
            planes.y*texture2D(bodyPores,tissue.xz).rgb+
            planes.z*texture2D(bodyPores,tissue.xy).rgb;
        float atlas=smoothstep(413.,476.,abs(skinRest.x));
        float jointWarm=exp(-pow(abs(skinRest.y+1097.)*.022,2.))+
            smoothstep(291.,355.,abs(skinRest.x))*exp(-pow(abs(skinRest.y+423.)*.024,2.));
        vec3 tissueColor=pores*vec3(1.012,1.,.992);
        tissueColor*=vec3(1.+jointWarm*.035,1.-jointWarm*.052,1.-jointWarm*.063);
        vec3 original=diffuseColor.rgb;
        #include <map_fragment>
        diffuseColor.rgb=mix(original*tissueColor,diffuseColor.rgb,atlas);
      `)
      .replace('#include <normal_fragment_maps>',`
        vec3 beforeGrain=normal;
        #include <normal_fragment_maps>
        float relief=dot(pores,vec3(.25,.57,.18));
        vec3 poreSlope=vec3(dFdx(relief),dFdy(relief),0.);
        normal=normalize(mix(beforeGrain+poreSlope*.76,normal,atlas));
      `)
  }
  material.customProgramCacheKey=()=>key+'-body-metric-1'
}
