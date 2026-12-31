// The stream page starts a browser scene on import. These tests run its own lines without one.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {bodyPlan} from '../web/scene.js'
import {isMessage,msg} from '../web/lang.js'

const live=readFileSync(new URL('../web/live.js',import.meta.url),'utf8')
const line=start=>live.split('\n').find(l=>l.startsWith(start))

test('the stream asks for the Studio bodies with its own viewer key',()=>{
  const people=()=>{}
  const options=new Function('$','createSceneAsync','people',`
    const ui='full',cam='auto',q=new URLSearchParams(),fps=30,viewer='viewer-key',edgeSpeech=()=>{}
    const tier='medium',tiers={medium:[1,2]}
    ${line('const building=createSceneAsync(')}
    return building
  `)(()=>null,(canvas,pick,practice,probe,options)=>options,people)
  assert.deepEqual(bodyPlan(options),{factory:people,headers:{'X-Room-Key':'viewer-key'},quality:'high'})
})

test('the stream draws 30 pictures a second unless the address names another rate',()=>{
  const rate=query=>new Function('q',line('const ui=')+'\nreturn fps')(new URLSearchParams(query))
  assert.equal(rate(''),30)
  assert.equal(rate('fps=wrong'),30)
  assert.equal(rate('fps=60'),60)
  assert.equal(rate('fps=24'),24)
  assert.equal(rate('fps=500'),120)
})

test('an inherited word is no quality, and a muted stream never asks who speaks',()=>{
  const tiers=live.match(/const tiers=.*/)[0],tier=line('let tier=')
  const pick=query=>new Function('q',tiers+'\n'+tier+'\nreturn tier')(new URLSearchParams(query))
  for(const bad of ['constructor','__proto__','toString','wrong',''])assert.equal(pick('quality='+bad),'medium')
  for(const good of ['high','medium','low'])assert.equal(pick('quality='+good),good)
  const floors=query=>{let n=0
    new Function('q','createSound','createFloor','amount','viewer',line('const muted=')+'\n'+line('const sound='))(new URLSearchParams(query),()=>({}),()=>{n++;return {}},()=>1,'')
    return n}
  assert.equal(floors('sound=0'),0)
  assert.equal(floors('sound=1'),0)
  assert.equal(floors(''),1)
})

test('a hidden stream page draws nothing and goes on cleanly when it is seen again',()=>{
  const start=live.indexOf('let lastCast,last='),end=live.indexOf('\nwindow.egg=',start)
  assert.ok(start>=0&&end>start)
  let now=0,id=0
  const waiting=new Map(),seen=[],heard={}
  const document={hidden:false,addEventListener(type,fn){heard[type]=fn}}
  const fixture={
    document,fps:30,performance:{now:()=>now},
    requestAnimationFrame(fn){waiting.set(++id,fn);return id},cancelAnimationFrame(key){waiting.delete(key)},
    pixelController:{scale:1,observe(elapsed){seen.push(elapsed)}},viewerBuffer(){},scene:{},
    tiers:{medium:[1,2]},tier:'medium',room:{view:()=>({})}
  }
  new Function(...Object.keys(fixture),live.slice(start,end))(...Object.values(fixture))
  const run=ms=>{for(const until=now+ms;now<until;){
    now+=1000/60
    const due=[...waiting.values()];waiting.clear()
    for(const fn of due)fn(now)
  }}
  run(1000)
  assert.ok(seen.length>=28&&seen.length<=31,'about 30 pictures: '+seen.length)
  document.hidden=true
  seen.length=0
  // A frame that was already asked for may still arrive before the event does.
  run(50);heard.visibilitychange();run(60000)
  assert.equal(seen.length,0)
  assert.equal(waiting.size,0)
  document.hidden=false
  heard.visibilitychange();heard.visibilitychange()
  assert.equal(waiting.size,1,'one loop only')
  run(1000)
  assert.ok(seen.length>=28&&seen.length<=31,'about 30 pictures: '+seen.length)
  assert.ok(seen.every(ms=>ms<60),'the hidden minute is not a slow frame')
})

// One picture of the page with the given camera, and which overlay steps ran for it.
function picture(cam){
  const start=live.indexOf('let lastCast,last='),end=live.indexOf('\nwindow.egg=',start),ran=[]
  const s={people:{},minds:{},show:{},sky:{}},node=()=>({hidden:true,classList:{toggle(){}}})
  const document={hidden:false,addEventListener(){},body:node()}
  let draw
  const fixture={
    document,fps:30,cam,ui:'full',upright:false,q:new URLSearchParams('cam='+cam),Vector3:class{},performance:{now:()=>0},measureAfter:Infinity,
    requestAnimationFrame(fn){draw=fn;return 1},cancelAnimationFrame(){},pixelController:{scale:1,observe(){}},viewerBuffer(){},
    tiers:{medium:[1,2]},tier:'medium',room:{view:()=>s},buffer:{active:false,update:()=>s},program:{screen:'live'},mutedProgram:false,
    sound:{set(){},update(){}},scene:{render(){},picture:{}},$:node,onCamera:[],framed(){},director:{},
    arenaCast:()=>cam==='arena'?{s,view:'Live'}:{s},stageCast:{update:()=>cam==='stage'?'Live':null},
    usesHostCamera:()=>false,manualDirector:{},directorView:()=>'Live',lensOf:()=>'Live',showOnStream(){},slow(){},text(){},msg:String,
    caption(){ran.push('caption')},showAlert(){},placeOverlay(){ran.push('place')}
  }
  new Function(...Object.keys(fixture),live.slice(start,end))(...Object.values(fixture))
  draw(1000)
  return ran
}
test('captions and cards get their place in the arena view too. Only the stage has its own layout',()=>{
  assert.deepEqual(picture('arena'),['caption','place'])
  assert.deepEqual(picture('auto'),['caption','place'])
  assert.deepEqual(picture('stage'),['caption'])
})

test('the start, break and end screens are texts of the chosen language',()=>{
  const start=live.indexOf('const messages={'),end=live.indexOf('\n}',start)+2
  const cards=new Function('msg',live.slice(start,end)+'\nreturn messages')(msg)
  assert.deepEqual(Object.keys(cards),['start','break','end'])
  for(const card of Object.values(cards))assert.ok(card.length===2&&card.every(isMessage))
})
