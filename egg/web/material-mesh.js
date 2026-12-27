import {filmStyle,lookup} from './material-data.js'
import {batchGeometry,batchMaterial,writeSurface,copySurface} from './materials.js'
import {reliefFor,reliefHeader,reliefShading} from './blockrelief.js'
import {easedBox,profile} from './masonry.js'
export function sampleBucket(k,continuous,mask){
  if(k.sample)return 'samples:'+(k.clear&&filmStyle(lookup(k.material))!==undefined?3:Number(!!k.clear))
  // Keep special silhouettes, animated fittings, joined panes and the
  // single-face LOD for enclosed floors on the architecture path.
  if(!continuous||k.form!=='cube'||k.version||k.part||k.plant||k.climb||k.clear||k.glow||mask||k.name==='grass')return null
  if(!['wood','brick','stone','concrete','plaster','metal','roof','floor','fabric','nature'].includes(k.family))return null
  return 'samples:2'
}
function legacyBatch(){
  const m=batchMaterial(),compile=m.onBeforeCompile.bind(m)
  m.customProgramCacheKey=()=> 'egg-legacy-samples-1'
  m.onBeforeCompile=shader=>{
    compile(shader)
    // Anchor the old procedural joints and grooves to the block grid.
    shader.vertexShader=shader.vertexShader.replace('vSurfacePos=transformed*surfaceSize;',
      'vSurfacePos=transformed*surfaceSize+instanceMatrix[3].xyz;vSurfaceSeed=0.;')
    shader.fragmentShader=reliefHeader.replace('uniform float blockProfile;','')+shader.fragmentShader
      .replace('#define surfaceWear vMatChart.z','#define surfaceWear fract(vMatChart.z)')
      .replace('#include <color_fragment>', '#include <color_fragment>\nfloat blockProfile=floor(vMatChart.z);\n'+reliefShading)
  }
  return m
}
export function sampleParts(keep,type){
  if(type==='2')return [keep(easedBox(1,1,1,.004)),keep(legacyBatch())]
  return [keep(easedBox()),keep(batchMaterial(type==='3'?'thin':type==='1'))]
}
export function sampleGeometry(b,geo,count,old){
  if(!b.id.startsWith('samples:'))return geo
  const g=batchGeometry(geo,count)
  if(old){
    g.attributes.aMatChart.data.array.set(old.geometry.attributes.aMatChart.data.array)
    old.geometry.dispose()
  }
  return g
}
export function sampleAt(mesh,i,kind,colour){
  const data=mesh.geometry.attributes.aMatChart.data
  const p=kind.sample?0:reliefFor(profile(kind),kind)
  writeSurface(mesh,i,p===1?'plaster':kind.material,colour)
  if(p){
    data.array[28*i+2]=p+(p===6?.42:.095)
    if(p===1)data.array[28*i+1]=1/.69
    if(p===16){data.array[28*i+16]=0;data.array[28*i+17]=1}
  }
}
export function moveSample(mesh,i,last){copySurface(mesh,mesh,i,last)}
export function releaseSample(mesh){if(mesh.geometry.attributes.aMatChart)mesh.geometry.dispose()}
