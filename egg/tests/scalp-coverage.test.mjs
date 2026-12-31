import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {loadHuman} from '../web/human.js'
import {parsePreview} from '../web/__ln_preview.mjs'
import {installStudioPolish} from '../web/__ln_polish.mjs'
import {canShow} from '../web/bodies.js'
import {looks} from '../web/cast.js'
import {createPaint} from '../web/picture-paint.js'
import {Color,ShaderLib} from '../web/vendor/three.module.min.js'
import {angles,regions,scalpMeshes,project,raster,exposed,distanceToHair,exterior,inExterior} from './scalp-samples.mjs'

globalThis.self=globalThis
globalThis.ProgressEvent??=class{constructor(type,args){Object.assign(this,args,{type})}}
globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}})
const request=globalThis.fetch
const title=who=>who[0].toUpperCase()+who.slice(1)
const spec={
  leo:'d12c658ad8a9df0e1c6814cc903bf00feb9043aef62a61a3fbc666fee6d2741c',
  nia:'99d834f62b39f504de8aa42904c3f8b83ca6f69e57c5094932efa9ca8df7af65'
}
const patches={
  'detailed leo':{front:[-35,1708,18,10,4],ear:[-16,1635,11,11,4],temple:[25,1688,8,9,4],neck:[-25,1548,13,10,4]},
  'detailed nia':{front:[-35,1585,18,9,4],ear:[-22,1519,11,10,4],temple:[25,1575,8,9,4],neck:[-25,1502,13,10,4]},
  'standard leo':{front:[-35,1720,18,10,4],ear:[30,1668,11,10,4],temple:[75,1710,8,9,4],neck:[-25,1600,13,10,4]},
  'standard nia':{front:[-35,1584,18,9,4],ear:[25,1531,11,10,4],temple:[73,1575,8,9,4],neck:[-25,1490,13,9,4]}
}

const patchBounds=([x,y,w,h,step],flip=false)=>flip?[-x-(w-1)*step,y,-x,y+(h-1)*step]:[x,y,x+(w-1)*step,y+(h-1)*step]

function spill(grid,dist,isExterior,peaks){
  let checked=0
  for(let i=0;i<dist.length;i++){
    if(!exposed(grid,i))continue
    checked++
    const v=grid.cover[i]
    if(v<.015||!isExterior(i))continue
    const mm=Math.sqrt(dist[i])*grid.step
    if(mm<=peaks[1].mm&&(v<.5||mm<=peaks[0].mm))continue
    const peak={mm,x:grid.left+(i%grid.w)*grid.step,y:grid.bottom+Math.floor(i/grid.w)*grid.step}
    if(mm>peaks[1].mm)peaks[1]=peak
    if(v>=.5&&mm>peaks[0].mm)peaks[0]=peak
  }
  return checked
}

function compile(material){
  const {vertexShader,fragmentShader}=ShaderLib.standard,shader={vertexShader,fragmentShader,uniforms:{}}
  material.onBeforeCompile(shader)
  const mutation=mutations[process.env.SCALP_TEST_MUTATION]
  if(mutation&&shader.vertexShader.includes('// End scalp paint')){
    shader.vertexShader=shader.vertexShader.replace('// End scalp paint',`vec3 scalpP=position*1000.;\n    ${mutation}\n    // End scalp paint`)
  }
  return shader
}

const mutations={face:'if (scalpP.z > 35.0 && scalpP.y > 1550.0) scalpCover = 1.0;',
  crown:'if (scalpP.y > 1600.0 && scalpP.z < 35.0) scalpCover = 0.0;',
  sides:'if (abs(scalpP.x) > 62.0) scalpCover = 0.0;'}
const clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x))
const smoothstep=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)}
const mix=(a,b,t)=>a+(b-a)*t

