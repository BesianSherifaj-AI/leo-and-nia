// The fifty recorded models through the game's own import path, on the processor only:
//   egg/imports.py MadeStore.put (every check and limit), then readMadeMesh and placeImported of egg/web/imports.js.
// The downloads are .gltf with separate files and the importer takes one self-contained .glb, so each model is packed
// here with every byte of its buffer and pictures unchanged. Nothing is repaired: what the importer refuses stays refused.
// No browser, no graphics card: frame rate, real texture memory and looks are not proved here.
// LEONIA_ASSET_DIR names another folder for the files, LEONIA_PYTHON another Python, LEONIA_ASSET_REPORT a JSON file for the table.
import assert from 'node:assert/strict'
import test from 'node:test'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {existsSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createWorld,upgrade} from '../web/engine.js'
import {MADE_LIMIT,MADE_TRIANGLES,placeImported,readMadeMesh} from '../web/imports.js'

const M=JSON.parse(readFileSync(new URL('./fixtures/assets/poly-haven-50.json',import.meta.url),'utf8'))
const dir=process.env.LEONIA_ASSET_DIR||M.downloadsFolder
const skip=existsSync(dir)?false:'asset files are not on this PC: '+dir
const python=process.env.LEONIA_PYTHON||(process.platform==='win32'?'py':'python3')
const sha=b=>createHash('sha256').update(b).digest('hex')
const sum=(list,f)=>list.reduce((n,a)=>n+f(a),0)

const atlas='Use one embedded color atlas for the GLB.'
const extension='GLB references external data or an unsupported extension.'
const mixed='Give every GLB part the same color atlas, or export only vertex and material colors.'
// What the importer of this version refuses, and why. A change here is a change of the importer or of the files.
const refused={CashRegister_01:atlas,cassette_player:atlas,electric_stove:atlas,fancy_picture_frame_01:atlas,
  street_lamp_02:atlas,vintage_microwave:atlas,classic_laptop:mixed,
  lightbulb_01:extension,rubber_duck_toy:extension,wall_clock:extension}

const pad=(b,fill)=>Buffer.concat([b,Buffer.alloc((4-b.length%4)%4,fill)])
function pack(a){
  const read=f=>readFileSync(join(dir,a.id,f)),g=JSON.parse(read(a.main)),parts=[]
  let at=0
  const add=b=>{const start=at;b=pad(b,0);parts.push(b);at+=b.length;return start}
  assert.equal(g.buffers.length,1,a.id)
  assert.equal(add(read(g.buffers[0].uri)),0)
  for(const p of g.images||[]){
    const b=read(p.uri)
    p.bufferView=g.bufferViews.push({buffer:0,byteOffset:add(b),byteLength:b.length})-1
    delete p.uri
  }
  g.buffers=[{byteLength:at}]
  const text=pad(Buffer.from(JSON.stringify(g)),32),head=Buffer.alloc(20),bin=Buffer.alloc(8)
  head.write('glTF',0,'latin1');head.writeUInt32LE(2,4);head.writeUInt32LE(28+text.length+at,8)
  head.writeUInt32LE(text.length,12);head.write('JSON',16,'latin1')
  bin.writeUInt32LE(at,0);bin.write('BIN\0',4,'latin1')
  return Buffer.concat([head,text,bin,...parts])
}

// The store lives in a temporary folder that is removed at the end. The stored bytes come back over the pipe.
const HOST=`
import json, struct, sys, tempfile, time
sys.path.insert(0, sys.argv[1])
import imports
read, write = sys.stdin.buffer, sys.stdout.buffer
def send(row, data=b""):
    text = json.dumps(row).encode()
    write.write(struct.pack("<II", len(text), len(data)) + text + data)
send({"limits": [imports.MAX_TRIANGLES, imports.MAX_BYTES, imports.MAX_TEXTURE]})
with tempfile.TemporaryDirectory() as folder:
    store = imports.MadeStore(folder)
    while head := read.read(8):
        names, size = struct.unpack("<II", head)
        path, raw = read.read(names).decode(), read.read(size)
        start = time.perf_counter()
        try:
            asset, data = store.put(path, raw), b""
            data = (store.root / asset["hash"]).read_bytes()
        except imports.AssetError as exc:
            asset = {"refused": str(exc)}
        send({"asset": asset, "ms": round((time.perf_counter() - start) * 1000)}, data if "hash" in asset else b"")
`
function importer(files){
  const input=files.flatMap(([path,raw])=>{const h=Buffer.alloc(8),p=Buffer.from(path);h.writeUInt32LE(p.length,0);h.writeUInt32LE(raw.length,4);return [h,p,raw]})
  const run=spawnSync(python,['-B','-c',HOST,fileURLToPath(new URL('..',import.meta.url))],{input:Buffer.concat(input),maxBuffer:1<<29})
  assert.equal(run.status,0,run.error?.message||String(run.stderr))
  const rows=[]
  for(let b=run.stdout;b.length;){
    const text=b.readUInt32LE(0),data=b.readUInt32LE(4),end=8+text+data
    rows.push({...JSON.parse(b.subarray(8,8+text)),data:b.subarray(8+text,end)});b=b.subarray(end)
  }
  return rows
}
function world(){
  const s=upgrade(createWorld())
  Object.assign(s.people.Leo,{x:-.6,y:0,z:1.75,yaw:0});Object.assign(s.people.Nia,{x:1.6,y:0,z:.8,yaw:0})
  return s
}

