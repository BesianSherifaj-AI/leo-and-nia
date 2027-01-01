// The body and object-handling rows of knowledge.sql against the real engine.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {createWorld,tick,enqueue} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {compile,scene} from '../web/agent.js'
import {god} from '../web/god.js'
import {canShow} from '../web/bodies.js'
import {useApprovedRigs,wardrobeAction,wardrobeView,garments} from '../web/garmentState.js'
import {hairStyles} from '../web/hair-choice.js'
import {step as faces,expressionResult} from '../web/express.js'

useApprovedRigs(canShow) // As worker.js does: what the approved bodies cannot show is refused.
const db=new DatabaseSync(':memory:')
db.exec(fs.readFileSync(new URL('../knowledge.sql',import.meta.url),'utf8'))
const all=(sql,...v)=>db.prepare(sql).all(...v)
const steps=id=>all('select step,feedback from procedure where subject=? order by position',id)
const topic=id=>all('select * from topic where id=?',id)[0]
const example=id=>JSON.parse(topic(id).example)
const says=(id,...words)=>words.forEach(w=>assert.ok((topic(id).purpose+' '+topic(id).basics).includes(w),id+': '+w))
const world=()=>{const s=createWorld();s.settings={...s.settings,auto:false,manner:'order',voice:false};return s}
const run=(s,seconds,each)=>{for(let t=0;t<seconds;t+=.05){each?.(s);tick(s,.05)}}
const outside=(s,who='Leo',dz=0,yaw=0)=>Object.assign(s.people[who],{x:12,y:0,z:14+dz,yaw})
const give=(s,item,who='Leo')=>god(s,{}).give(who,item)
const idle=p=>!p.action&&!p.queue.length

