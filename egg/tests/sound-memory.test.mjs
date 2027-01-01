import test from 'node:test'
import assert from 'node:assert/strict'

// Every map the sound module makes is recorded, so its size can be read from outside.
const Real=Map,made=[]
globalThis.Map=class extends Real{constructor(...a){super(...a);made.push(this)}}
const {createWorld}=await import('../web/worldsound.js')

const param=()=>({value:0,setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){},setTargetAtTime(){}})
const node=()=>({gain:param(),pan:param(),frequency:param(),Q:param(),playbackRate:param(),connect(){},disconnect(){},start(){},stop(){}})
const ac={currentTime:0,sampleRate:48000,createBiquadFilter:node,createStereoPanner:node,createGain:node,createOscillator:node,createBufferSource:node,createWaveShaper:node}

test('sound forgets things that left the world and still hears the ones that stay',()=>{
  made.length=0
  const world=createWorld(ac,node(),node(),{duration:3})
  let shots=0
  const make=ac.createOscillator;ac.createOscillator=()=>{shots++;return make()}
  for(let i=0;i<500;i++){
    ac.currentTime+=.02
    world.update({session:'a',time:i*.02,people:{},sky:{hour:12},items:{ball:{x:0,y:.1,z:0},['t'+i]:{x:1,y:1,z:1}}})
  }
  assert.ok(Math.max(...made.map(m=>m.size))<20,'largest memory: '+Math.max(...made.map(m=>m.size)))
  const before=shots
  for(const [i,y] of [1,.8,.5,.1,.1].entries()){
    ac.currentTime+=.1
    world.update({session:'a',time:10+i*.1,people:{},sky:{hour:12},items:{ball:{x:0,y,z:0}}})
  }
  assert.ok(shots>before,'a falling ball is still heard')
})
