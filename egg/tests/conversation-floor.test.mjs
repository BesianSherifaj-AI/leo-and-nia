import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {depart,floor,heardName,roomFor} from '../web/conversation.js'

// An established two-person conversation, long after Leo passed in silence.
// Only the orphaned invitation differs between the two runs.
async function play(orphan){
  const s=createWorld(),calls=[]
  s.settings.auto=true
  s.time=4250
  s.serial=Math.max(s.serial,25)
  s.rng=3
  const {Leo,Nia}=s.minds
  for(const m of [Leo,Nia]){
    m.initiative=true
    m.asks=[]
    m.pending=[]
    delete m.pair
  }
  const common={kind:'talk',mine:true,roomy:true,at:2884,pending:false}
  const room=Leo.doing={...common,with:'Nia',members:['Leo','Nia'],lines:[],
    spoke:2884,last:'Leo',turn:1,quiet:3,pause:3}
  Nia.doing={...common,with:'Leo',guest:true}
  if(orphan)Nia.pair={id:24,goal:{kind:'talk',data:{with:'Leo'}},mate:'Leo'}

  const life=createLife(s,{
    ready:()=>true,model:()=>({provider:'vast',ready:true,sees:false,isolated:true,generation:1,room:48000}),
    engaged:()=>false,eyes:()=>null,changed(){},random:()=>.33,
    brain:async(kind,c)=>{
      calls.push({kind,name:c.name,turn:c.turn})
      if(kind!=='line')return {mode:'pass'}
      return c.name==='Nia'?{say:'Did the rain stop?'}:{say:'Only for a minute.',then:'finished'}
    }
  })
  assert.equal(roomFor(s,'Nia'),room)
  assert.equal(floor(room,s.time),'Nia')
  assert.ok(s.time-room.spoke>room.pause)
  // Run actual game and activity ticks. The model boundary is the only
  // source of words. No call to join(), passFloor() or direct dispatch.
  for(let i=0;i<400&&calls.filter(c=>c.kind==='line').length<2;i++){
    tick(s,.05)
    life.step(.05)
    await new Promise(resolve=>setImmediate(resolve))
  }
  const turns=calls.filter(c=>c.kind==='line').map(c=>[c.name,c.turn])
  assert.deepEqual(turns,[['Nia',1],['Leo',2]],
    'The guest must get the next turn and give it back in the same conversation')
  assert.equal(Nia.pair?.id,orphan?24:undefined,'A floor change alone must not cancel an invitation')
  assert.equal(room.turn,3)
  assert.deepEqual(s.chat.filter(row=>row.channel==='Room').map(row=>[row.from,row.text]),
    [['Nia','Did the rain stop?'],['Leo','Only for a minute.']])
  assert.equal(calls.some(c=>c.kind==='asked'||c.kind==='choose'),false)
}
test('the guest takes the open floor in an ordinary two-person conversation',()=>play(false))
test('a stale outgoing invitation cannot block the guest in an existing conversation',()=>play(true))

test('hearing a name treats punctuation literally',()=>{
  const room={listeners:{'Nia (Jr.)':{until:20}}}
  heardName(room,'Nia (Jr.)','Nia Jr, did you hear?')
  assert.equal(room.listeners['Nia (Jr.)'].until,20)
  heardName(room,'Nia (Jr.)','Nia (Jr.), did you hear?')
  assert.equal(room.listeners['Nia (Jr.)'].until,0)
})

test('the floor follows a remaining guest when the host has already left',()=>{
  const room={kind:'talk',mine:true,id:9,members:['Leo','Nia','Mira','Sol'],turn:4}
  const work={kind:'draw'},guest={kind:'talk',mine:true,guest:true,with:'Leo'}
  const s={minds:{Leo:{doing:null},Nia:{doing:work},Mira:{doing:guest}}}
  depart(s,'Leo',room)
  assert.equal(s.minds.Nia.doing,work)
  assert.deepEqual(guest.members,['Mira'])
  assert.equal(guest.turn,4)
  assert.equal(roomFor(s,'Mira'),guest)
  s.minds.Mira.doing=null
  assert.doesNotThrow(()=>depart(s,'Mira',guest))
})
