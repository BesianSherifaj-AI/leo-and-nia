import assert from 'node:assert/strict'
import {freshCast,member,styles,look} from '../web/cast.js'
import {hairChoice,hairColours,hairHelp} from '../web/hair-choice.js'

for(const style of ['long','ponytail','bob','halfup','short',
  'part','fade','tied','curls','curly','spiky','cap','bald']){
  assert(styles.includes(style)&&hairHelp.includes(style))
  assert.equal(look({style}).style,style)
}
const s={cast:freshCast(),castRev:7},before=structuredClone(s)
const choose=(choice,elapsed=0,atMirror=true,who='Nia')=>hairChoice(s,who,choice,{atMirror,elapsed})
for(const [style,next] of [['bun','bob'],['wavy','part'],['fringe','halfup'],['braid','ponytail']]){
  assert.equal(look({style}).style,next)
  assert(!styles.includes(style)&&!hairHelp.includes(style))
  assert(!choose({style},5).ok)
}
const request={style:' HalfUp ',hair:'Copper',roots:'#3D202A'}
assert(!Object.hasOwn(s.cast.Nia.look,'roots')&&!Object.hasOwn(s.cast.Nia.look,'headwear'))
for(const invalid of [null,[],{style:5},{style:'wig'},{hair:'__proto__'},{roots:false},
  {style:'fade',roots:'#abc'},{style:'fade',hair:'constructor'},{body:'man'},{who:'Leo'}, {elapsed:10}]){
  const r=choose(invalid,10)
  assert(!r.ok&&!r.pending&&r.text)
}
assert(!choose(request,10,true,'toString').ok)
assert(!choose(request,Infinity).ok)
assert(!choose(request,10,false).ok)
assert(choose({hair:' ',roots:'',style:null}).ok)
const start=choose(request)
assert(start.pending&&!start.ok&&start.seconds>0)
assert(choose(request,start.seconds-.01).pending)
assert(!choose(request,start.seconds,false).ok)
assert.deepEqual(s,before)
const done=choose(request,start.seconds)
assert(done.ok&&!done.pending&&done.text.includes('halfup'))
assert.deepEqual(s.cast.Nia.look,{...before.cast.Nia.look,style:'halfup',hair:hairColours.copper,roots:'#3d202a'})
assert.deepEqual(s.cast.Leo,before.cast.Leo)
assert.equal(choose(request).seconds,0)
assert.equal(s.castRev,8)
for(const headwear of ['hat','hood','']){
  const saved={...s.cast.Nia.look,headwear}
  assert.deepEqual(member('Nia',{look:JSON.parse(JSON.stringify(saved))}).look,saved)
}
assert(choose({roots:'default'},5).ok)
assert(!Object.hasOwn(s.cast.Nia.look,'roots'))
assert.equal(s.cast.Nia.look.hair,hairColours.copper)
assert(!Object.hasOwn(look({headwear:'boots',roots:'zzz'}),'headwear'))
assert(!Object.hasOwn(look({roots:'zzz'}),'roots'))

// A cut may cross the old body inference boundary in either direction.
for(const [style,target,body] of [['bob','part','woman'],['spiky','bob','man']]){
  const old={style,hair:'#000000',face:[.3,.2],beard:9,headwear:'hood',outfit:'sporty'}
  s.cast.Jo={look:old}
  const r=choose({style:target},3,true,'Jo')
  assert(r.ok&&r.text.includes('hood'))
  assert.deepEqual(s.cast.Jo.look,{...old,body,style:target})
  assert(choose({style},3,true,'Jo').ok)
  assert.equal(s.cast.Jo.look.body,body)
}
assert.match(choose({style:'bald'},3).text,/Your own hair keeps its shape/)
assert.equal(s.cast.Nia.look.body,undefined)
assert(!choose({hair:'natural'},5,true,'Jo').ok)
s.cast.Jo.look.headwear=''
assert.match(choose({style:'bald'},3,true,'Jo').text,/No scalp hair is visible/)

const {hairAtMirror}=await import('../web/hair-choice.js')
const job={},dye={hair:'teal'},previous=s.cast.Nia.look.hair
const at=(dt,mirror=true)=>hairAtMirror(s,'Nia',dye,job,mirror,dt)
assert(at(0).pending)
assert(at(4).pending)
assert(!at(.1,false).ok&&!job.hairStep)
assert.equal(s.cast.Nia.look.hair,previous)
assert(at(0).pending)
assert(!hairAtMirror(s,'Leo',dye,job,true,8).ok)
assert(at(2).pending)
assert(hairAtMirror(s,'Nia',{},JSON.parse(JSON.stringify(job)),true,3).ok)
assert.equal(s.cast.Nia.look.hair,hairColours.teal)
console.log('hair-choice passed')