function strandShader(shader){
  const chunk=shader.fragmentShader.match(/if\(lnK<1\.5\)\{([\s\S]*?)\}else if\(lnK<2\.5\)/)?.[1]
  assert.ok(chunk,'missing installed crown and locks fragment')
  const translated=chunk.replace(/\b(?:float|vec3)\s+/g,'let ')
    .replace(/diffuseColor\.rgb=(\w+)\*([^;]+);/g,'diffuseColor.rgb=scale($1,$2);')
    .replace(/totalEmissiveRadiance\+=diffuseColor\.rgb\*([^;]+);/g,'totalEmissiveRadiance=scale(diffuseColor.rgb,$1);')
  const evaluate=new Function('lnK','lnEnd','lnVar','vLnRest','lnHairDye','vec3','mix','smoothstep','scale','dot','max',
    'const diffuseColor={};let totalEmissiveRadiance;'+translated+'\nreturn [...diffuseColor.rgb,...totalEmissiveRadiance];')
  const dot=(a,b)=>a.reduce((sum,v,i)=>sum+v*b[i],0)
  return (kind,end,variation,height,dye)=>evaluate(kind,end,variation,{y:height},dye,(...v)=>v,
    (a,b,t)=>a.map((v,i)=>mix(v,b[i],t)),smoothstep,(v,n)=>v.map(x=>x*n),dot,Math.max)
}

const strandRoots={leo:[.052,.027,.016],nia:[.043,.023,.016]},eyeHeight={leo:1674.36,nia:1560.64}
function originalStrand(who,kind,end,variation,height){
  const loose=smoothstep(.5,1,kind),belowEar=smoothstep(43,110,eyeHeight[who]-height)
  const edge=loose*belowEar*smoothstep(.20,1,end)
  const diffuse=strandRoots[who].map((v,i)=>mix(v,[.142,.087,.055][i],loose*.11+edge*.59)*(.96+variation*.19+.10*end))
  return [...diffuse,...diffuse.map(v=>v*(.065+.045*loose))]
}

