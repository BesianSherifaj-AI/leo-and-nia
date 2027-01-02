import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFile,readdir} from 'node:fs/promises'
import test from 'node:test'

const root=new URL('../../library/',import.meta.url)
const read=path=>readFile(new URL(path,root))
const hash=data=>createHash('sha256').update(data).digest('hex')
const manifest=await read('PACKAGE-SHA256SUMS')
const {version,models}=JSON.parse(await read('index.json'))
const credits=await read('CREDITS.md')

test('all fifty indexed files match the approved package checksums',async()=>{
  assert.equal(hash(manifest.toString().replace(/\r\n/g,'\n')),'7a005f9e47fb07d66001f20594787614fa24fe011ce53606edb090cc699561ac')
  const sums=new Map(manifest.toString().trim().split(/\r?\n/).map(line=>{
    const [sum,file]=line.split(' *')
    return [file,sum]
  }))
  assert.equal(version,1)
  assert.equal(models.length,50)
  assert.equal(new Set(models.map(m=>m.id)).size,50)
  assert.deepEqual(models.map(m=>m.file).sort(),[...sums.keys()].sort())
  for(const m of models){
    assert.match(m.file,/^[a-z0-9-]+\/[a-zA-Z0-9_-]+\.glb$/)
    assert.match(m.id,/^[a-zA-Z0-9_-]+$/)
    const glb=await read(m.file)
    assert.equal(hash(glb),sums.get(m.file),m.id)
    assert.equal(m.sha256,sums.get(m.file))
    assert.equal(m.bytes,glb.length)
    assert.equal(glb.toString('ascii',0,4),'glTF')
    assert.equal(glb.readUInt32LE(4),2)
    assert.equal(glb.readUInt32LE(8),glb.length)
    assert.equal(glb.toString('ascii',16,20),'JSON')
    const doc=JSON.parse(glb.toString('utf8',20,20+glb.readUInt32LE(12)))
    let triangles=0
    for(const mesh of doc.meshes)for(const prim of mesh.primitives){
      assert.equal(prim.mode??4,4)
      triangles+=doc.accessors[prim.indices].count/3
    }
    assert.equal(triangles,m.triangles,m.id)
  }
})

test('source credit and preservation notes accompany every model',async()=>{
  for(const m of models){
    const folder=m.file.split('/')[0]
    const provenance=JSON.parse(await read(folder+'/PROVENANCE.json'))
    assert.equal(provenance.id,m.id)
    assert.equal(provenance.title,m.name)
    assert.equal(provenance.source,m.source)
    assert.equal(m.source,'https://polyhaven.com/a/'+m.id)
    assert.deepEqual(provenance.authors,m.authors)
    assert.ok(m.authors.length)
    assert.equal(provenance.licence,m.licence)
    assert.equal(m.licence,'CC0-1.0')
    assert.ok(credits.includes('['+m.name+']('+m.source+') | '+m.authors.join(', ')))
    assert.ok(provenance.geometry)
    assert.ok(provenance.originals.length)
    assert.equal(provenance.package.sha256,m.sha256)
  }
})

test('the entire library fits in ten decimal megabytes',async()=>{
  async function bytes(dir){
    let size=0
    for(const entry of await readdir(dir,{withFileTypes:true})){
      assert.ok(entry.isDirectory()||entry.isFile())
      const url=new URL(entry.name+(entry.isDirectory()?'/':''),dir)
      size+=entry.isDirectory()?await bytes(url):(await readFile(url)).length
    }
    return size
  }
  assert.ok(await bytes(root)<10_000_000)
})
