import assert from 'node:assert/strict'
import test from 'node:test'
import {record} from '../web/activities.js'
import {createWorld} from '../web/engine.js'
import {createFollowing,installReturn} from '../web/return.js'

// Match worker.publicLife() + broadcast(), after remote.js has merged a packet.
function rig(){
  const s=createWorld(),watch=createFollowing()
  const snapshot=()=>({
    time:s.time,minds:{Leo:{},Nia:{}},events:s.events.slice(-24),plot:s.plot,makes:s.grid.makes
  })
  const update=()=>watch.update(snapshot())
  const add=(who,kind,text,extra)=>{s.time+=1;record(s,who,kind,text,extra)}
  update()
  return {s,watch,snapshot,update,add}
}

test('no DOM or snapshot access with all five sections switched off',()=>{
  const off=installReturn({features:{chronicle:false,clips:false,together:false,creations:false,following:false}})
  off.update(new Proxy({},{get(){throw Error('unexpected snapshot access')}}))
  off.destroy()
})
test('place window, actor filter, duplicate merges, read and stop',()=>{
  const {watch,add,update}=rig()
  add('Nia','garden','planted a tomato')
  add('Leo','score','scored a basket · 1 of 3')
  assert.equal(update(),false)
  assert.ok(watch.select('place:garden'))
  assert.deepEqual(watch.rows.map(e=>e.detail),['planted a tomato'])
  assert.equal(watch.unread,0)
  add('Leo','garden','watered the tomato');assert.equal(update(),true)
  assert.equal(watch.unread,1);assert.equal(update(),false)
  assert.equal(watch.rows.length,2)
  watch.read();assert.equal(watch.unread,0)
  assert.ok(watch.select('person:Leo'))
  assert.deepEqual(watch.rows.map(e=>e.detail),['watered the tomato','scored a basket'])
  add('Nia','gallery','');assert.equal(update(),false)
  assert.equal(watch.select(''),false)
  assert.deepEqual(watch.rows,[]);assert.equal(watch.selected,null)
  add('Leo','garden','');assert.equal(update(),false)
})
test('private, generic, chat, malformed and non-resident data never become rows',()=>{
  const {watch,add,update,snapshot}=rig()
  watch.select('person:Nia')
  for(const kind of ['request','thanks','ask','poll','note','__proto__','constructor','unknown'])add('Nia',kind,'SECRET')
  add('You','garden','planted a tomato');add(null,'weather','SECRET')
  add('Nia','garden','watered the SECRET',{ask:'SECRET'})
  add('Nia','draw','SECRET',{secret:true})
  add('Nia','garden','watered the tomato',{private:true})
  add('Nia','draw','SECRET')
  const s=snapshot()
  s.minds.Nia={get thought(){throw Error('read thought')}}
  s.events.push(null,{id:99,who:'Nia',at:NaN,kind:'garden'})
  Object.defineProperty(s,'h',{get(){throw Error('read host')}})
  watch.update(s)
  assert.equal(watch.rows.length,2);assert.ok(!JSON.stringify(watch.rows).includes('SECRET'))
  assert.equal(watch.choices.some(q=>q.label==='You'),false)
  s.plot={at:0,name:'SECRET',by:'Nia',cells:[[]],done:0,private:true}
  s.makes=[{at:0,id:1,name:'SECRET',by:'Nia',secret:true}]
  watch.update(s)
  assert.ok(!JSON.stringify(watch.choices).includes('SECRET'))
  assert.equal(update(),false)
})
test('plot progress is observed, never estimated or inferred from disappearance',()=>{
  const {s,watch,update}=rig()
  s.plot={at:0,by:'Leo',name:'River crossing',done:0,cells:Array(25).fill([])}
  update();const rug=watch.choices.find(q=>q.group==='Projects')
  watch.select(rug.key);assert.equal(watch.rows[0].detail,'0 of 25 blocks placed')
  s.time=3;s.plot.done=5;assert.equal(update(),true)
  assert.equal(watch.rows[0].detail,'5 of 25 blocks placed')
  s.plot.open=true;update()
  assert.equal(watch.rows[0].detail,'5 blocks placed')
  s.plot=null;update();assert.equal(watch.selected.missing,true)
  assert.equal(watch.rows.some(r=>/finished/i.test(r.detail)),false)
  s.plot={at:4,by:'Leo',name:'River crossing',done:1,total:3};s.time=4;update()
  assert.equal(watch.selected.missing,true)
})
test('outdoor projects with the same title are identified by site id, time and maker',()=>{
  const {s,watch,update}=rig()
  s.grid.makes=[1,2].map(id=>({id,by:'Leo',at:0,name:'Tower',open:true,idea:'SECRET'}))
  update()
  const projects=watch.choices.filter(p=>p.group==='Projects')
  assert.equal(projects.length,2)
  assert.ok(!JSON.stringify(projects).includes('SECRET'))
  watch.select(projects[0].key)
  s.grid.makes[0].done=true;assert.equal(update(),false)
  s.grid.makes[1].done=true;s.time=1;assert.equal(update(),true)
  assert.equal(watch.rows[0].detail,'Marked finished')
  assert.equal(watch.unread,1)
})
test('bounded on busy snapshots, no mutation and no cross-rewind matches',()=>{
  const {watch,add,snapshot,update}=rig()
  watch.select('person:Leo')
  for(let i=0;i<100;i++){add('Leo','garden','watered the tomato');update()}
  assert.equal(watch.rows.length,12);assert.equal(watch.unread,12)
  assert.deepEqual(watch.rows.map(e=>e.at),Array.from({length:12},(_,i)=>100-i))
  const snap=snapshot(),prior=structuredClone(snap)
  watch.update(Object.freeze(snap));assert.deepEqual(snap,prior)
  watch.update({...snap,time:0,events:[]})
  assert.equal(watch.selected,null);assert.deepEqual(watch.rows,[]);assert.equal(watch.unread,0)
  watch.clear();assert.equal(watch.choices.length,0)
})