test('all fifty models meet the real importer, and each is accepted or refused for the recorded reason',{skip},()=>{
  const files=M.assets.map(a=>['world/'+a.id+'.glb',pack(a)])
  // First as downloaded: a .gltf with files beside it is not an accepted kind at all.
  const loose=importer(M.assets.map(a=>['world/'+a.id+'.gltf',readFileSync(join(dir,a.id,a.main))]))
  const [limits,...answers]=importer(files)
  assert.deepEqual(limits.limits,[60000,12000000,2048])
  assert.equal(answers.length,50)
  for(const r of loose.slice(1))assert.equal(r.asset.refused,'Use GLB, OBJ, STL, PNG, JPG, WAV, OGG or Python.')

  const rows=M.assets.map((a,i)=>{
    const {asset,ms,data}=answers[i],pictures=a.files.filter(f=>f.pixels)
    const row={id:a.id,family:a.family,accepted:!asset.refused,reason:asset.refused||'',triangles:a.triangles,
      downloadedBytes:a.bytes,packedBytes:files[i][1].length,packedSha256:sha(files[i][1]),
      textures:pictures.length,textureMax:a.textureMax,importMs:ms}
    if(asset.refused)return row
    assert.equal(sha(data),asset.hash,a.id)
    const mesh=readMadeMesh(data.buffer.slice(data.byteOffset,data.byteOffset+data.length))
    assert.equal(mesh.positions.length,asset.triangles*9,a.id)
    assert.ok(asset.triangles<=a.triangles&&asset.triangles>=a.triangles*.99,a.id+' lost triangles: '+asset.triangles)
    // Only the colour picture is kept; the relief and roughness pictures are not part of an import.
    assert.equal(mesh.mime,'image/jpeg',a.id);assert.ok(mesh.image.byteLength>0,a.id)
    const library=placeImported(world(),'Leo',asset,{place:'library'})
    assert.ok(library.ok,a.id+': '+library.text)
    const s=world(),placed=placeImported(s,'Leo',asset,{size:.4,place:'nearby'})
    assert.ok(placed.ok,a.id+': '+placed.text)
    assert.equal(s.things.at(-1).made.hash,asset.hash)
    return {...row,asset,storedTriangles:asset.triangles,storedBytes:asset.bytes,storedPictureBytes:mesh.image.byteLength,
      storedSha256:asset.hash,sizeM:+asset.sourceSize.toFixed(3)}
  })
  const taken=rows.filter(r=>r.accepted)
  assert.deepEqual(Object.fromEntries(rows.filter(r=>!r.accepted).map(r=>[r.id,r.reason])),refused)
  assert.equal(taken.length,40)

  // One room, smallest first, small enough to find a place: the room's own limits stop it, and they are unchanged.
  assert.deepEqual([MADE_LIMIT,MADE_TRIANGLES],[8,90000])
  const s=world(),order=[...taken].sort((a,b)=>a.triangles-b.triangles)
  let held=0,stop=''
  for(const r of order){const p=placeImported(s,'Leo',r.asset,{size:.05,place:'nearby'});if(!p.ok){stop=p.text;break}held++}
  assert.equal(held,8,stop);assert.match(stop,/^The room holds up to 8 imported objects/)

  const totals={accepted:taken.length,refused:rows.length-taken.length,triangles:sum(taken,r=>r.storedTriangles),
    packedBytes:sum(taken,r=>r.packedBytes),storedBytes:sum(taken,r=>r.storedBytes),storedPictureBytes:sum(taken,r=>r.storedPictureBytes),
    heldInOneRoom:held,stoppedBy:stop}
  if(process.env.LEONIA_ASSET_REPORT)writeFileSync(process.env.LEONIA_ASSET_REPORT,
    JSON.stringify({limits:{triangles:60000,bytes:12000000,texturePixels:2048,MADE_LIMIT,MADE_TRIANGLES},totals,rows:rows.map(({asset,...r})=>r)},null,1)+'\n')
})

