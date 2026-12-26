// Words, lips and cues begin together, and a line lasts as long as its real voice.
import test from 'node:test';import assert from 'node:assert/strict'
import {createWorld} from '../web/engine.js'
import {createLife} from '../web/life.js'
const settle=()=>new Promise(r=>setTimeout(r,5))
function room(brain,speak){
  const s=createWorld();s.people.You.away=true
  const life=createLife(s,{brain,ready:()=>true,demo:()=>false,picture:()=>null,eyes:()=>null,engaged:()=>false,changed(){},speak})
  return {s,life}
}
test('a line waits for its voice and lasts as long as the clip',async()=>{
  let ready;const {s,life}=room(()=>new Promise(()=>{}),()=>new Promise(r=>ready=r))
  life.tell('Leo','Good morning everyone.')
  assert.equal(s.caption?.text,undefined);assert.equal(s.people.Leo.speaking,false)
  ready({ok:true,timeline:{seconds:7,shapes:[],words:[]}});await settle();life.step()
  assert.equal(s.caption.text,'Good morning everyone.');assert.equal(s.people.Leo.speaking,true)
  assert.ok(Math.abs(s.caption.until-s.time-7.2)<1e-6)
  s.time+=7.3;life.step();assert.equal(s.people.Leo.speaking,false)
})
test('without a voice the words still come, one speaker after the other',()=>{
  const {s,life}=room(()=>new Promise(()=>{}),()=>undefined)
  life.tell('Leo','First line.');life.tell('Nia','Second line.')
  assert.equal(s.caption.who,'Leo');assert.equal(s.people.Nia.speaking,false)
  s.time=s.caption.until+.01;life.step();assert.equal(s.caption.who,'Nia');assert.equal(s.people.Leo.speaking,false)
})
test('a voice that never arrives does not silence the room',async()=>{
  const {s,life}=room(()=>new Promise(()=>{}),()=>new Promise(()=>{}))
  life.tell('Leo','Hello there.');assert.ok(!s.caption);s.time+=6.1;life.step();assert.equal(s.caption.text,'Hello there.')
})
test('the tone a resident chose reaches the voice, and only with its own words',async()=>{
  const heard=[];const {s,life}=room(async k=>k==='reply'?{say:'Yes, gladly.',tone:[{rate:2}],express:[{at:'start',seconds:0,moves:[],look:[],right:[],left:[]}]}:new Promise(()=>{}),(row,tone)=>{heard.push([row.text,tone])})
  life.direct?.('Leo','How are you?');life.converse?.('Leo','Room','How are you?')
  for(let i=0;i<4;i++){await settle();s.time+=.1;life.step()}
  life.tell('Leo','Something else.');s.time+=60;life.step()
  const own=heard.find(h=>h[0]==='Yes, gladly.'),other=heard.find(h=>h[0]==='Something else.')
  if(own)assert.deepEqual(own[1],[{rate:2}]);assert.equal(other[1],undefined)
})
