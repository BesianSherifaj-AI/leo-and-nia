import assert from 'node:assert/strict'
import test from 'node:test'
import {createSound} from '../web/sound.js'
import {createWorld} from '../web/worldsound.js'

const param=()=>({value:0,setValueAtTime(v){this.value=v},setTargetAtTime(){},
  linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}})
class Graph{
  currentTime=0
  sampleRate=1000
  state='running'
  nodes=[]
  destination=this.node('destination')
  node(kind){
    const node={kind,edges:[],disconnected:0,gain:param(),frequency:param(),Q:param(),pan:param(),playbackRate:param(),
      connect(next){this.edges.push(next);return next},disconnect(){this.edges=[];this.disconnected++},
      start(at){this.startAt=at},stop(at){this.stopAt=at},finish(){this.onended?.()}}
    this.nodes.push(node)
    return node
  }
  createBiquadFilter(){return this.node('filter')}
  createGain(){return this.node('gain')}
  createStereoPanner(){return this.node('pan')}
  createConvolver(){return this.node('reverb')}
  createDynamicsCompressor(){return this.node('limiter')}
  createOscillator(){return this.node('oscillator')}
  createBufferSource(){return this.node('buffer')}
  createBuffer(_channels,length){return {duration:length/this.sampleRate,getChannelData:()=>new Float32Array(length)}}
}

test('horn snapshots deduplicate a present vehicle and replay a reintroduced vehicle',t=>{
  const ac=new Graph()
  t.after(()=>delete globalThis.AudioContext)
  globalThis.AudioContext=class{constructor(){return ac}}
  const sound=createSound('')
  sound.start()
  assert.ok(sound.running)
  const snap=(gear,session='a')=>sound.update({people:{},time:5,session,gear,paused:true})
  const vehicle={horn:5},horns=()=>ac.nodes.filter(q=>q.type==='sawtooth')
  snap({car:vehicle,other:vehicle})
  assert.equal(horns().length,4)
  snap({car:vehicle,other:vehicle})
  assert.equal(horns().length,4)
  snap({other:vehicle});snap({other:vehicle,car:vehicle})
  assert.equal(horns().length,6)
  snap({other:vehicle,car:vehicle},'b')
  assert.equal(horns().length,10)

  const [first,other]=horns(),gain=first.edges[0],bus=gain.edges[0]
  assert.ok(first.stopAt>first.startAt)
  first.finish()
  assert.deepEqual(first.edges,[])
  assert.deepEqual(gain.edges,[])
  assert.equal(bus.disconnected,0)
  assert.equal(other.edges[0].edges[0],bus)
})

test('a delayed grain keeps the shared spatial tail until the last source finishes',()=>{
  const ac=new Graph(),out=ac.node('effects'),music=ac.node('music')
  const world=createWorld(ac,out,music,{duration:3},()=>.5)
  const start=ac.nodes.length
  world.shot({kind:'splash',x:12,y:0,z:0})
  const batch=ac.nodes.slice(start)
  const sources=batch.filter(q=>q.kind==='oscillator'||q.kind==='buffer')
  assert.ok(sources.some(q=>q.kind==='buffer'))
  assert.ok(sources.some(q=>q.startAt>0))
  assert.ok(sources.length>1)
  sources.sort((a,b)=>a.stopAt-b.stopAt)
  const tail=sources.pop()
  const retained=[]
  for(let q=tail;q!==out;q=q.edges[0])retained.push(q)
  assert.ok(retained.some(q=>q.kind==='pan'))
  for(const q of sources)q.finish()
  assert.ok(retained.every(q=>q.edges.length===1),'the last scheduled tail remains connected')
  assert.ok(sources.every(q=>q.edges.length===0),'completed sources detach')
  tail.finish()
  assert.ok(batch.every(q=>q.disconnected===1),'all per-impact nodes disconnect exactly once')
  assert.equal(out.disconnected,0)
})
