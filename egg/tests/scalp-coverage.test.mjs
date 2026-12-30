import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {loadHuman} from '../web/human.js'
import {parsePreview} from '../web/__ln_preview.mjs'
import {installStudioPolish} from '../web/__ln_polish.mjs'
import {canShow} from '../web/bodies.js'
import {looks} from '../web/cast.js'
import {Color,MathUtils,ShaderLib} from '../web/vendor/three.module.min.js'

globalThis.self=globalThis
globalThis.ProgressEvent??=class{constructor(type,args){Object.assign(this,args,{type})}}
globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}})
const request=globalThis.fetch
const title=who=>who[0].toUpperCase()+who.slice(1)
const spec={
  leo:'d12c658ad8a9df0e1c6814cc903bf00feb9043aef62a61a3fbc666fee6d2741c',
  nia:'99d834f62b39f504de8aa42904c3f8b83ca6f69e57c5094932efa9ca8df7af65'
}
const views={top:[0,2,1,1],rear:[0,1,2,-1],front:[0,1,2,1],right:[2,1,0,1],left:[2,1,0,-1]}
const patches={
  'detailed leo':{top:[-44,-89,23,32,4],rear:[-46,1665,24,33,4],front:[-35,1708,18,10,4],ear:[-16,1635,11,11,4],temple:[25,1688,8,9,4],neck:[-25,1548,13,10,4]},
  'detailed nia':{top:[-42,-74,22,27,4],rear:[-52,1627,27,12,4],front:[-35,1585,18,9,4],ear:[-22,1519,11,10,4],temple:[25,1575,8,9,4],neck:[-25,1502,13,10,4]},
  'standard leo':{top:[-44,-38,23,29,4],rear:[-46,1674,24,36,4],front:[-35,1720,18,10,4],ear:[30,1668,11,10,4],temple:[75,1710,8,9,4],neck:[-25,1600,13,10,4]},
  'standard nia':{top:[-42,-37,22,30,4],rear:[-48,1620,25,16,4],front:[-35,1584,18,9,4],ear:[25,1531,11,10,4],temple:[73,1575,8,9,4],neck:[-25,1490,13,9,4]}
}

// Orthographic rays in the asset's bind frame (+Z forward). Keep the first
// triangle from each opaque surface separately so gaps have measurable depth.
function raster(meshes,[u,v,d,sign],[left,bottom,width,height,step],coverage){
  const depth=new Float32Array(width*height).fill(-Infinity)
  const cover=new Float32Array(depth.length)
  for(const {geometry:g} of meshes){
    const p=g.attributes.position,xyz=p.array,ids=g.index.array
    for(let i=0;i<ids.length;i+=3){
      const a=ids[i]*3,b=ids[i+1]*3,c=ids[i+2]*3
      const ax=xyz[a+u]*1000,ay=xyz[a+v]*1000,bx=xyz[b+u]*1000,by=xyz[b+v]*1000,cx=xyz[c+u]*1000,cy=xyz[c+v]*1000
      const lo=Math.max(0,Math.ceil((Math.min(ax,bx,cx)-left)/step)),hi=Math.min(width-1,Math.floor((Math.max(ax,bx,cx)-left)/step))
      const low=Math.max(0,Math.ceil((Math.min(ay,by,cy)-bottom)/step)),high=Math.min(height-1,Math.floor((Math.max(ay,by,cy)-bottom)/step))
      if(lo>hi||low>high)continue
      const dx=bx-ax,dy=by-ay,ex=cx-ax,ey=cy-ay,area=dx*ey-dy*ex
      if(!area)continue
      for(let y=low;y<=high;y++)for(let x=lo;x<=hi;x++){
        const X=left+x*step-ax,Y=bottom+y*step-ay
        const s=(X*ey-Y*ex)/area,t=(dx*Y-dy*X)/area
        if(s<0||t<0||s+t>1)continue
        const z=sign*1000*(xyz[a+d]+s*(xyz[b+d]-xyz[a+d])+t*(xyz[c+d]-xyz[a+d]))
        const k=x+y*width
        if(z<=depth[k])continue
        depth[k]=z
        if(coverage)cover[k]=(1-s-t)*coverage[a/3]+s*coverage[b/3]+t*coverage[c/3]
      }
    }
  }
  return {depth,cover}
}

function compile(material){
  const {vertexShader,fragmentShader}=ShaderLib.standard,shader={vertexShader,fragmentShader,uniforms:{}}
  material.onBeforeCompile(shader)
  return shader
}

