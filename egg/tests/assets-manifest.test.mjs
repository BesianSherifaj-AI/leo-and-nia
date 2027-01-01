// The 50-family asset proof: the record is checked always, the files when they are on this PC.
// The files are not in the repository (63 MB). LEONIA_ASSET_DIR names another folder for them.
// Nothing here measures frame rate or looks.
import assert from 'node:assert/strict'
import test from 'node:test'
import {createHash} from 'node:crypto'
import {existsSync,readFileSync,readdirSync} from 'node:fs'
import {join} from 'node:path'

const M=JSON.parse(readFileSync(new URL('./fixtures/assets/poly-haven-50.json',import.meta.url),'utf8'))
const dir=process.env.LEONIA_ASSET_DIR||M.downloadsFolder
const sum=(list,f)=>list.reduce((n,a)=>n+f(a),0)
const pictures=a=>a.files.filter(f=>f.pixels)
// Uncompressed RGBA with its smaller copies, which is what a plain JPEG becomes on a graphics card.
const onCard=([w,h])=>w*h*4*4/3

function jpegSize(b){
  assert.equal(b.readUInt16BE(0),0xffd8)
  for(let i=2;i<b.length;){const m=b[i+1];if(m>=0xc0&&m<=0xcf&&![0xc4,0xc8,0xcc].includes(m))return [b.readUInt16BE(i+7),b.readUInt16BE(i+5)];i+=2+b.readUInt16BE(i+2)}
  assert.fail('no picture size')
}
function geometry(g){
  let triangles=0,drawCalls=0
  const walk=i=>{const n=g.nodes[i]
    for(const p of n.mesh===undefined?[]:g.meshes[n.mesh].primitives){assert.equal(p.mode??4,4);triangles+=g.accessors[p.indices??p.attributes.POSITION].count/3;drawCalls++}
    n.children?.forEach(walk)}
  g.scenes[g.scene??0].nodes.forEach(walk)
  return {triangles,drawCalls}
}

test('fifty distinct families, each with its source, maker, licence and hashes',()=>{
  assert.equal(M.assets.length,50)
  assert.equal(new Set(M.assets.map(a=>a.id)).size,50)
  assert.equal(new Set(M.assets.map(a=>a.family)).size,50)
  assert.equal(M.licence.id,'CC0-1.0')
  assert.equal(M.licence.statedAt,'https://polyhaven.com/license')
  for(const a of M.assets){
    assert.equal(a.licence,'CC0-1.0',a.id)
    assert.equal(a.source,'https://polyhaven.com/a/'+a.id)
    assert.ok(a.authors.length&&a.kind&&a.fallback,a.id)
    assert.ok(a.files.some(f=>f.path===a.main),a.id)
    for(const f of a.files){
      assert.match(f.path,/^(textures\/)?[\w.-]+\.(gltf|bin|jpg|png)$/)
      assert.ok(f.url.startsWith('https://dl.polyhaven.org/'),f.url)
      assert.match(f.sha256,/^[0-9a-f]{64}$/)
      assert.ok(Number.isSafeInteger(f.bytes)&&f.bytes>0)
    }
    assert.equal(a.bytes,sum(a.files,f=>f.bytes),a.id)
    assert.ok(a.sizeM.every((v,i)=>v>0&&Math.abs(v-(a.collisionBox.max[i]-a.collisionBox.min[i]))<.001),a.id)
  }
})

test('the record names no folder of one particular PC',()=>{
  assert.match(M.downloadsFolder,/^[\w-]+(\/[\w-]+)*$/)
  assert.doesNotMatch(JSON.stringify(M),/"[A-Za-z]:[\\/]|\/(home|Users)\//)
})

test('each asset and the whole set stay inside the budgets',()=>{
  // The importer's own limits (egg/imports.py): they are restated here so the record cannot loosen them.
  assert.deepEqual(M.budgets.perAsset,{triangles:60000,bytes:12000000,texturePixels:2048})
  for(const a of M.assets){
    assert.ok(a.triangles>0&&a.triangles<=60000,a.id)
    assert.ok(a.bytes<=12000000,a.id)
    assert.equal(a.textureMax,Math.max(...pictures(a).flatMap(f=>f.pixels)),a.id)
    assert.ok(a.textureMax<=2048,a.id)
  }
  const total={bytes:sum(M.assets,a=>a.bytes),triangles:sum(M.assets,a=>a.triangles),drawCalls:sum(M.assets,a=>a.drawCalls),
    textures:sum(M.assets,a=>pictures(a).length),textureBytesOnCard:sum(M.assets,a=>sum(pictures(a),f=>Math.trunc(onCard(f.pixels))))}
  assert.deepEqual(M.totals,total)
  for(const [k,v] of Object.entries(total))assert.ok(v<=M.budgets.total[k]&&M.budgets.total[k]<=v*1.1,k)
})

test('the files match the record',{skip:existsSync(dir)?false:'asset files are not on this PC: '+dir},()=>{
  for(const a of M.assets){
    const here=join(dir,a.id),read=f=>readFileSync(join(here,f))
    const found=[...readdirSync(here).filter(n=>n!=='textures'&&n!=='PROVENANCE.json'),...readdirSync(join(here,'textures')).map(n=>'textures/'+n)]
    assert.deepEqual(found.sort(),a.files.map(f=>f.path).sort(),a.id)
    for(const f of a.files){
      const b=read(f.path)
      assert.equal(b.length,f.bytes,a.id+' '+f.path)
      assert.equal(createHash('sha256').update(b).digest('hex'),f.sha256,a.id+' '+f.path)
      if(f.path.endsWith('.jpg'))assert.deepEqual(jpegSize(b),f.pixels)
    }
    const g=JSON.parse(read(a.main))
    assert.deepEqual(geometry(g),{triangles:a.triangles,drawCalls:a.drawCalls},a.id)
    // A model may name only its own recorded files.
    const named=[...g.buffers,...g.images||[]].map(x=>x.uri),listed=new Set(a.files.map(f=>f.path))
    for(const uri of named)assert.ok(listed.has(uri),a.id+' names '+uri)
    assert.deepEqual(g.extensionsRequired||[],a.extensionsRequired)
  }
})