// Compatible copies of the ten refused models. The originals stay as they are; each copy has a PROVENANCE.json beside it.
// LEONIA_COPIES_DIR names another folder, LEONIA_COPIES_REPORT a JSON file for the table of all fifty.
const copies=process.env.LEONIA_COPIES_DIR||'D:/LeoNia-scratch/agents/asset-copies-out'
const noCopies=skip||(existsSync(copies)?false:'the compatible copies are not on this PC: '+copies)
function open(glb){
  const n=glb.readUInt32LE(12);assert.equal(glb.readUInt32LE(8),glb.length)
  return {g:JSON.parse(glb.subarray(20,20+n)),bin:glb.subarray(28+n)}
}
// Every drawn part: where it stands, and which bytes of the file are its points, normals and corners.
const shape=g=>g.scenes[g.scene??0].nodes.map(i=>{const {name,mesh,rotation,translation,scale,matrix,children}=g.nodes[i]
  return {name,rotation,translation,scale,matrix,children,parts:g.meshes[mesh].primitives.map(p=>[p.attributes.POSITION,p.attributes.NORMAL,p.indices]
    .map(k=>[g.accessors[k],g.bufferViews[g.accessors[k].bufferView]]))}})
const count=g=>sum(shape(g),n=>sum(n.parts,p=>p[2][0].count/3))

test('forty originals and ten compatible copies all pass the unchanged importer',{skip:noCopies},()=>{
  for(const a of M.assets)for(const f of a.files)assert.equal(sha(readFileSync(join(dir,a.id,f.path))),f.sha256,a.id+'/'+f.path)
  const list=M.assets.map(a=>{
    if(!refused[a.id])return {a,raw:pack(a)}
    const folder=join(copies,a.family.replaceAll(' ','-')),note=JSON.parse(readFileSync(join(folder,'PROVENANCE.json'),'utf8'))
    const raw=readFileSync(join(folder,note.copy.path))
    assert.equal(note.id,a.id);assert.equal(note.licence,'CC0-1.0');assert.equal(note.source,a.source);assert.deepEqual(note.authors,a.authors)
    assert.deepEqual(note.originals,a.files.map(f=>({path:a.id+'/'+f.path,sha256:f.sha256})),a.id)
    assert.equal(note.copy.sha256,sha(raw),a.id);assert.ok(note.changes.length,a.id)
    const {g,bin}=open(raw),was=JSON.parse(readFileSync(join(dir,a.id,a.main))),old=readFileSync(join(dir,a.id,was.buffers[0].uri))
    assert.ok(bin.subarray(0,old.length).equals(old),a.id+' geometry bytes')
    assert.deepEqual(shape(g),shape(was),a.id);assert.equal(count(g),a.triangles,a.id)
    return {a,raw,note}
  })
  assert.equal(list.filter(r=>r.note).length,10)
  const [limits,...answers]=importer(list.map(r=>['world/'+r.a.id+'.glb',r.raw]))
  assert.deepEqual(limits.limits,[60000,12000000,2048])
  const rows=list.map(({a,raw,note},i)=>{
    const {asset,data,ms}=answers[i],row={id:a.id,family:a.family,from:note?'copy':'original',accepted:!asset.refused,reason:asset.refused||'',
      triangles:a.triangles,packedBytes:raw.length,packedSha256:sha(raw),importMs:ms}
    if(asset.refused)return row
    // The importer itself leaves out triangles without any area; nothing else may go missing.
    assert.ok(asset.triangles<=a.triangles&&asset.triangles>=a.triangles*.99,a.id+' lost triangles: '+asset.triangles)
    const mesh=readMadeMesh(data.buffer.slice(data.byteOffset,data.byteOffset+data.length))
    assert.ok(mesh.image.byteLength>0,a.id)
    const placed=placeImported(world(),'Leo',asset,{size:.4,place:'nearby'})
    assert.ok(placed.ok,a.id+': '+placed.text)
    return {...row,storedTriangles:asset.triangles,storedBytes:asset.bytes,storedPictureBytes:mesh.image.byteLength,storedSha256:asset.hash,
      changes:note?.changes,lost:note?.lost}
  })
  if(process.env.LEONIA_COPIES_REPORT)writeFileSync(process.env.LEONIA_COPIES_REPORT,JSON.stringify(rows,null,1)+'\n')
  assert.deepEqual(rows.filter(r=>!r.accepted).map(r=>[r.id,r.reason]),[])
})
