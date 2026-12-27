import assert from 'node:assert/strict'
import {referee,clock,point} from '../web/arenaMatch.js'
import {arenaSite,trees,treeHidden} from '../web/places.js'
const player=x=>({...arenaSite,x:arenaSite.x+x,y:0})
const s={arenaSite,people:{Lee:player(-.5),Kay:player(.5),Sol:player(2)},time:0}
const act=(n,cmd,...args)=>referee(s,n,cmd,args)
const run=t=>{for(let i=0;i<t*60;i++){s.time+=1/60;clock(s,s.arena.match,1/60)}}
const invite=()=>act('Lee','invite','Kay','boxing',3,15)
assert.ok(trees.every((t,i)=>treeHidden(s,i)||Math.hypot(t.x-arenaSite.x,t.z-arenaSite.z)>11.3))
assert.ok(invite().ok)
assert.ok(!act('Lee','accept').ok&&!act('Sol','quit').ok)
assert.ok(act('Kay','refuse').ok)
assert.equal(s.arena.history,undefined)
invite();run(121);assert.equal(s.arena.match.phase,'closed')
function start(){
  assert.ok(invite().ok);act('Kay','accept');act('Kay','ready')
  run(2);assert.equal(s.arena.match.phase,'setup')
  act('Lee','ready');run(3);assert.equal(s.arena.match.phase,'play')
}
start()
const m=s.arena.match
point(s,m,0,1,'touch');act('Kay','timeout');run(30)
assert.ok(!point(s,m,1,1,'late').ok)
act('Lee','resume');run(5);assert.equal(m.phase,'timeout')
act('Kay','resume');run(15);assert.equal(m.phase,'break')
run(12);point(s,m,1,1,'touch');run(15+12+15)
assert.deepEqual(m.results,[[1,0],[0,1],[0,0]])
assert.equal(m.winner,null)
console.log('Refusal, silence, no self-acceptance, ready, pause and bilateral resume passed. Three rounds:',m.results,'draw.')
start();act('Kay','quit');assert.equal(s.arena.match.winner,0)
assert.ok(act('Lee','league','duel').ok)
for(const n of ['Lee','Kay'])act(n,'join')
act('Kay','fixture','Lee');act('Lee','accept');act('Lee','ready');act('Kay','ready');run(3);act('Kay','quit')
assert.equal(s.arena.league.rows[0].points,3)
assert.ok(!act('Lee','fixture','Kay').ok)
console.log('Concession, voluntary league, points and duplicate fixture checks passed.')
