import assert from 'node:assert/strict'
import * as E from '../web/engine.js'
import {fixture} from './lab/arena.mjs'
import {arenaCommand,arenaInfo,arenaPublic,crowd} from '../web/arena.js'
import {gameTick} from '../web/arenaGames.js'
import {clock,finish} from '../web/arenaMatch.js'
import {put} from '../web/grid.js'
import {arenaSite} from '../web/places.js'
import {compile} from '../web/agent.js'
import {replayBuffer} from '../web/arenaStream.js'
import {applyImpulse} from '../web/touch.js'
const world=()=>{const s=E.createWorld();s.open=true;s.people.You.away=true;return s}
const sim=(s,t)=>{while(t>1e-6){E.tick(s,Math.min(t,1));t-=1}}
const run=(s,n,input)=>arenaCommand(s,n,input)
{
  const s=world()
  const job=compile(s,'Leo',{do:'arena',command:'invite Nia boxing 3 15'})
  E.enqueue(s,'Leo',job.ops);E.tick(s,.04)
  assert.equal(s.arena.match.phase,'invited')
  assert.match(arenaInfo(s,'Nia').text,/Leo invites/)
  assert.ok(run(s,'Nia','accept').ok)
  assert.ok(!run(s,'Leo','ready').ok)
  assert.ok(run(s,'Nia','quit').ok)
  assert.equal(s.arena.match.phase,'closed')
  assert.equal(arenaPublic(s).match.note,'Nia cancelled. No result.')
  console.log('Body queue → invitation → consent → distance gate → cancellation passed.')
}
for(const [game,move,d,guard,place] of [
  ['boxing','jab',.79,'open','chest'],['boxing','jab',.79,'body','glove'],
  ['boxing','jab',1.4,'open',undefined],['fencing','thrust',1.23,'open','chest'],
  ['wrestling','push',.77,'open','chest']]){
  const s=world(),act=fixture(s,E,game,move,d,guard),m=s.arena.match
  sim(s,1.55)
  const hit=m.fighters[0].last
  assert.equal(hit?.place,place)
  assert.equal(!!m.score[0],place==='chest'&&game!=='wrestling')
  assert.ok(!JSON.stringify(arenaPublic(s)).includes('moves'))
  console.log(game,move,d,guard,hit?.place||'miss',hit?.force||0,'N estimated',m.score)
  if(game==='wrestling'){
    const q=s.people.Nia
    applyImpulse(s,'Nia',{x:152,z:0});sim(s,.18);assert.ok(q.fall)
    sim(s,3);assert.ok(!q.fall&&!q.ground)
    console.log('External impulse → fall → protected recovery passed.')
  }
  act(0,'timeout');assert.equal(m.fighters[0].moves.length,0)
  act(0,'quit');assert.equal(m.winner,1)
  assert.equal(s.arena.history[0].reason,'Leo gave up')
}
{
  const s=world(),act=fixture(s,E,'duel','hold',3),m=s.arena.match
  act(0,'shoot 8 10 0')
  sim(s,.32);assert.ok(m.prep?.ball&&!m.ball)
  sim(s,.28);assert.ok(m.ball&&!m.prep)
  sim(s,.46);assert.deepEqual(m.score,[1,0])
  console.log('Foam throw moved with the palm before release and scored once.')
}
{
  const s=world(),act=fixture(s,E,'quiz',null)
  act(0,'ask Three plus four?|seven')
  assert.ok(!JSON.stringify(arenaPublic(s)).includes('seven'))
  act(1,'answer Seven');assert.deepEqual(s.arena.match.score,[0,1])
  crowd(s,'Sam','!game chess');crowd(s,'Sam','!game tennis');crowd(s,'Sam','!cheer Nia')
  const a=arenaPublic(s)
  assert.deepEqual(a.votes,{tennis:1});assert.deepEqual(a.cheers,[0,1])
  assert.ok(!JSON.stringify(a).includes('Sam'))
  console.log('Quiz answer and voter identities stayed private. Vote replacement passed.')
}
{
  const s=world(),act=fixture(s,E,'chess',null,2)
  act(0,'move e2e4');act(1,'move e7e5')
  assert.equal(arenaPublic(s).match.grid[4][4],'P')
  assert.equal(s.arena.match.board.turn,0)
  const saved=JSON.parse(JSON.stringify(s))
  assert.ok(run(saved,'Leo','move g1f3').ok)
}
{
  const s=world(),act=fixture(s,E,'hide',null,2)
  const m=s.arena.match;m.left=30
  s.people.Leo.yaw=-Math.PI/2
  assert.equal(run(s,'Leo','found').ok,false)
  s.people.Leo.yaw=Math.PI/2
  act(0,'found');assert.equal(m.winner,0)
  console.log('Shared sight line rejected hidden opponent. Board save restored.')
}
{
  const s=world(),act=fixture(s,E,'race',null)
  for(const [x,z] of [[0,-3.4],[3.4,0],[0,3.4],[-3.4,0]]){
    Object.assign(s.people.Leo,{x:arenaSite.x+x,z:arenaSite.z+z});gameTick(s,s.arena.match)
  }
  assert.equal(s.arena.match.winner,0)
}
{
  const buffer=replayBuffer()
  const f=t=>({people:{Leo:{x:t,y:0,z:0}},time:t,arena:{match:{phase:'play',id:1,players:['Leo']}}})
  for(let i=0;i<10;i++)buffer.frame(f(i*.1),.1)
  buffer.take();buffer.frame(f(1),.1)
  const live=f(1.1),v=buffer.frame(live,.1)
  assert.ok(v.replay&&Math.abs(v.people.Leo.x-.035)<1e-6)
  assert.equal(live.people.Leo.x,1.1)
  console.log('Replay interpolated at 0.35× without modifying live state.')
}
for(const game of ['obstacles','robots','cars','dance','tag']){
  const s=world(),players=['Leo','Nia']
  const act=(i,command)=>{
    const r=run(s,players[i],command)
    assert.ok(r.ok,command+' '+r.text)
  }
  const place=(p,x,z,y=0)=>Object.assign(p,{x:arenaSite.x+x,z:arenaSite.z+z,y})
  players.forEach((n,i)=>place(s.people[n],i?1:-1,0))
  act(0,'invite Nia '+game);act(1,'accept')
  const m=s.arena.match
  if(game==='obstacles'){
    for(const x of [-21,-20])put(s,x,0,-23,['wood'])
    assert.ok(!run(s,'Leo','course -21,0,-23 -21,0,-23').ok)
    act(0,'course -21,0,-23 -20,0,-23')
  }
  if(game==='robots'){
    s.things=players.map((by,i)=>place({by,id:'t'+i,v:2,big:.4,parts:[{kind:'frame'}],done:1,links:[]},i?1:-1,0))
    assert.ok(!run(s,'Leo','robot t1').ok)
    act(0,'robot t0');act(1,'robot t1')
  }
  if(game==='cars'){
    s.things=players.map((rider,i)=>{
      const id='car'+i,x=0,z=i?-47.5:47.5
      Object.assign(s.people[rider],{x,z,ride:id})
      return {id,vehicle:true,rider,x,z}
    })
  }
  act(0,'ready');act(1,'ready');clock(s,m,3);gameTick(s,m)
  if(game==='cars')for(let j=1;j<=32;j++){
    Object.assign(s.things[0],{x:47.5*Math.sin(j*Math.PI/16),z:47.5*Math.cos(j*Math.PI/16)})
    gameTick(s,m)
  }
  if(game==='robots'){place(s.things[1],4.3,0);gameTick(s,m)}
  if(game==='obstacles')for(const goal of m.route){Object.assign(s.people.Leo,goal);gameTick(s,m)}
  if(game==='dance'){
    assert.ok(!run(s,'Nia','vote Leo').ok)
    for(let j=0;j<9;j++){s.people.Leo.hand.y+=.1;gameTick(s,m)}
    act(1,'vote Leo');assert.ok(!run(s,'Nia','vote Leo').ok)
    clock(s,m,m.seconds)
  }
  if(game==='tag'){
    assert.ok(!run(s,'Leo','tag').ok)
    place(s.people.Leo,.22,0);place(s.people.Leo.hand,.8,0,1.2);act(0,'tag')
    assert.ok(!run(s,'Leo','tag').ok);clock(s,m,m.seconds)
  }
  assert.equal(m.winner,0,game)
  assert.ok(!finish(s,m,'Duplicate').ok)
  assert.equal(s.arena.history.length,1)
}
console.log('Rule fixtures passed for placed blocks, machine ownership and ring out, 32 car gates, a dance vote and tag.')