// One step, done by the engine alone. The wardrobe and the outfit are changed without the motor.
function act(s,step,who='Leo',during){
  const {ops,result,bad,wardrobe}=compile(s,who,step)
  if(wardrobe)return wardrobeAction(s,who,wardrobe)
  if(bad||!ops?.length)return {ok:!bad,text:result}
  enqueue(s,who,ops)
  for(let i=0;i<2400&&!idle(s.people[who]);i++){during?.(s);tick(s,.05)}
  const r=s.minds[who].practice.at(-1);return {ok:r.ok,text:r.result}
}
// Leo carries out these rows as an order of the host. The log is what he reads.
async function perform(rows,prepare,during){
  const s=world(),log=[],left=rows.map(r=>({...r}))
  prepare?.(s)
  const add=line=>{if(line&&!log.includes(line))log.push(line)}
  const life=createLife(s,{brain:async(kind,c)=>{
    if(c.name==='Nia')return kind==='asked'?{answer:'yes',say:''}:{mode:'pass'}
    c.done?.forEach(add)
    if(kind==='hear')return {kind:'order',steps:left.splice(0),finished:false}
    if(kind==='act')return {steps:[],then:'finished'}
    return {mode:'pass'}
  },ready:()=>true,model:()=>({room:48000,slots:4,ready:true,sees:false}),demo:()=>false,engaged:()=>false,
    changed(){},eyes:()=>null,picture:()=>null,speak(){}})
  life.hear('Leo','Room','Leo, please do this.','Leo')
  for(let i=0,quiet=0;i<6000&&quiet<200;i++){
    during?.(s);tick(s,.05);life.step(.05);faces(s,.05);await new Promise(setImmediate)
    for(let a=s.minds.Leo.doing;a;a=a.under)a.log?.forEach(add)
    add(s.minds.Leo.result?.result)
    quiet=!left.length&&!s.minds.Leo.doing?quiet+1:0
  }
  assert.deepEqual(left,[],log.join('\n'))
  return {s,log}
}
const promised=(id,log)=>{
  let from=0
  for(const r of steps(id)){const at=log.findIndex((line,i)=>i>=from&&line.includes(r.feedback));assert.ok(at>=0,id+': '+r.feedback+' in '+log.join('\n'));from=at}
}
// The advice a resident reads after this line, and the topic it comes from.
const advice=line=>{
  for(const {id} of all('select id from topic order by rowid')){
    const found=all(`select move from (select 1 as rank,says,remedy as move from fault where machine=? union all
      select 2,says,get from prerequisite where subject=? union all select 3,says,step from procedure where subject=?)
      where instr(lower(?),lower(says))>0 order by rank,length(says) desc limit 1`,id,id,id,line)
    if(found.length)return {id,move:found[0].move}
  }
}
const tried=new Set()
// A real refusal: its text is a row of this topic, and the step named in the advice goes through.
function refusal(id,part,s,r,then){
  assert.equal(r.ok,false,part+' in '+r.text);assert.ok(r.text.includes(part),part+' in '+r.text)
  const found=advice(r.text);assert.equal(found?.id,id,r.text)
  assert.equal(found.move,all('select remedy from fault where machine=? and says=?',id,part)[0]?.remedy,part)
  tried.add(id+'|'+part)
  const move=/\{"[^}]*\}/.exec(found.move)?.[0]
  if(!then)return
  const done=then(move&&JSON.parse(move));assert.ok(done.ok,part+' → '+done.text)
}
const after=(s,step)=>move=>{const r=act(s,move);assert.ok(r.ok,JSON.stringify(move)+' '+r.text);return step?act(s,step):r}

test('each procedure is done in an order and gives the promised line',async()=>{
  for(const id of ['body','circle','clap','contact stance','hold hand at exact height','kick','point','sit on the ground','wardrobe','wear','lie down','throw','catch']){
    const thrown=s=>{outside(s);outside(s,'Nia',-3,Math.PI);give(s,'apple','Nia')}
    // Nia throws when Leo has begun to wait for the next step, and his catch starts as the apple leaves her hand.
    const prepare={'lie down':s=>outside(s),throw:s=>give(s,'apple')}[id]
    if(id==='catch'){
      const s=world();thrown(s);enqueue(s,'Nia',compile(s,'Nia',{do:'throw',at:'Leo',power:30}).ops)
      for(let i=0;i<100&&s.people.Nia.held;i++)tick(s,.05)
      const r=act(s,example('catch'));assert.ok(r.ok,r.text);promised(id,[r.text]);assert.equal(s.people.Leo.held,'apple');continue
    }
    const {log}=await perform(steps(id).map(r=>JSON.parse(r.step)),prepare);promised(id,log)
    assert.ok(steps(id).some(r=>r.step===topic(id).example),id)
  }
})
test('body: each told word moves the body, the rest stays, and only an order of the host keeps the arms up',async()=>{
  const moved=pose=>{const s=world();outside(s);let seen=0;const p=s.people.Leo,from=JSON.stringify([p.joints||{},p.crouch,p.x,p.y,p.z])
    const r=act(s,{do:'body',poses:[{...pose,tenths:10}]},'Leo',()=>{if(JSON.stringify([p.joints||{},p.crouch,p.x,p.y,p.z])!==from)seen++});assert.ok(r.ok,r.text);return seen}
  const list=(from,to)=>topic('body').basics.split(from)[1].split(to)[0].split(', ')
  for(const arm of list('left_arm: ','. fingers'))assert.ok(moved({both_arms:arm}),arm)
  for(const fingers of list('fingers: ','. head').filter(f=>f!=='open'))assert.ok(moved({fingers}),fingers)
  for(const head of list('head: ','. legs').filter(h=>h!=='straight'))assert.ok(moved({head}),head)
  for(const leg of ['crouch','jump','lift left','lift right','step forward','step back','step left','step right'])assert.ok(moved({legs:leg}),leg)
  const up={do:'body',poses:[{both_arms:'up',tenths:10}]},down={do:'body',poses:[{both_arms:'rest'}]}
  const high=s=>s.people.Leo.hand.y-s.people.Leo.y>1.6&&s.people.Leo.left.y-s.people.Leo.y>1.6
  assert.ok(high((await perform([up])).s));assert.ok(!high((await perform([up,down])).s))
  const own=world();act(own,up);run(own,2);assert.ok(!high(own))
  const one=world();outside(one);let left=0;act(one,{do:'body',poses:[{right_arm:'up',tenths:10}]},'Leo',s=>{left=Math.max(left,s.people.Leo.left.y-s.people.Leo.y)});assert.ok(left<1,left)
})
test('catch: the right hand, two seconds, and a soft throw from 2 to 4 metres',()=>{
  says('catch','right hand must be empty','two seconds','2 to 4 metres')
  says('throw','20 at 2 metres, 30 at 3 and 40 at 4')
  const thrown=(d,power,item='apple',prepare)=>{const s=world();outside(s);outside(s,'Nia',-d,Math.PI);give(s,item,'Nia');prepare?.(s)
    enqueue(s,'Nia',compile(s,'Nia',{do:'throw',at:'Leo',power}).ops);for(let i=0;i<100&&s.people.Nia.held;i++)tick(s,.05);return s}
  for(const [d,power] of [[2,20],[3,30],[4,40]])for(const [item,what] of [['apple','apple'],['orange','orange'],['ball','basketball'],['football','football']]){
    const s=thrown(d,power,item),r=act(s,{do:'catch',what});assert.ok(r.ok,what+' '+d+' '+r.text);assert.equal(s.people.Leo.held,item)
  }
  const s=world();outside(s);outside(s,'Nia',-3);give(s,'apple','Nia')
  refusal('catch','Need a free hand and a loose object',s,act(s,example('catch')))
  const full=thrown(3,30,'apple',s=>give(s,'orange'))
  refusal('catch','Need a free hand and a loose object',full,act(full,example('catch')),after(full))
  const hard=thrown(3,70),from=hard.time
  refusal('catch','. Closest hand distance ',hard,act(hard,example('catch')),move=>{assert.ok(Math.abs(hard.time-from-2)<.15);return act(hard,move)})
  const still=world();Object.assign(still.people.Leo,{x:12,z:14});Object.assign(still.items.apple,{x:12,y:.04,z:12.5,vx:0,vy:0,vz:0});run(still,1)
  refusal('catch','Use Take for a stationary object',still,act(still,example('catch')),after(still))
})
test('circle: whole rounds of a person, place or thing, and no way round at the wall',()=>{
  for(const around of ['Nia','table','apple','pond']){const s=world(),r=act(s,{do:'circle',around,times:1});assert.ok(r.ok,r.text);assert.match(r.text,/^Walked around .+ 1(\.\d+)? times/)}
  says('circle','like the piano')
  for(const [around,part] of [['piano','It took too long. Walked '],['big board','Something is in the way around ']]){
    const s=world();refusal('circle',part,s,act(s,{do:'circle',around,times:1}),after(s))
  }
})
test('clap: one clap with empty hands, standing or on the ground, from the bench only after getting up',()=>{
  const s=world(),clap=example('clap')
  assert.ok(act(s,clap).ok);assert.ok(act(s,example('sit on the ground')).ok);assert.ok(act(s,clap).ok);assert.ok(s.people.Leo.ground)
  assert.ok(act(s,{do:'sit'}).ok);const r=act(s,clap);assert.equal(r.ok,false);assert.equal(JSON.parse(/\{.*?\}/.exec(advice(r.text).move)[0]).do,'stand')
  assert.ok(act(s,{do:'stand'}).ok);assert.ok(act(s,clap).ok)
  give(s,'apple');assert.ok(act(s,{do:'take',what:'orange'}).ok)
  refusal('clap','Clap needs two free hands',s,act(s,clap),after(s,clap))
})
// Leo does something to Nia while her stance holds. She answers his question with the second stance, if he asks.
function touched(mode,step,answer,prepare){
  const s=world();outside(s);outside(s,'Nia',-.67,Math.PI);prepare?.(s)
  if(mode)assert.ok(act(s,{do:'contact stance',who:'Leo',mode,tension:.2},'Nia').ok)
  let asked=0
  const r=act(s,step,'Leo',()=>{if(s.minds.Nia.asks?.some(q=>q.contact)&&!asked++&&answer)enqueue(s,'Nia',compile(s,'Nia',{do:'contact stance',who:'Leo',mode:answer,tension:1}).ops)})
  return {...r,asked:asked>0,s}
}
test('contact stance: yield allows, brace agrees to one push, withdraw refuses, neutral is asked again',()=>{
  const push={do:'push resident',who:'Nia',part:'torso',direction:'away',strength:.2},guide={do:'guide resident',who:'Nia',part:'right arm',angle:30,secondary:20},lift={do:'lift resident',who:'Nia'}
  for(const step of [push,guide,lift]){
    const open=touched('yield',step);assert.ok(open.ok,step.do+' '+open.text);assert.equal(open.asked,false)
    const shut=touched('withdraw',step);assert.equal(shut.ok,false);assert.match(shut.text,/Nia withdrew\./);assert.equal(shut.asked,false)
    assert.ok(touched('neutral',step).asked);assert.ok(touched('',step).asked)
  }
  const braced=touched('neutral',push,'brace');assert.ok(braced.asked&&braced.ok,braced.text);assert.match(braced.text,/held firm/)
  assert.ok(touched('brace',push).asked,'a brace from before is no yes')
  assert.match(touched('brace',guide).text,/Nia is bracing\./)
  const kept=world();outside(kept);outside(kept,'Nia',-.67,Math.PI);act(kept,{...example('contact stance'),who:'Leo'},'Nia');run(kept,60);assert.ok(act(kept,push,'Leo',s=>assert.ok(!s.minds.Nia.asks?.some(q=>q.contact))).ok)
  const seated=touched('yield',push,'',s=>act(s,{do:'sit on the ground'},'Nia'));assert.equal(seated.ok,false)
  const s=world();assert.deepEqual(scene(s,'Leo').contactPeers,['Nia'])
  assert.throws(()=>act(s,{...example('contact stance'),who:'You'}),/Contact needs the other resident/)
  s.people.Nia.away=true
  refusal('contact stance','The other resident is away',s,act(s,example('contact stance')),()=>{s.people.Nia.away=false;return act(s,example('contact stance'))})
})
test('express: parts, hands and eyes really move, end by themselves, and only a wrong name is reported',async()=>{
  const show=async step=>{
    const seen={v:{},gaze:false,errors:''}
    let first,last
    const {s,log}=await perform([step],null,s=>{const p=s.people.Leo;
      for(const [k,v] of Object.entries(p.face?.v||{}))if(v>.05){seen.v[k]=Math.max(seen.v[k]||0,v);first??=s.time;last=s.time}
      if(p.gesture?.right)seen.right=p.gesture.right
      if(p.gesture?.left)seen.left=p.gesture.left
      if(p.face?.gaze)seen.gaze=true
      seen.errors=expressionResult(p)||seen.errors})
    return {...seen,lasted:last-first,s,log}
  }
  const smile=await show(example('express'))
  assert.ok(smile.v.mouthSmileLeft>.3&&smile.v.mouthSmileRight>.3);assert.ok(Math.abs(smile.lasted-4)<.4,smile.lasted);assert.deepEqual(smile.log,[]);assert.equal(smile.errors,'')
  const short=await show({do:'express',moves:[{part:'frown',amount:1}]});assert.ok(Math.abs(short.lasted-1.5)<.4,short.lasted)
  for(const part of ['surprise','doubt','wink','pout'])assert.ok(Object.keys((await show({do:'express',moves:[{part}]})).v).length,part)
  for(const shape of ['fist','point','open','thumbs up','peace','pinch','beckon','count 1','count 5']){const r=await show({do:'express',right:shape});assert.ok(r.right,shape);assert.equal(r.errors,'')}
  assert.ok((await show({do:'express',left:'peace'})).left)
  assert.equal((await show({do:'express',look:{at:'Nia'}})).gaze,true)
  const wrong=await show({do:'express',moves:[{part:'wobble'}],right:'claw'})
  assert.match(wrong.errors,/no such part: wobble/);assert.match(wrong.errors,/no such hand shape: claw/)
})
test('hold hand at exact height: 90 to 197 standing, lower when sitting, also with something in the hand',()=>{
  const reach=(hand,centimetres)=>({do:'hold hand at exact height',hand,centimetres})
  says('hold hand at exact height','90 to 197')
  for(const hand of ['left','right'])for(const cm of [90,120,150,180,197]){const s=world(),r=act(s,reach(hand,cm));assert.ok(r.ok,r.text);assert.match(r.text,new RegExp('^'+hand+' hand reached '+(cm/100).toFixed(2)))}
  assert.throws(()=>act(world(),reach('left',198)))
  const s=world();give(s,'apple');const r=act(s,reach('right',150));assert.ok(r.ok);assert.ok(s.people.Leo.hand.y-s.people.Leo.y<1.2);assert.equal(s.people.Leo.held,'apple')
  assert.ok(act(s,{do:'sit'}).ok);assert.ok(+/reached ([\d.]+) m/.exec(act(s,reach('left',150)).text)[1]<1.4)
  for(const hand of ['left','right']){const s=world();refusal('hold hand at exact height',' the requested height',s,act(s,reach(hand,70)),after(s))}
})
test('kick: outside only, low up to 70, about a metre above that, and a real goal',()=>{
  const s=world();assert.equal(scene(s,'Leo').ball,false);outside(s);assert.equal(scene(s,'Leo').ball,true)
  for(const name of ['red goal','blue goal','pitch'])assert.ok(scene(s,'Leo').places.includes(name),name)
  const top=power=>{const s=world();outside(s);let y=0;const see=s=>{y=Math.max(y,s.items.football.y)};const r=act(s,{do:'kick',to:'red goal',power},'Leo',see);run(s,4,see);assert.ok(r.ok);return y}
  for(const power of [10,50,70])assert.ok(top(power)<.3,power)
  for(const power of [80,100])assert.ok(top(power)>.6&&top(power)<1.2,power)
  const weak=world();outside(weak);assert.match(act(weak,{do:'kick',to:'red goal',power:0}).text,/It is now [\d.]+ m from there/)
  const held=world();give(held,'football');refusal('kick',' holding the football',held,act(held,example('kick')),after(held,example('kick')))
  const other=world();give(other,'football','Nia');refusal('kick',' holding the football',other,act(other,example('kick')))
  const shut=world();shut.locked=true;refusal('kick','Could not get to the ball',shut,act(shut,example('kick')),()=>{shut.locked=false;return act(shut,example('kick'))})
})
test('lie down: awake, empty hands, free floor in front and behind, and up again',()=>{
  const lie=example('lie down'),s=world();outside(s);assert.ok(act(s,lie).ok);run(s,30);assert.equal(s.people.Leo.recline,1);assert.ok(!s.people.Leo.asleep)
  assert.ok(act(s,{do:'stand'}).ok);assert.ok(!s.people.Leo.recline&&!s.people.Leo.ground)
  assert.ok(act(s,lie).ok);assert.ok(act(s,{do:'walk',forward:1,right:0}).ok);assert.ok(!s.people.Leo.recline)
  says('lie down','a metre and a half')
  for(const side of [1,-1])for(const [d,ok] of [[1.5,true],[1.2,false]]){const s=world();outside(s);outside(s,'Nia',side*d);const r=act(s,lie);assert.equal(r.ok,ok,d*side+' '+r.text);if(!ok)assert.equal(advice(r.text).id,'walk')}
  const full=world();outside(full);give(full,'apple');Object.assign(full.items.orange,{x:12.3,y:.04,z:13.5});assert.ok(act(full,{do:'take',what:'orange'}).ok)
  refusal('lie down','Need the floor and free hands',full,act(full,lie),after(full,lie))
  says('lie down','start with the activity sleep')
})
test('point: turns, also seated, with the left hand when only the right is full',()=>{
  const s=world(),point=example('point');outside(s,'Leo',0,0);outside(s,'Nia',4)
  const r=act(s,point);assert.ok(r.ok);assert.ok(Math.abs(Math.abs(s.people.Leo.yaw)-Math.PI)<.9,s.people.Leo.yaw);assert.ok(s.people.Leo.hand.y-s.people.Leo.y<1.1)
  const full=world();give(full,'apple');assert.match(act(full,point).text,/with the left hand/)
  for(const seat of ['sit','sit on the ground']){const s=world();assert.ok(act(s,{do:seat}).ok);assert.ok(act(s,point).ok);assert.ok(seat==='sit'?s.people.Leo.seated:s.people.Leo.ground)}
  const from=s.time;act(s,{...point,seconds:9});assert.ok(Math.abs(s.time-from-9)<1)
})
test('sit on the ground: anywhere, with full hands, and up by stand or a walk',()=>{
  const down=example('sit on the ground')
  for(const place of [s=>{},outside,s=>act(s,{do:'sit'})])for(const rise of [{do:'stand'},{do:'walk',forward:1,right:0}]){
    const s=world();place(s);give(s,'apple');assert.ok(act(s,down).ok);assert.ok(s.people.Leo.ground);assert.equal(s.people.Leo.held,'apple')
    const r=act(s,rise);assert.ok(r.ok,r.text);assert.ok(!s.people.Leo.ground)
  }
})
test('throw: 50 arrives, less falls short, more flies past, the right hand first',()=>{
  // The metres at which the apple has come down to the height it was aimed at.
  const land=(power,d)=>{
    const s=world();Object.assign(s.people.Leo,{x:12,z:30,yaw:0});outside(s,'Nia',60);give(s,'apple');s.flag={x:12,z:30-d}
    enqueue(s,'Leo',compile(s,'Leo',{do:'throw',at:'flag',power}).ops)
    for(let i=0;i<400;i++){tick(s,.02);const b=s.items.apple;if(!s.people.Leo.held&&b.y<.8&&b.vy<0)return 30-b.z}
  }
  for(const d of [8,15,20]){assert.ok(Math.abs(land(50,d)-d)<.9,d);assert.ok(land(20,d)<d-.9,d);assert.ok(land(100,d)>d+3,d)}
  const s=world();give(s,'apple');assert.ok(act(s,{do:'take',what:'orange'}).ok);const p=s.people.Leo
  assert.deepEqual([p.held,p.heldLeft],['apple','orange']);assert.ok(act(s,example('throw')).ok);assert.deepEqual([p.held,p.heldLeft],[null,'orange'])
  assert.ok(act(s,example('throw')).ok);assert.deepEqual([p.held,p.heldLeft],[null,null])
  const r=act(s,example('throw'));assert.equal(r.ok,false);assert.equal(advice(r.text).id,'hands')
})
test('wardrobe: each told command and piece, only at the mirror, and the refusals',()=>{
  const say=(s,command,who='Leo')=>act(s,{do:'wardrobe',command},who),s=world(),look=s.cast.Leo.look,wear=()=>s.cast.Leo.look.wear?.ids||[]
  const listed=/There are (.+?)\. design/.exec(topic('wardrobe').basics)[1].split(/, | and /)
  assert.deepEqual(listed.sort(),garments().map(g=>g.id).sort())
  for(const command of ['look','wear tee','close','put hoodie']){const r=say(world(),command);assert.equal(r.ok,false)}
  refusal('wardrobe','Use wardrobe open to walk to the mirror first',s,say(s,'wear tee'),after(s,{do:'wardrobe',command:'wear tee'}))
  s.cast.Leo.rackOpen=true;assert.ok(wardrobeView(s,'Leo').wardrobe.contents.includes('hoodie'))
  for(const piece of listed)assert.ok(say(s,'wear '+piece).ok,piece)
  assert.ok(say(s,'wear tee jeans boots').ok);assert.deepEqual(wear(),['tee','jeans','boots'])
  assert.ok(say(s,'put hoodie').ok);assert.deepEqual(wear().sort(),['boots','hoodie','jeans'])
  assert.ok(say(s,'off boots').ok);assert.deepEqual(wear().sort(),['hoodie','jeans'])
  refusal('wardrobe','You are not wearing ',s,say(s,'off boots'),after(s))
  refusal('wardrobe','Choose a piece from your rack',s,say(s,'wear cape'),after(s))
  assert.ok(say(s,'design coast tee #236775 stripes long').ok);assert.ok(say(s,'put coast').ok)
  refusal('wardrobe','Choose an unused one-word name and an existing cut',s,say(s,'design coast tee'),after(s))
  refusal('wardrobe','Lend an unworn piece of your own',s,say(s,'lend coast Nia'),()=>say(s,'off coast'))
  assert.ok(say(s,'wear tee').ok);refusal('wardrobe','Lend an unworn piece of your own',s,say(s,'lend tee Nia'),after(s,{do:'wardrobe',command:'lend tee Nia'}))
  assert.ok(say(s,'lend coast Nia').ok);assert.ok(s.cast.Nia.rack.borrowed['leo-coast'])
  refusal('wardrobe','is on loan to ',s,say(s,'put coast'),after(s))
  assert.ok(say(s,'close').ok);assert.ok(look)
  const busy=world(),open=example('wardrobe');Object.assign(busy.people.Nia,{x:-3.94,z:-3.68})
  refusal('wardrobe',' at the wardrobe. It has one place',busy,act(busy,open),()=>{busy.people.Nia.x=2;return act(busy,open)})
})
test('wear: an outfit anywhere at once, hair only at the mirror in 3 to 5 seconds, empty fields keep it',async()=>{
  for(const outfit of ['casual','sporty','evening']){says('wear',outfit);const {s}=await perform([{do:'wear',outfit}],s=>{outside(s)});assert.equal(s.cast.Leo.look.outfit,outfit);assert.ok(s.people.Leo.z>10)}
  assert.deepEqual(/Styles: (.+?)\./.exec(topic('wear').basics)[1].split(', '),[...hairStyles])
  const step=JSON.parse(/\{.*?\}/.exec(topic('wear').basics)[0]),s=world(),had=s.cast.Leo.look.roots
  let at
  const r=act(s,step,'Leo',s=>{if(s.people.Leo.action?.hairStep)at??=s.time});assert.ok(r.ok,r.text);assert.match(r.text,/At the mirror, saved style bob, hair red/)
  assert.ok(Math.abs(s.time-at-5)<.3,s.time-at);assert.equal(s.cast.Leo.look.style,'bob');assert.equal(s.cast.Leo.look.roots,had)
  at=undefined;assert.ok(act(s,{...step,style:'long',hair:''},'Leo',s=>{if(s.people.Leo.action?.hairStep)at??=s.time}).ok);assert.ok(Math.abs(s.time-at-3)<.3);assert.equal(s.cast.Leo.look.hair,'#b0412f')
  for(const style of hairStyles){const s=world();assert.ok(act(s,{...step,style}).ok,style)}
  const bad=(part,change)=>{const s=world();refusal('wear',part,s,act(s,{...step,...change}),after(s))}
  bad('Choose a style from ',{style:'mohawk'});bad('Use a named hair colour or #RRGGBB',{hair:'rainbow'});bad('Use a named root colour, #RRGGBB or default',{roots:'rainbow'})
  const shut=world();outside(shut);shut.locked=true
  refusal('wear','No way to the wardrobe mirror',shut,act(shut,step),()=>{shut.locked=false;return act(shut,step)})
})
test('every refusal row of these topics was given by the engine above',()=>{
  const ids=['body','catch','circle','clap','contact stance','express','hold hand at exact height','kick','lie down','point','sit on the ground','throw','wardrobe','wear']
  const s=world();refusal('body','That pose names no part of the body',s,act(s,{do:'body',poses:[{tenths:5}]}))
  for(const pose of [{right_arm:'up'},{head:'nod'}])assert.ok(act(s,{do:'body',poses:[pose]}).ok)
  assert.ok(act(s,{do:'sit'}).ok);const jump={do:'body',poses:[{legs:'jump'}]}
  refusal('body','jump(s) did not take off',s,act(s,jump),after(s,jump))
  assert.deepEqual([...tried].sort(),ids.flatMap(id=>all('select says from fault where machine=?',id).map(r=>id+'|'+r.says)).sort())
})
