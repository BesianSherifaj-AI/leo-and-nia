// Clothes and hair on the detailed bodies: the production loaders with the shipped files. No GPU, browser or saved game.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {gunzipSync,inflateSync} from 'node:zlib'
import {canShow,createBodies} from '../web/bodies.js'
import {status} from '../web/__ln_preview.mjs'
import {catalogue} from '../web/garmentList.js'
import {looks} from '../web/cast.js'
import {floatInputs} from '../web/picture-inputs.js'
import {parseWear,studioOutfit,studioPieces} from '../web/studio-wear.mjs'
import {Group} from '../web/vendor/three.module.min.js'

globalThis.self=globalThis
globalThis.ProgressEvent??=class{constructor(type,args){Object.assign(this,args,{type})}}
globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}})
const fit=async name=>{const b=gunzipSync(await readFile(new URL('../web/models/studio/'+name+'.bin',import.meta.url)));return parseWear(b.buffer.slice(b.byteOffset,b.byteOffset+b.length))}
// Points of the first detail level of a wardrobe file.
async function cut(name,who){
  const b=inflateSync(await readFile(new URL('../web/models/wear/'+name+'.bin',import.meta.url))),n=b.readUInt32LE(0),meta=JSON.parse(b.subarray(4,4+n))
  for(let at=n+4,i=0;;i++){
    const count=b.readUInt32LE(at),indices=b.readUInt32LE(at+4)
    if(i===(who==='nia'?3:0))return count
    at+=8+count*(meta.stride||20)+indices*2
  }
}