// CPU evaluation of the installed shader's paint field and uniform values.
// The raster interpolates this per-vertex result the way an ortho camera does.
function paint({geometry:g},shader){
  const p=g.attributes.position,result=new Float32Array(p.count)
  const {scalpSpan,scalpLine,scalpEar}=shader.uniforms
  if(!scalpSpan)return result
  const [frontStart,frontEnd,backStart,backEnd]=scalpSpan.value
  const [nape,side,forehead,feather]=scalpLine.value,[earStart,earEnd,earBase,earTop]=scalpEar.value
  const {smoothstep,lerp}=MathUtils
  for(let i=0;i<p.count;i++){
    const x=Math.abs(p.getX(i)*1000),y=p.getY(i)*1000,z=p.getZ(i)*1000
    const edge=lerp(lerp(side,forehead,smoothstep(z,frontStart,frontEnd)),nape,1-smoothstep(z,backStart,backEnd))
    result[i]=smoothstep(y,edge,edge+feather)*(1-smoothstep(x,earStart,earEnd)*(1-smoothstep(y,earBase,earTop)))
  }
  return result
}

for(const kind of ['detailed','standard'])for(const who of ['leo','nia'])test(`${kind} ${who} coverage`,async t=>{
  t.mock.method(globalThis,'fetch',async r=>{
    const url=new URL(r.url||r)
    if(url.protocol==='blob:')return request(r)
    assert.equal(url.protocol,'file:')
    return new Response(await readFile(url))
  })
  const file=kind==='detailed'&&await readFile(new URL('../studio05/__ln_'+who+'.glb',import.meta.url))
  const preview=file&&await parsePreview(file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength))
  const body=await loadHuman(who,{},{integrated:true,quality:preview?'high':'low'})
  const polish=preview&&installStudioPolish(preview.scene,{body:title(who),version:'v4',sha256:spec[who]},body.hairDye)
  try{
    const skin=[],hair=[]
    const model=preview?.scene||body.model
    model.traverse(m=>{
      if(!m.isMesh)return
      if(m.material.name==='Face and hands'||m.name==='Near_Head')skin.push(m)
      if(m.material.name==='Hair'||m.name.startsWith(title(who)+'_hair'))hair.push(m)
    })
    assert.equal(skin.length,1)
    assert.ok(hair.length&&hair.every(({material:m})=>!m.transparent&&!m.alphaTest&&!m.map))
    const shader=compile(skin[0].material),coverage=paint(skin[0],shader),rect=patches[kind+' '+who]
    for(const view of ['top','rear'])await t.test(view+' gaps reveal root colour',()=>{
      const skull=raster(skin,views[view],rect[view],coverage),strands=raster(hair,views[view],rect[view])
      const gaps=skull.cover.filter((_,i)=>Number.isFinite(skull.depth[i])&&skull.depth[i]>=strands.depth[i])
      const full=gaps.filter(v=>v>=.92).length
      assert.ok(gaps.length>=6,`expected actual gaps, measured ${gaps.length}`)
      assert.equal(full,gaps.length,`${full}/${gaps.length} gaps show root paint`)
      assert.match(shader.fragmentShader,/diffuseColor\.rgb=mix\(diffuseColor\.rgb,.*scalpCover\)/)
      t.diagnostic(`${view}: ${full}/${gaps.length} gaps painted`)
    })
    await t.test('forehead, temples, ears and neck stay skin with a soft scalp edge',()=>{
      for(const [patch,view] of [['front','front'],['temple','right'],['temple','left'],['ear','right'],['ear','left'],['neck','rear']]){
        const {depth,cover}=raster(skin,views[view],rect[patch],coverage)
        assert.ok(depth.filter(Number.isFinite).length>=12,patch+' missed the head')
        assert.ok(cover.every(v=>v<.015),`${patch} paint reached ${Math.max(...cover)}`)
      }
      const {cover}=raster(skin,views.rear,[-48,rect.neck[1],25,60,4],coverage)
      assert.ok(cover.filter(c=>c>.12&&c<.88).length>=12,'lost the soft edge')
    })
    await t.test('hair and scalp take the same live swatch',()=>{
      const selected='#b77542',rgb=new Color(selected).toArray()
      assert.ok(canShow(title(who),{hair:selected}).ok)
      assert.ok(!canShow(title(who),{style:'spiky'}).ok)
      const fibers=compile(hair[0].material)
      const tint=()=>preview?shader.uniforms.lnHairDye.value.toArray():shader.uniforms.scalpRoot.value.toArray()
      const original=tint()
      const stubble=model.getObjectByName('Leo_stubble001')?.material.color,beard=stubble?.toArray()
      if(preview)assert.equal(fibers.uniforms.lnHairDye,shader.uniforms.lnHairDye)
      else assert.equal(shader.uniforms.scalpRoot.value,hair[0].material.color)
      body.setLook({hair:selected})
      assert.deepEqual(tint(),preview?[...rgb,1]:rgb)
      if(!preview)for(const m of hair)assert.deepEqual(m.material.color.toArray(),rgb)
      if(stubble)assert.deepEqual(stubble.toArray(),beard)
      body.setLook({hair:looks[title(who)].hair})
      if(preview)assert.equal(tint()[3],0)
      else assert.deepEqual(tint(),original)
    })
  }finally{polish?.release?.();body.dispose()}
})
