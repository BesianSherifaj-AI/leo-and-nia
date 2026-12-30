import {BufferAttribute} from './vendor/three.module.min.js'
import {scalpData} from './scalp-data.js'

export const hairSwatch=value=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value)

// Decode once per geometry. The pigment rides the existing skin and its pose,
// including in the resident eye pictures, without a second surface or a map.
export function setScalpPaint(g,kind,who){
  if(g.hasAttribute('scalpPaint'))return
  const [size,data]=scalpData[kind][who],paint=new Uint8Array(g.attributes.position.count)
  if(paint.length===size){
    const packed=atob(data)
    let i=0,j=0
    while(i<packed.length){
      const value=packed.charCodeAt(i++)
      if(value>0&&value<255){paint[j++]=value;continue}
      let run=0,shift=0,byte
      do{byte=packed.charCodeAt(i++);run+=(byte&127)<<shift;shift+=7}while(byte&128)
      paint.fill(value,j,j+run);j+=run
    }
    if(j!==size)throw Error('Invalid scalp pigment data')
  }
  g.setAttribute('scalpPaint',new BufferAttribute(paint,1,true))
}

export function scalpVertex(shader){
  shader.vertexShader='attribute float scalpPaint; varying float scalpCover;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
    // Scalp paint
    scalpCover=scalpPaint;
    // End scalp paint`)
  shader.fragmentShader='varying float scalpCover;\n'+shader.fragmentShader
}

export function bindScalp(head,who,root){
  setScalpPaint(head.geometry,'standard',who)
  const material=head.material,compile=material.onBeforeCompile,key=material.customProgramCacheKey()
  material.onBeforeCompile=function(shader,renderer){
    compile.call(this,shader,renderer)
    scalpVertex(shader)
    shader.uniforms.scalpRoot={value:root}
    shader.fragmentShader='uniform vec3 scalpRoot;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      diffuseColor.rgb=mix(diffuseColor.rgb,scalpRoot*.88,scalpCover);`)
  }
  material.customProgramCacheKey=()=>key+'-rig-scalp-2'
  material.needsUpdate=true
}
