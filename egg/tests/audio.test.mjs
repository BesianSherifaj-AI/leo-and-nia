import test from 'node:test'
import assert from 'node:assert/strict'
import {patch,performanceOf,sampleFor,transport,renderWav} from '../web/instruments.js'

test('synth controls accept words and numbers, and round-trip a saved patch',()=>{
  const p=patch({wave:'saw',attack:'slow',brightness:'warm',wobble:.17,echo:'dry'})
  assert.deepEqual(p,{wave:'sawtooth',attack:.4,brightness:.33,wobble:.17,echo:0})
  assert.deepEqual(patch(JSON.parse(JSON.stringify(p))),p)
  assert.throws(()=>patch({brightness:2}),/brightness/)
  assert.throws(()=>patch({wave:'none'}),/Wave/)
  assert.throws(()=>patch({volume:1}),/Unknown/)
  assert.throws(()=>patch({attack:null}),/attack/)
  assert.equal(patch('triangle').wave,'triangle')
})
test('humanisation is deterministic, bounded and preserves silence',()=>{
  const note=[0,60,.6,.75,'guitar','lead']
  const a=performanceOf(note)
  assert.deepEqual(performanceOf(note),a)
  assert.ok(a.delay>=0&&a.delay<=.005&&Math.abs(a.v-.75)<.04)
  assert.notDeepEqual(performanceOf([1,...note.slice(1)]),a)
  assert.equal(performanceOf([0,60,.6,0]).v,0)
})
test('sample selection uses touch and pitch without truncating a sustained note',()=>{
  const row={instrument:'guitar',midi:60,velocity:.2,buffer:{duration:1.1}}
  const loud={...row,velocity:.95},loop={...row,loop:[.4,.9]}
  assert.equal(sampleFor([row,loud],'guitar',60,.92,.6),loud)
  assert.equal(sampleFor([row,loud],'guitar',61,.22,.6),row)
  assert.equal(sampleFor([row],'guitar',62,.2,1.1),undefined)
  assert.equal(sampleFor([row,loop],'guitar',60,.2,2),loop)
  assert.equal(sampleFor([row],'guitar',70,.2,.25),undefined)
  assert.equal(sampleFor([{...row,instrument:'drums'}],'drums',61,.2,.25),undefined)
})
function fixture(){
  const ac={currentTime:8},played=[]
  const s={time:3,musicLevels:{piano:.4},tune:{at:3,id:1,length:2,levels:{piano:.8,bass:.5},
    notes:[[0,60,.8,.8],[.25,62,.2,.6,'guitar']]}}
  const rack={play(note,at){
    const sound={note,at,end:at+note[2],stop(){this.stopped=true}}
    played.push(sound);return sound
  },mix(levels){this.levels=levels}}
  const schedule=transport(ac,rack)
  return {ac,s,played,rack,step(dt=0,speed=1){ac.currentTime+=dt;s.time+=dt*speed;return schedule(s,speed,ac.currentTime-.01)}}
}
test('look-ahead respects speed, latency, release and mixer overrides',()=>{
  const {s,played,step,rack}=fixture()
  assert.equal(step(0,.5),true)
  assert.deepEqual(rack.levels,{piano:.4,bass:.5})
  assert.equal(played[0].note[2],1.6)
  assert.equal(played.length,1)
  step(.4,.5)
  assert.ok(Math.abs(played[1].at-8.484)<.000001)
  step(.03,.5);assert.equal(played.length,2)
  s.paused=true;assert.equal(step(),false)
  assert.ok(played.every(p=>p.stopped))
})
test('a join preserves an existing sustain, removal and stop silence the right players',()=>{
  const {s,played,step}=fixture()
  step()
  const duet=[.15,46,.3,.6,'bass','2',{by:'Nia'}]
  s.tune={...s.tune,id:2,notes:[s.tune.notes[0],duet,...s.tune.notes.slice(1)]}
  step(.04)
  assert.deepEqual(played.map(p=>p.note[1]),[60,46])
  assert.ok(!played[0].stopped)
  s.tune={...s.tune,id:3,notes:s.tune.notes.filter(n=>n!==duet)}
  step(.02)
  assert.ok(!played[0].stopped&&played[1].stopped)
  s.tune.over=true
  assert.equal(step(),false);assert.ok(played[0].stopped)
})
test('a late viewer hears the remaining pedal but no past drum strikes',()=>{
  const {s,played,step}=fixture()
  s.tune.notes=[[0,60,.2,.8,'piano','1',{pedal:.6}],[0,36,.5,.8,'drums']]
  step(.3)
  assert.deepEqual(played.map(p=>p.note[1]),[60])
  assert.ok(Math.abs(played[0].note[2]+played[0].note[6].pedal-.5)<.001)
})
test('offline guards reject empty and unbounded input before audio allocation',async()=>{
  await assert.rejects(renderWav([]),/no notes/)
  await assert.rejects(renderWav([[0,61,610,.7]]),/minutes/)
  await assert.rejects(renderWav([[-.1,36,.1,.6,'drums','count',{count:true}]]),/no notes/)
  await assert.rejects(renderWav([[0,61,Infinity,.7]]),/timing/)
})
