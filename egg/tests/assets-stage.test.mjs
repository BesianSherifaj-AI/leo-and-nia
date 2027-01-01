// The preview package of Hub #23: fifty CC0 models with one 512 px colour picture each, loaded in stages on the processor only.
// Each file goes through egg/imports.py MadeStore.put, then placeImported, tick and the imported-object view (fixtures/assets/stage-load.mjs).
// The room's caps (8 objects, 90,000 triangles) are unchanged and still refuse the ninth object; larger stages use a second copy of the
// placement module that exists only inside the test process. Not proved here: frame time, real texture memory and looks on a graphics card.
// LEONIA_STAGE_DIR names another package folder, LEONIA_PYTHON another Python, LEONIA_STAGE_REPORT a JSON file for the table,
// LEONIA_STAGE_ROUNDS the number of repeats for the report.
import assert from 'node:assert/strict'
import test from 'node:test'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {existsSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createWorld,upgrade} from '../web/engine.js'
import {MADE_LIMIT,MADE_TRIANGLES,placeImported,readMadeMesh} from '../web/imports.js'

const M=JSON.parse(readFileSync(new URL('./fixtures/assets/poly-haven-50.json',import.meta.url),'utf8'))
const dir=process.env.LEONIA_STAGE_DIR||'D:/LeoNia-scratch/agents/asset-stage-out'
const skip=existsSync(dir)?false:'the 512 px package is not on this PC: '+dir
const python=process.env.LEONIA_PYTHON||(process.platform==='win32'?'py':'python3')
const sha=b=>createHash('sha256').update(b).digest('hex')
const sum=(list,f)=>list.reduce((n,a)=>n+f(a),0)
// A report also gets the same world without any model, to compare with.
const stages=[...(process.env.LEONIA_STAGE_REPORT?[0]:[]),8,16,24,32,40,50],rounds=+process.env.LEONIA_STAGE_ROUNDS||1
const egg=fileURLToPath(new URL('..',import.meta.url)),runner=fileURLToPath(new URL('./fixtures/assets/stage-load.mjs',import.meta.url))

const files=()=>M.assets.map(a=>{
  const folder=join(dir,a.family.replaceAll(' ','-')),note=JSON.parse(readFileSync(join(folder,'PROVENANCE.json'),'utf8'))
  return {a,note,path:join(folder,note.package.path)}
})
const HOST=`
import json, sys, time
from pathlib import Path
sys.path.insert(0, sys.argv[1])
import imports
store, rows = imports.MadeStore(sys.argv[2]), []
for path in json.load(sys.stdin):
    raw, start = Path(path).read_bytes(), time.perf_counter()
    try: asset = store.put("world/" + Path(path).name, raw)
    except imports.AssetError as exc: asset = {"refused": str(exc)}
    rows.append({"asset": asset, "ms": (time.perf_counter() - start) * 1000})
print(json.dumps({"limits": [imports.MAX_TRIANGLES, imports.MAX_BYTES, imports.MAX_TEXTURE], "rows": rows}))
`
function load(folder){
  const run=spawnSync(python,['-B','-c',HOST,egg,folder],{input:JSON.stringify(files().map(f=>f.path)),encoding:'utf8',maxBuffer:1<<26})
  assert.equal(run.status,0,run.error?.message||run.stderr)
  const out=JSON.parse(run.stdout)
  assert.deepEqual(out.limits,[60000,12000000,2048])
  return out.rows
}
const temporary=t=>{const folder=mkdtempSync(join(tmpdir(),'leonia-stage-'));t.after(()=>rmSync(folder,{recursive:true,force:true}));return folder}

