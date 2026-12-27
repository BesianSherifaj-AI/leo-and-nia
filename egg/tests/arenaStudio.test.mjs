import assert from 'node:assert/strict'
import {arenaControl,arenaCommand,arenaInfo,arenaDesk,arenaPublic,arenaTick,crowd} from '../web/arena.js'
import {games} from '../web/arenaMatch.js'
import {arenaSite} from '../web/places.js'

// In-memory state only. Studio and resident commands use separate entry points.
const players=['Lee','Kay']
const person=x=>({x:arenaSite.x+x,y:0,z:arenaSite.z})
const room=()=>({arenaSite,time:0,minds:{Lee:{},Kay:{},Sam:{}},
  people:{Lee:person(-1),Kay:person(1),Sam:{...person(2),away:true},You:person(3)}})
const invite=(s,game='quiz',pair=players)=>arenaControl(s,{op:'invite',game,players:pair})
const host=(s,op,id=s.arena.match.id)=>arenaControl(s,{op,id})
const act=(s,i,command)=>arenaCommand(s,players[i],command)
const tick=(s,t)=>{s.time+=t;arenaTick(s,t)}
const yes=r=>assert.ok(r.ok,r.text)
const no=r=>assert.equal(r.ok,false,r.text)
function setup(s,game){
  yes(invite(s,game))
  const m=s.arena.match
  no(host(s,'accept'));no(host(s,'ready'));no(host(s,'start'))
  assert.deepEqual(m.accepted,[false,false])
  yes(act(s,1,'accept'));no(act(s,1,'accept'));no(act(s,0,'ready'))
  assert.equal(m.phase,'invited')
  assert.match(arenaInfo(s,'Lee').text,/can accept, refuse/)
  yes(act(s,0,'accept'))
  assert.deepEqual(m.ready,[false,false])
  yes(act(s,0,'ready'));no(host(s,'start'))
  yes(act(s,1,'ready'));tick(s,4)
  assert.equal(m.phase,'setup')
  assert.deepEqual(arenaDesk(s).inPlace,[true,true])
  return m
}
{
  const s=room()
  no(invite({...s,arenaSite:null}))
  no(invite(s,'unknown'))
  for(const other of ['Lee','You','Sam','Missing','constructor'])no(invite(s,'quiz',['Lee',other]))
  for(const game of games){
    yes(invite(s,game))
    no(invite(s))
    assert.match(arenaInfo(s,'Kay').text,/host invites Lee and Kay/)
    yes(host(s,'end'))
  }
  for(const i of [0,1]){
    yes(invite(s));yes(act(s,1-i,'accept'));yes(act(s,i,'refuse'))
    assert.equal(s.arena.match.phase,'closed')
    no(host(s,'start'))
  }
  yes(invite(s));tick(s,121)
  assert.equal(s.arena.match.phase,'closed')
  assert.equal(s.arena.history,undefined)
}
{
  const s=room(),m=setup(s,'quiz')
  no(host(s,'end',m.id-1))
  s.people.Lee.x+=10
  no(host(s,'start'))
  assert.deepEqual(arenaDesk(s).inPlace,[false,true])
  s.people.Lee=person(-1)
  yes(host(s,'start'));tick(s,3)
  assert.equal(m.phase,'play')
  yes(act(s,0,'ask Colour of snow?|white'))
  yes(host(s,'pause'))
  const left=m.left
  tick(s,420)
  assert.equal(m.phase,'paused');assert.equal(m.left,left)
  no(act(s,1,'answer white'));no(act(s,1,'resume'))
  yes(host(s,'resume'));yes(act(s,1,'answer white'))
  assert.deepEqual(m.score,[0,1])
  yes(act(s,0,'timeout'));yes(act(s,1,'resume'))
  no(host(s,'resume'));no(host(s,'start'));no(host(s,'pause'))
  assert.equal(m.phase,'timeout')
  yes(act(s,0,'resume'))
  for(const [name,message] of [['Viewer1','!game chess'],['Viewer1','!game tennis'],['Viewer2','!game tennis'],['Viewer1','!cheer Kay']])crowd(s,name,message)
  const view=arenaPublic(s)
  assert.deepEqual(view.votes,{tennis:2});assert.deepEqual(view.cheers,[0,1])
  assert.ok(!JSON.stringify(view).includes('Viewer1'))
  assert.ok(!JSON.stringify(arenaDesk(s)).includes('Viewer1'))
  yes(host(s,'end'));no(host(s,'end'))
  assert.equal(m.winner,1);assert.equal(s.arena.history.length,1)
  yes(invite(s))
  assert.deepEqual(arenaPublic(s).votes,{})
  no(host(s,'end',m.id))
}
{
  const s=room(),m=setup(s,'tennis')
  yes(host(s,'start'));yes(host(s,'pause'));tick(s,7)
  assert.equal(m.left,3)
  yes(host(s,'resume'));tick(s,3)
  yes(act(s,0,'shoot 6 18 0'));yes(host(s,'pause'))
  const restored=JSON.parse(JSON.stringify(s)),ball=restored.arena.match.ball
  tick(restored,60);assert.equal(ball.age,0)
  yes(host(restored,'resume'));tick(restored,1/60)
  assert.ok(ball.age>0)
  yes(host(restored,'pause'));yes(act(restored,0,'quit'))
  assert.equal(restored.arena.match.phase,'ended')
  assert.equal(restored.arena.match.ball,undefined)
}
{
  const s=room()
  yes(act(s,0,'invite Kay boxing 1 60'))
  no(act(s,0,'accept'));no(act(s,0,'refuse'))
  yes(act(s,1,'accept'));yes(act(s,0,'ready'));yes(act(s,1,'ready'))
  assert.equal(s.arena.match.phase,'countdown')
  no(host(s,'start'))
}
console.log('Arena Studio invitations, consent, controls, clocks, audience and resident matches passed.')