// Translate the actual installed vertex chunk, including the final assignment.
// The raster interpolates those vertex values just as an orthographic view does.
function paint({geometry:g},shader){
  const p=g.attributes.position,result=new Float32Array(p.count)
  const chunk=shader.vertexShader.match(/\/\/ Scalp paint\n([\s\S]*?)(?=#include)/)?.[1]
  assert.ok(chunk,'missing installed scalp shader chunk')
  assert.match(shader.vertexShader,/attribute float scalpPaint;/)
  const attribute=g.getAttribute('scalpPaint')
  assert.ok(attribute?.normalized&&attribute.count===p.count)
  const translated=chunk.replace(/\bfloat\s+/g,'let ').replace(/\bvec3\s+(\w+)=position\*1000\.;/g,'const $1=positionMM;')
  const evaluate=new Function('positionMM','scalpPaint','smoothstep','mix','clamp','min','max','abs',
    'let scalpCover;'+translated+'\nreturn scalpCover;')
  const point={x:0,y:0,z:0}
  for(let i=0;i<p.count;i++){
    point.x=p.getX(i)*1000;point.y=p.getY(i)*1000;point.z=p.getZ(i)*1000
    result[i]=evaluate(point,attribute.getX(i),smoothstep,mix,clamp,Math.min,Math.max,Math.abs)
  }
  assert.ok(result.every(v=>v>=0&&v<=1),'invalid scalp shader result')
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
    const model=preview?.scene||body.model
    const meshes=scalpMeshes(model,title(who)),{skin,hair}=meshes
    assert.equal(skin.length,1)
    assert.ok(hair.length&&hair.every(({material:m})=>!m.transparent&&!m.alphaTest&&!m.map))
    const shader=compile(skin[0].material),coverage=paint(skin[0],shader),rect=patches[kind+' '+who]
    const region=regions[kind+' '+who],sample=(view,box,step)=>raster(project(meshes,title(who),view),box,step,coverage)
    for(const [view,angle] of [['top',360],['rear',180]])await t.test(view+' gaps reveal root colour',()=>{
      const grid=sample(angle,region[view],.25),gaps=grid.cover.filter((_,i)=>exposed(grid,i))
      const full=gaps.filter(v=>v>=.999).length
      assert.ok(gaps.length>5000,`expected actual gaps, measured ${gaps.length}`)
      assert.equal(full,gaps.length,`${full}/${gaps.length} gaps show root paint`)
      assert.match(shader.fragmentShader,/diffuseColor\.rgb=mix\(diffuseColor\.rgb,.*scalpCover\)/)
      t.diagnostic(`${view}: ${full}/${gaps.length} gaps painted`)
    })
    await t.test('raised side gaps reveal root colour',()=>{
      const tilt=65,up=Math.cos(tilt*Math.PI/180),near=Math.sin(tilt*Math.PI/180)
      const gaps=[]
      for(const side of [90,270]){
        const center=region.rear[3]*up
        const grid=raster(project(meshes,title(who),side,tilt),[-150,center-160,150,center+145],.25,coverage)
        const outer=exterior(grid,distanceToHair(grid)),fromExterior=distanceToHair(grid,i=>outer[i]===2)
        let count=0,full=0
        for(let i=0;i<fromExterior.length;i++){
          if(fromExterior[i]<(3/grid.step)**2||!exposed(grid,i))continue
          const y=grid.bottom+Math.floor(i/grid.w)*grid.step,depth=grid.skinDepth[i]
          // Recover bind height and signed lateral distance from the raised view.
          // The height floor clears the forehead and temples even under a fringe.
          if(up*y+near*depth<region.sideFloor||up*depth-near*y<48)continue
          count++
          if(grid.cover[i]>=.999)full++
        }
        gaps.push({side,count,full})
      }
      t.diagnostic(gaps.map(({side,count,full})=>`side ${side}: ${full}/${count} gaps painted`).join(', '))
      for(const {side,count,full} of gaps){
        assert.ok(count>=100,`side ${side}: only ${count} enclosed samples above the hairline`)
        assert.equal(full,count,`side ${side}: ${full}/${count} gaps show root paint`)
      }
    })
    await t.test('forehead, temples, ears and neck stay skin with a soft scalp edge',()=>{
      for(const [patch,view] of [['front',0],['temple',90],['temple',270],['ear',90],['ear',270],['neck',180]]){
        const {skinDepth,cover}=sample(view,patchBounds(rect[patch],view===90),4)
        assert.ok(skinDepth.filter(Number.isFinite).length>=12,patch+' missed the head')
        assert.ok(cover.every(v=>v<.015),`${patch} paint reached ${Math.max(...cover)}`)
      }
      const {cover}=sample(180,[-48,rect.neck[1],48,rect.neck[1]+236],4)
      assert.ok(cover.filter(c=>c>.12&&c<.88).length>=12,'lost the soft edge')
    })
    await t.test('hairline stays inside the spill limits across nine views and dense patches',()=>{
      const failures=[],maxima=[0,0]
      for(const angle of angles){
        const parts=project(meshes,title(who),angle),floor=angle===360?-190:who==='leo'?1510:1410
        const wide=raster(parts,[-140,floor,140,floor+360],.25,coverage),dist=distanceToHair(wide),outer=exterior(wide,dist)
        const checks=[[wide,dist,i=>outer[i]===2]]
        if(region.fine[angle]){
          // A margin allows a fine ray to find neighbouring strands beyond the target patch.
          const box=region.fine[angle].map((v,i)=>v+(i<2?-5:5)),fine=raster(parts,box,.05,coverage)
          checks.push([fine,distanceToHair(fine),i=>inExterior(fine,i,wide,outer)])
        }
        for(const [grid,distance,isExterior] of checks){
          const peaks=[{mm:0},{mm:0}],count=spill(grid,distance,isExterior,peaks)
          assert.ok(count>100,`${angle} degrees at ${grid.step} mm missed exterior skin`)
          const detail=`${angle}°/${grid.step} mm: ${peaks.map(p=>`${p.mm.toFixed(2)} mm at (${p.x?.toFixed(2)},${p.y?.toFixed(2)})`).join(', ')}`
          if(peaks[0].mm>1.5||peaks[1].mm>3)failures.push(detail)
          peaks.forEach(({mm},i)=>{maxima[i]=Math.max(maxima[i],mm)})
        }
      }
      assert.deepEqual(failures,[],'half-strength and any pigment outside the visible hair')
      t.diagnostic(`maximum exterior spill, half-strength/any: ${maxima.map(mm=>mm.toFixed(2)).join('/')} mm`)
    })
    await t.test('hair and scalp take the same live swatch',()=>{
      const selected='#b77542',rgb=new Color(selected).toArray()
      assert.ok(canShow(title(who),{hair:selected}).ok)
      assert.ok(canShow(title(who),{style:'spiky'}).ok)
      assert.ok(!canShow(title(who),{style:'mohawk'}).ok)
      const fibers=compile(hair[0].material)
      const tint=()=>preview?shader.uniforms.lnHairDye.value.toArray():shader.uniforms.scalpRoot.value.toArray()
      const original=tint()
      const stubble=model.getObjectByName('Leo_stubble001')?.material.color,beard=stubble?.toArray()
      if(preview)assert.equal(fibers.uniforms.lnHairDye,shader.uniforms.lnHairDye)
      else{
        assert.equal(shader.uniforms.scalpRoot.value,hair[0].material.color)
        const eyes=createPaint({value:0})
        try{assert.equal(eyes.get(skin[0],skin[0].material),skin[0].material)}finally{eyes.dispose()}
      }
      body.setLook({hair:selected})
      assert.deepEqual(tint(),preview?[...rgb,1]:rgb)
      if(!preview)for(const m of hair)assert.deepEqual(m.material.color.toArray(),rgb)
      if(stubble)assert.deepEqual(stubble.toArray(),beard)
      body.setLook({hair:looks[title(who)].hair})
      if(preview)assert.equal(tint()[3],0)
      else assert.deepEqual(tint(),original)
    })
    if(preview){
      const strand=strandShader(compile(hair[0].material)),tip=[1,1,.18,eyeHeight[who]-125]
      const luma=rgb=>rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722
      await t.test('detailed dyed lock tips keep their dye hue',()=>{
        for(const swatch of ['#3f5fa8','#eee1c7']){
          const rgb=new Color(swatch).toArray(),[r,g,b]=strand(...tip,{rgb,a:1})
          assert.ok(Math.abs(g/r-rgb[1]/rgb[0])<1e-6&&Math.abs(b/r-rgb[2]/rgb[0])<1e-6,`${swatch} tip turned into ${[r,g,b]}`)
        }
      })
      await t.test('detailed light dyes do not increase strand self-light',()=>{
        for(const sample of [tip,[0,.45,-.3,eyeHeight[who]+90]]){
          const natural=luma(originalStrand(who,...sample).slice(3))
          const emitted=luma(strand(...sample,{rgb:new Color('#eee1c7').toArray(),a:1}).slice(3))
          assert.ok(emitted<=natural+1e-7,`dye emitted ${emitted}, natural hair emitted ${natural}`)
        }
      })
      await t.test('detailed natural strand diffuse and self-light match the old floats byte for byte',()=>{
        for(const kind of [0,1])for(const end of [0,.2,.6,1])for(const variation of [-.5,.18,.5])for(const offset of [-125,-76,0,90]){
          const sample=[kind,end,variation,eyeHeight[who]+offset],rgb=new Color('#eee1c7').toArray()
          const current=Float32Array.from(strand(...sample,{rgb,a:0}))
          const prior=Float32Array.from(originalStrand(who,...sample))
          assert.deepEqual(Buffer.from(current.buffer),Buffer.from(prior.buffer))
        }
      })
    }
  }finally{polish?.release?.();body.dispose()}
})
