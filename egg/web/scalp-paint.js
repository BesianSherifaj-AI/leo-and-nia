// Hairline landmarks in GLB bind-space millimetres. +Z faces forward.
// Per cut: the front and nape blends, the nape/side/front heights and
// feather width, then the ear margin and the height above the ear.
const profiles={
  detailed:{
    leo:[[-6,39,-89,-43],[1596,1692,1749,13],[76,87,1700,1726]],
    nia:[[-4,61,-98,-46],[1549,1587,1635,15],[73,86,1590,1619]]
  },
  standard:{
    leo:[[52,89,-39,20],[1644,1712,1762,14],[79,91,1723,1749]],
    nia:[[41,87,-40,17],[1530,1580,1624,15],[72,85,1586,1618]]
  }
}
export const hairSwatch=value=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value)

// As with the groom undercoat, fade the root pigment across the hairline.
// Interpolate the paint on the existing skin so it rides the same rig and
// depth, including in eye pictures. There is no second skin surface to draw.
export function scalpVertex(shader,kind,who){
  const [span,line,ear]=profiles[kind][who]
  shader.uniforms.scalpSpan={value:span}
  shader.uniforms.scalpLine={value:line}
  shader.uniforms.scalpEar={value:ear}
  shader.vertexShader=`varying float scalpCover;
    uniform vec4 scalpSpan, scalpLine, scalpEar;
    `+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
    vec3 scalpP=position*1000.;
    float scalpFront=smoothstep(scalpSpan.x,scalpSpan.y,scalpP.z);
    float scalpBack=1.-smoothstep(scalpSpan.z,scalpSpan.w,scalpP.z);
    float scalpEdge=mix(mix(scalpLine.y,scalpLine.z,scalpFront),scalpLine.x,scalpBack);
    scalpCover=smoothstep(scalpEdge,scalpEdge+scalpLine.w,scalpP.y);
    scalpCover*=1.-smoothstep(scalpEar.x,scalpEar.y,abs(scalpP.x))*(1.-smoothstep(scalpEar.z,scalpEar.w,scalpP.y));`)
  shader.fragmentShader='varying float scalpCover;\n'+shader.fragmentShader
}

export function bindScalp(material,who,root){
  const compile=material.onBeforeCompile,key=material.customProgramCacheKey()
  material.onBeforeCompile=function(shader,renderer){
    compile.call(this,shader,renderer)
    scalpVertex(shader,'standard',who)
    shader.uniforms.scalpRoot={value:root}
    shader.fragmentShader='uniform vec3 scalpRoot;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      diffuseColor.rgb=mix(diffuseColor.rgb,scalpRoot*.88,scalpCover);`)
  }
  material.customProgramCacheKey=()=>key+'-rig-scalp-1'
  material.needsUpdate=true
}