test('the package is fifty recorded CC0 files with one 512 px picture each, and every one passes the unchanged importer',{skip},t=>{
  const list=files(),folder=temporary(t),rows=load(folder)
  assert.equal(list.length,50)
  for(const [i,{a,note,path}] of list.entries()){
    const raw=readFileSync(path),n=raw.readUInt32LE(12),g=JSON.parse(raw.subarray(20,20+n)),{asset}=rows[i]
    assert.equal(note.id,a.id);assert.equal(note.licence,'CC0-1.0');assert.equal(note.source,a.source);assert.deepEqual(note.authors,a.authors)
    assert.deepEqual(note.originals,a.files.map(f=>({path:a.id+'/'+f.path,sha256:f.sha256})),a.id)
    assert.ok(note.changes.length,a.id)
    assert.equal(note.package.sha256,sha(raw),a.id);assert.equal(note.package.bytes,raw.length)
    assert.equal(g.images.length,1,a.id);assert.ok(!g.buffers[0].uri&&!g.images[0].uri,a.id+' is not self-contained')
    assert.equal(asset.refused,undefined,a.id+': '+asset.refused)
    assert.ok(asset.triangles<=a.triangles&&asset.triangles>=a.triangles*.99,a.id)
    const data=readFileSync(join(folder,asset.hash)),mesh=readMadeMesh(data.buffer.slice(data.byteOffset,data.byteOffset+data.length)),picture=Buffer.from(mesh.image)
    let size
    if(mesh.mime==='image/png')size=[picture.readUInt32BE(16),picture.readUInt32BE(20)]
    else for(let p=2;!size;p+=2+picture.readUInt16BE(p+2))if([0xc0,0xc1,0xc2].includes(picture[p+1]))size=[picture.readUInt16BE(p+7),picture.readUInt16BE(p+5)]
    assert.deepEqual(size,[512,512],a.id)
  }
  assert.ok(sum(list,f=>f.note.package.bytes)<9_500_000)
})

test('the room still refuses the ninth imported object, and ninety thousand triangles',{skip},t=>{
  assert.deepEqual([MADE_LIMIT,MADE_TRIANGLES],[8,90000])
  const rows=load(temporary(t)).map(r=>r.asset)
  const fill=list=>{const s=upgrade(createWorld());let held=0
    Object.assign(s.people.Leo,{x:-.6,y:0,z:1.75,yaw:0});Object.assign(s.people.Nia,{x:1.6,y:0,z:.8,yaw:0})
    for(const a of list){const r=placeImported(s,'Leo',a,{size:.05,place:'nearby'});if(!r.ok)return [held,r.text];held++}}
  const [few,why]=fill([...rows].sort((a,b)=>a.triangles-b.triangles))
  assert.equal(few,8,why);assert.match(why,/^The room holds up to 8 imported objects/)
  const [heavy,reason]=fill([...rows].sort((a,b)=>b.triangles-a.triangles))
  assert.ok(heavy<8);assert.match(reason,/^The room holds up to 90000 imported triangles/)
})

test('8, 16, 24, 32, 40 and 50 models stand in a test world, one drawn mesh and one picture each',{skip},t=>{
  const folder=temporary(t),rows=load(folder)
  writeFileSync(join(folder,'assets.json'),JSON.stringify(rows.map(r=>r.asset)))
  const report=[]
  for(let round=0;round<rounds;round++)for(const count of stages){
    const run=spawnSync(process.execPath,['--expose-gc',runner,folder,String(count),rounds>1?'1200':'120'],{encoding:'utf8',maxBuffer:1<<26})
    assert.equal(run.status,0,run.stderr)
    const r=JSON.parse(run.stdout.trim().split('\n').at(-1)),triangles=sum(rows.slice(0,count),x=>x.asset.triangles)
    assert.deepEqual(r.caps,[8,90000]);assert.equal(r.heldWithGameCaps,Math.min(8,count))
    assert.equal(r.placed,count);assert.ok(r.settled,count+' did not rest on the ground');assert.ok(r.walked>1,'Leo did not walk')
    if(count>8)assert.match(r.overGameCaps,/^The room holds up to 8 imported objects/);else assert.equal(r.overGameCaps,'')
    assert.deepEqual([r.meshes,r.textures,r.pictures,r.triangles],[count,count,count,triangles])
    assert.equal(r.geometryBytes,triangles*60);assert.equal(r.textureBytes,count*1398100)
    report.push({round,...r,importMs:sum(rows.slice(0,count),x=>x.ms),fileBytes:sum(files().slice(0,count),f=>f.note.package.bytes),storedBytes:sum(rows.slice(0,count),x=>x.asset.bytes)})
  }
  if(process.env.LEONIA_STAGE_REPORT)writeFileSync(process.env.LEONIA_STAGE_REPORT,JSON.stringify({stages:report,imports:rows.map(({asset,ms})=>({name:asset.name,ms,triangles:asset.triangles,sourceSize:asset.sourceSize}))},null,1)+'\n')
})