test('every piece of the wardrobe has a seat on both bodies',async()=>{
  assert.deepEqual([...studioPieces].sort(),catalogue.map(g=>g.id).sort())
  for(const who of ['leo','nia']){
    const base=await fit(who),faces=base.data.index.length/3
    assert.equal(base.joints.length,53);assert.equal(base.data.part.length,16112)
    for(const v of base.data.index)assert.ok(v<base.vertices)
    for(const k of ['shirt','pants','boots'])assert.ok(base.data['hide_'+k].length>=faces/8)
    // What a piece hides stays inside its own reach: shoes and trousers never take the arms or the neck away.
    const at=t=>base.data.position[3*base.data.index[3*t]+1]/10000,hides=(list,t)=>list[t>>3]>>(t&7)&1
    const highest=list=>{let y=-1;for(let t=0;t<faces;t++)if(hides(list,t))y=Math.max(y,at(t));return y}
    assert.ok(highest(base.data.hide_boots)<.15);assert.ok(highest(base.data.hide_pants)<1.1)
    for(const [id,top] of [['sneakers',.15],['boots',.3],['jeans',1.15],['chinos',1.15],['training-shorts',1.15]])
      assert.ok(highest((await fit(who+'-'+id)).data.hide)<top,who+' '+id)
    // Long trousers hide the whole leg, so a bent knee never brings the calf through the cloth.
    const leg=[];for(let t=0;t<faces;t++)if([0,1,2].every(k=>{const v=3*base.data.index[3*t+k],p=base.data.position;return Math.abs(p[v])<2500&&p[v+1]>2000&&p[v+1]<8000}))leg.push(t)
    assert.ok(leg.length>1000)
    for(const [id,list] of [['own',base.data.hide_pants],...await Promise.all(['jeans','slim-jeans','chinos'].filter(id=>base.garments.includes(id)).map(async id=>[id,(await fit(who+'-'+id)).data.hide]))])
      assert.ok(leg.every(t=>hides(list,t)),who+' '+id+' leaves part of a leg uncovered')
    for(const id of base.garments){
      const g=await fit(who+'-'+id),{position,normal,skinIndex,skinWeight,hide}=g.data
      assert.equal(g.vertices,await cut(id,who),who+' '+id)
      assert.equal(position.length,3*g.vertices);assert.equal(normal.length,position.length);assert.ok(hide.length>=faces/8)
      for(let i=0;i<skinWeight.length;i+=4){
        assert.equal(skinWeight[i]+skinWeight[i+1]+skinWeight[i+2]+skinWeight[i+3],255)
        for(let k=i;k<i+4;k++)assert.ok(skinIndex[k]<53&&(skinIndex[k]||!skinWeight[k]))
      }
    }
  }
})
test('a saved look asks for the right pieces and leaves the rest in the approved clothes',()=>{
  assert.deepEqual(studioOutfit('leo',looks.Leo).ids,[]);assert.deepEqual(studioOutfit('nia',looks.Nia).ids,[])
  assert.deepEqual(studioOutfit('leo',{...looks.Leo,shirt:'#ff0000'}),{ids:['tee'],colours:{tee:{color:'#ff0000'}}})
  assert.deepEqual(studioOutfit('nia',{outfit:'evening'}).ids,['summer-dress'])
  assert.deepEqual(studioOutfit('leo',{outfit:'sporty'}).ids,['training-shirt','training-shorts','sneakers'])
  assert.deepEqual(studioOutfit('leo',{wear:{ids:['hoodie','jeans'],colours:{}}}).ids,['hoodie','jeans'])
  for(const name of ['Leo','Nia']){
    for(const look of [{outfit:'sporty'},{shirt:'#112233'},{style:'curly'},{style:'bald',beard:12},{wear:{ids:['hoodie'],colours:{}}}])
      assert.deepEqual(canShow(name,look).unsupported,[],JSON.stringify(look))
    for(const look of [{build:.5},{headwear:'hat'},{skin:'#000000'},{wear:{ids:['nothing'],colours:{}}}])assert.equal(canShow(name,look).ok,false,JSON.stringify(look))
  }
})
test('both bodies change clothes and back without losing the approved body',async t=>{
  const request=globalThis.fetch
  t.mock.method(globalThis,'fetch',async r=>{
    const url=new URL(r.url||r)
    if(url.protocol==='blob:')return request(r)
    const file=url.pathname.split('/').pop()
    return new Response(await readFile(/^__ln_\w+\.glb$/.test(file)?new URL('../studio05/'+file,import.meta.url):url))
  })
  const scene=new Group(),bodies=createBodies(scene,{prepare:async o=>o.traverse(m=>m.geometry&&floatInputs(m.geometry)),studioHeaders:()=>({'X-Room-Key':'test-host-only'})})
  const find=test=>{const out=[];scene.traverse(o=>{if(o.isMesh&&test(o))out.push(o)});return out}
  const drawn=(m,part)=>{let n=0;const a=m.geometry.index.array;for(let i=0;i<a.length;i+=3)if(a[i]!==a[i+1]&&(!part||part(a[i])))n++;return n}
  const until=async(ok,why)=>{for(let i=0;i<500&&!ok();i++)await new Promise(r=>setTimeout(r,20));assert.ok(ok(),why)}
  try{
    for(const name of ['Leo','Nia']){
      const who=name.toLowerCase(),{part}=(await fit(who)).data
      const first=await bodies.wear(name,{...looks[name],wear:{ids:['tee'],colours:{tee:{color:'#336699'}}}})
      assert.deepEqual(first.unsupported,[]);assert.equal(status()[who].status,'attached')
      const [outfit]=find(m=>m.material.name==='Studio outfit'&&m.userData.name===name),own=m=>m.parent===outfit.parent
      const worn=()=>find(m=>own(m)&&/^Wear_/.test(m.name)).map(m=>m.name),skin=()=>find(m=>own(m)&&m.name==='Studio skin')
      assert.deepEqual(worn(),['Wear_tee']);assert.equal(skin().length,1)
      assert.equal(drawn(outfit,v=>part[v]===0),0);assert.ok(drawn(outfit,v=>part[v]===1)>1000)
      const few=skin()[0].geometry.drawRange.count
      assert.ok(few>0&&few<skin()[0].geometry.index.count)
      await bodies.wear(name,{...looks[name],wear:{ids:['tee','jeans','sneakers'],colours:{}}})
      await until(()=>worn().length===3,'three pieces')
      assert.deepEqual(worn().sort(),['Wear_jeans','Wear_sneakers','Wear_tee']);assert.equal(drawn(outfit),0)
      await bodies.wear(name,{...looks[name]})
      await until(()=>!worn().length,'approved clothes')
      assert.deepEqual(worn(),[]);assert.equal(skin().length,0);assert.equal(drawn(outfit),outfit.geometry.index.count/3)
      assert.equal(status()[who].status,'attached')
    }
  }finally{for(const name of ['Leo','Nia'])bodies.drop(name)}
})
