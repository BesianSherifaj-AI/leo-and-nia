import assert from 'node:assert/strict'
import {readFileSync,statSync} from 'node:fs'
import {inflateSync} from 'node:zlib'
import {createWorld,enqueue,tick} from '../web/engine.js'
import {compile} from '../web/agent.js'
import {look} from '../web/cast.js'
import {garments,wear} from '../web/wardrobe.js'
import {wardrobeAction,wardrobeView,fitting} from '../web/garmentState.js'

const s=createWorld(),leo=s.cast.Leo,nia=s.cast.Nia
const decide=(text,n='Leo')=>wardrobeAction(s,n,text)
assert.equal(wardrobeView(s,'Leo').wardrobe,undefined)
assert.equal(decide('put shirt').ok,false)
const step=compile(s,'Leo',{do:'wardrobe',command:'open'})
assert.equal(step.ops.at(-1).target,'wardrobe')
enqueue(s,'Leo',step.ops)
for(let i=0;i<900;i++)tick(s,1/60)
assert.equal(wardrobeView(s,'Leo').wardrobe,undefined)
assert.ok(decide('look').ok)
assert.ok(wardrobeView(s,'Leo').wardrobe,s.people.Leo.touch)
assert.equal(leo.look.wear,undefined)
s.album=[{id:147,by:'Leo',lines:[[0,0,1,1,'#771344',.01]]}]
assert.ok(decide('design Lake tee #247266 checks long print=147').ok)
assert.equal(leo.look.wear,undefined)
assert.ok(decide('wear lake jeans boots').ok)
assert.equal(leo.look.wear.colours.tee.lines[0][4],'#771344')
assert.deepEqual(look(leo.look).wear.ids,['tee','jeans','boots'])
assert.equal(look({...leo.look,style:'short'}).wear.names.tee,'lake')
assert.ok(decide('put tee').ok)
assert.equal(leo.look.wear.names.tee,'tee')
assert.equal(leo.look.wear.colours.tee?.lines,undefined)
assert.ok(decide('put lake').ok)
assert.equal(leo.look.wear.colours.tee.lines[0][4],'#771344')
assert.ok(!decide('lend lake Nia').ok)
assert.ok(decide('fold lake').ok)
assert.ok(decide('lend lake Nia').ok)
assert.ok(!decide('put lake').ok)
assert.equal(nia.look.wear,undefined)
Object.assign(s.people.Nia,fitting)
assert.ok(decide('put leo-lake','Nia').ok)
assert.ok(!decide('return leo-lake','Nia').ok)
assert.ok(decide('off leo-lake','Nia').ok)
assert.equal(nia.look.wear,null)
assert.ok(decide('return leo-lake','Nia').ok)
assert.ok(decide('put lake').ok)
const old=JSON.stringify(leo.look)
for(const ids of [['unknown'],['tee','blouse'],['suit','jeans'],['sun'],['constructor'],['boots','boots']])assert.ok(!wear(leo,ids,{}).ok)
assert.equal(JSON.stringify(leo.look),old)
assert.ok(wear(leo,[]).ok)
assert.equal(leo.look.wear,null)
const rack=garments()
assert.equal(new Set(rack.map(g=>g.id)).size,rack.length)
assert.deepEqual(rack.map(g=>g.id).sort(),'boots chinos hoodie jeans knit-top pullover slim-jeans sneakers summer-dress tee training-shirt training-shorts'.split(' '))
assert.ok(!wear({},['scarf']).ok)
const mirror=wardrobeView(s,'Leo').wardrobe
assert.ok(mirror.contents.includes('slim-jeans')&&!mirror.contents.includes('blazer'))
// Retired designs stay intact in older snapshots, but the rack, loans and
// prompt must not point to cuts that the renderer no longer accepts.
const before=structuredClone(leo.rack)
leo.rack.designs.legacy={id:'scarf'}
leo.rack.borrowed.earlier={id:'blazer'}
leo.rack.folded.push('scarf','legacy')
const archived=wardrobeView(s,'Leo').wardrobe
assert.ok(!archived.designs.includes('legacy')&&!archived.borrowed.includes('earlier'))
assert.deepEqual(archived.folded.filter(k=>k==='scarf'||k==='legacy'),[])
assert.ok(!decide('put legacy').ok)
leo.rack=before

const styles=rack.filter(g=>g.kinds[0]==='top').map(g=>({...g,id:g.id+'-sleeve',base:g.id}))
let most=0,total=0
for(const g of [...rack,...styles]){
  const path=new URL('../web/models/wear/'+g.id+'.bin',import.meta.url)
  const size=statSync(path).size
  most=Math.max(most,size);total+=size
  assert.ok(size<=1500000)
  const buf=inflateSync(readFileSync(path))
  const h=buf.readUInt32LE(0)
  const meta=JSON.parse(buf.toString('utf8',4,h+4))
  assert.equal(meta.studio,2)
  assert.equal(meta.stride,36)
  if(g.base)assert.equal(meta.base,g.base)
  else if(!g.kinds.includes('shoes'))assert.deepEqual(meta.poses,['Sitting','Deep squat','Overhead','Running'])
  for(const key of ['id','sizes','fabric','layer','hides','kinds','colours'])assert.deepEqual(meta[key],g[key])
  let n=h+4
  for(let i=0;i<6;i++){
    const count=buf.readUInt32LE(n),len=buf.readUInt32LE(n+4)
    assert.ok(count>0&&len%3===0&&len>0)
    n+=8
    const moved=[false,false,false,false]
    for(let k=0;k<count;k++,n+=meta.stride){
      assert.equal(buf[n+14]+buf[n+15]+buf[n+16]+buf[n+17],255)
      assert.ok(buf[n+10]<meta.bones.length)
      for(let j=0;j<4;j++)if(buf[n+23+4*j])moved[j]=true
    }
    if(['top','bottom','outer','full'].includes(g.kinds[0]))assert.ok(moved.every(Boolean),g.id+' missing pose response on row '+i)
    for(let k=0;k<len;k++,n+=2)assert.ok(buf.readUInt16LE(n)<count)
  }
  assert.equal(n,buf.length)
}
assert.ok(total<25_000_000)
console.log('Wardrobe, fitting station, design, lending, folding and coverage pass.',rack.length,'pieces.',{most,total})
