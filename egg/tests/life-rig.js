// Free time, creations and audience input. No model, browser or server.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'

export function rig({brain,seed=3,ready=!!brain}={}){
  let q=seed*7919;const random=()=>((q=(Math.imul(q,1664525)+1013904223)>>>0)/4294967296)
  const s=createWorld(),spoken=[];s.rng=seed
  for(const m of Object.values(s.minds))m.initiative=true
  const life=createLife(s,{brain:brain||(async()=>{throw Error('no model')}),ready:()=>ready,demo:()=>!ready,picture:()=>'data:image/jpeg;base64,AA==',eyes:()=>null,engaged:()=>false,changed(){},speak:r=>spoken.push(r),random})
  const run=async(seconds,each)=>{for(let t=0;t<seconds;t+=.05){tick(s,.05);life.step();if(brain)await null;each?.();}}
  return {s,life,run,spoken}
}

// A small stand-in for a mind. Each test replaces the answers it cares about.
export const mind=answers=>{const asked=[];return {asked,brain:async(kind,c)=>{asked.push([kind,c]);const a=answers[kind];if(!a)return {say:'',gesture:'none',stay:false,then:'finished',text:'Quiet.',cell:c.free?.[0],next:c.options?.at(-1),do:'nothing',minutes:0};return typeof a==='function'?a(c):a}}}

// Separate entry points let each long simulation run in its own process.
export function autopilot(seed){
  test('Autopilot stays busy and fills the world, seed '+seed,async t=>{
    // Demo choices can use ambient randomness as well as the rig's random stream.
    let ambient=seed
    t.mock.method(Math,'random',()=>((ambient=(Math.imul(ambient,1664525)+1013904223)>>>0)/4294967296))
    const {s,run}=rig({seed}),still={Leo:0,Nia:0},kinds=new Set();let longest=0
    await run(2400,()=>{for(const n of ['Leo','Nia']){
      const p=s.people[n];still[n]=p.action||p.queue.length?0:still[n]+.05;longest=Math.max(longest,still[n])
      if(s.minds[n].doing)kinds.add(s.minds[n].doing.kind)
      assert.ok(Number.isFinite(p.x+p.y+p.z)&&Math.hypot(p.x,p.z)<62)
    }})
    assert.ok(longest<30,'idle for '+longest.toFixed(1)+' s')
    assert.ok(kinds.size>=9,[...kinds].join())
    assert.ok(s.world.length>=1&&s.gallery.length>=1)
    const length=JSON.stringify(s).length
    // A ceiling for the kept pictures (16 to 18 in the album, 6 on the wall) and the rest of the world.
    // Since the pose repair seed 3 draws larger pictures: 620,406 characters with two album pictures fewer.
    assert.ok(length<700_000,'world snapshot has '+length+' characters')
  })
}
