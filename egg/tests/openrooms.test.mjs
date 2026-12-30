import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {judge} from '../web/micguard.js'

// What the recogniser wrote in eight calculated rooms while Leo and Nia spoke through a loudspeaker.
const {lines,rows}=JSON.parse(readFileSync(new URL('./open-mic-rooms.json',import.meta.url),'utf8'))
const decide=([,removed,text,from,to,voices])=>judge({text,from,to,now:to+1500,names:['Leo','Nia'],things:['ball'],removed:!!removed,talking:true,
  voices:voices.map(v=>v.slice(0,2)),said:[...new Set(voices.map(v=>lines[v[2]]))].join(' '),
  near:voices.filter(v=>v[1]>=from-1500&&v[0]<=to).map(v=>lines[v[2]]).join(' ')}).do
const count=(who,removed)=>{const n={};for(const row of rows)if(row[6]===who&&row[1]===removed){const d=decide(row);n[d]=(n[d]||0)+1}return n}

test('no line of Leo or Nia ever goes out as his order, with and without the echo removal of the browser',()=>{
  const wrong=rows.filter(row=>row[6]===-1&&['send','join'].includes(decide(row)))
  assert.deepEqual(wrong.map(row=>[row[0],row[1],row[2]]),[])
  assert.ok(rows.filter(row=>row[6]===-1).length>200)
})
test('most of what he says in quiet or just after a line goes out by itself',t=>{
  const on=count(1,1),off=count(1,0)
  t.diagnostic('his right sentences, echo removal on '+JSON.stringify(on)+', off '+JSON.stringify(off)+'; residents '+JSON.stringify([count(-1,1),count(-1,0)]))
  assert.ok(on.send>=105,JSON.stringify(on))
})
