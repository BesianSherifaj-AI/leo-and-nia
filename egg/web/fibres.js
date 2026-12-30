// The baker keeps the two strongest fields at each surface sample. Both
// sides of a sewn seam share them. Small tangential offsets slide the skin
// toward the muscle origin while the broad middle of the belly thickens.
// The surface and both shadow passes must displace the original bind
// position exactly once, before Three multiplies by the joint palette.
export function fibrePositions(shader,values){
  shader.uniforms.tension={value:values}
  shader.vertexShader=`
    attribute vec4 _musclea, _muscleb;
    uniform float tension[60];
  `+shader.vertexShader.replace('#include <skinning_vertex>',`
    transformed+=_musclea.xyz*tension[int(_musclea.w)]+_muscleb.xyz*tension[int(_muscleb.w)];
    #include <skinning_vertex>`)
}

export function bindFibres(mesh,values){
  const g=mesh.geometry,m=mesh.material
  if(!g.hasAttribute('_musclea')||m.userData.fibreSkin)return
  const trim=g.hasAttribute('_trim')&&!!m.map,compile=m.onBeforeCompile,key=m.customProgramCacheKey()
  m.userData.fibreSkin=true
  m.onBeforeCompile=function(shader,renderer){
    compile.call(this,shader,renderer)
    fibrePositions(shader,values)
    shader.vertexShader='attribute vec3 _fibera, _fiberb;\n'+shader.vertexShader
      .replace('#include <skinnormal_vertex>',`
        float contractA=tension[int(_musclea.w)];
        float contractB=tension[int(_muscleb.w)];
        objectNormal=normalize(objectNormal+_fibera*contractA+_fiberb*contractB);
        #include <skinnormal_vertex>`)
    if(trim){
      shader.vertexShader='attribute float _trim; varying float edgeDistance;\n'+shader.vertexShader
        .replace('#include <begin_vertex>','#include <begin_vertex>\n edgeDistance=_trim;')
      shader.fragmentShader='varying float edgeDistance;\n'+shader.fragmentShader
        .replace('#include <color_fragment>',`
          #include <color_fragment>
          float borderWidth=max(.00038,fwidth(edgeDistance));
          float binding=1.-smoothstep(.009-borderWidth,.009+borderWidth,edgeDistance);
          float seam=1.-smoothstep(.00025,.00045+borderWidth,abs(edgeDistance-.007));
          float pitch=1700.*(panel.y+panel.z*.43);
          float needle=.58+.42*cos(pitch)*(1.-smoothstep(.6,3.1,fwidth(pitch)));
          // Folded binding catches light on its rolled edge. A narrow
          // shadow on the jersey side separates it from the stitch line.
          float piping=1.-smoothstep(.0008,.0021+borderWidth,abs(edgeDistance-.0023));
          float welt=1.-smoothstep(.0004,.0018+borderWidth,abs(edgeDistance-.010));
          diffuseColor.rgb*=1.-.33*binding+.54*seam*needle+.36*piping-.24*welt;
          // Warp yarns bunch where the lower side panels are gathered.
          float drapeY=panel.y+.26*panel.x+.015*sin(panel.x*26.);
          float gathers=smoothstep(.038,.147,abs(panel.x))*
              smoothstep(.944,1.018,panel.y)*(1.-smoothstep(1.085,1.212,panel.y));
          float crease=sin(139.*drapeY)+.47*sin(257.*drapeY+2.);
          diffuseColor.rgb*=1.+.105*crease*gathers;
        `)
    }
  }
  m.customProgramCacheKey=()=>key+'-fibres2-'+trim
  m.needsUpdate=true
}
