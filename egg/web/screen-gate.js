import {blockHistoryNotice} from './block-history.js'
import {publicView} from './public-view.js'
import {connect} from './remote.js'
import {watchViewer} from './recorder.js'

const same=['time','people','items','sky','locked','printer','pot','scope','boxOpen','scenery','score','gear','spin','darts','caption','paused','artShow','drawSpeed','arenaSite','arena','fabrication','clothPanel','pcCaps','madeSoundEvent','madeAssets','pcs','wildlife','featured','printPiece','preview','materials','materialRev','materialSample','types','roads','roadRev','things','notes','noteRev','work','deskLoad','deskPhotos','deskQueue','libraryIndex','desk','monitor','fileIndex','screen','cast','paint','musicKeys','musicIndex','instruments','musicLevels','tune','gallery','notes2','boardTitle','gardenTitle','felled','world','flag','garden','hoops','game','basket','soccer']
const mutable=['blocks','news','forms','formRev','shots','sheets','lines']
const catalog={draw:'Drawing',build:'Building',site:'Building outside',invent:'Inventing',football:'Playing football',task:'Busy',outside:'Out for a walk',music:'Making music',dance:'Dancing',hoops:'Shooting hoops',game:'Tic-tac-toe',garden:'Gardening',talk:'Talking',highfive:'High five',computer:'At the computer',cook:'Cooking',stargaze:'At the telescope',gallery:'In the gallery',write:'Writing',snack:'Having a snack',nap:'Sleeping',lights:'Changing the lights',stretch:'Stretching',emote:'Being themselves',wander:'Looking around',rest:'Doing nothing',watch:'Watching'}
const bodyWords={go:'On the way',follow:'Following',circle:'Walking in circles',ride:'Riding',greet:'Greeting',kick:'Kicking the ball',body:'Moving',face:'Looking'}
const drawPhases=new Set(['Getting a pen','Waiting for the board','Walking to the board','Thinking about the next stroke','Positioning the pen','Drawing','Finishing the drawing','Paused','Putting something down','No pen is free'])
const own=(o,k)=>Object.hasOwn(o||{},k)
const point=v=>v&&typeof v==='object'&&Number.isFinite(v.x)&&Number.isFinite(v.z)&&(!own(v,'y')||Number.isFinite(v.y))
const short=v=>typeof v==='string'&&v.length<=80
const textsOk=v=>{if(typeof v==='string')return v.length<=80;if(!v||typeof v!=='object')return true;return Object.values(v).every(textsOk)}
const color=v=>typeof v==='string'&&(/^#[0-9a-f]{3,8}$/i.test(v)||/^[a-z]+$/i.test(v))
// worker.js uses this exact sentence when saving fails.
const quitFailure='The save failed, so the room stays open.'

export function createFilter(){
  let source=null,mindsOf=null,result={},seen=new Map(),thoughts=new Map()
  function state(s={}){
    if(s!==source){source=s;result={};seen=new Map()}
    // The viewer derives this counter locally. The world's private session id stays with the host.
    if(Number.isSafeInteger(s.session))result.session=s.session
    else delete result.session
    for(const k of [...same,...mutable,'voiceCut','makes','plot','minds','events','show','stage','phoneDisplays']){
      if(!own(s,k)){delete result[k];seen.delete(k);continue}
      // What a resident does in plain words also follows from the body, which comes with every packet.
      const from=k==='minds'?s.people:s[k]
      if(seen.get(k)===from&&(k!=='minds'||mindsOf===s.minds))continue
      seen.set(k,from);if(k==='minds')mindsOf=s.minds
      if(same.includes(k)||mutable.includes(k)){result[k]=s[k];continue}
      if(k==='voiceCut')result.voiceCut=Object.fromEntries(Object.entries(s.voiceCut||{}).filter(([n,id])=>own(s.people,n)&&Number.isSafeInteger(id)))
      if(k==='minds')result.minds=filterMinds(s.minds,s.people)
      if(k==='events')result.events=(s.events||[]).map(e=>({id:e.id,at:e.at,who:e.who,kind:e.kind,text:e.kind==='game'&&e.text==='won'?'won':''}))
      if(k==='makes')result.makes=(s.makes||[]).map(m=>pick(m,['id','name','by','at','x','y','z','w','h','d','done','undone','open','printed','turn','plan']))
      if(k==='plot')result.plot=s.plot?pick(s.plot,['id','at','name','cells','done','total','kind','x','y','z','w','h','d']):s.plot
      if(k==='show'){const v=s.show||{},out=pick(v,['bodies','names','bubbles','figures','captions','voice']);if(v.production)out.production=pick(v.production,['screen','theme']);result.show=out}
      if(k==='stage')result.stage=filterStage(s.stage)
      if(k==='phoneDisplays')result.phoneDisplays=Object.fromEntries(Object.entries(s.phoneDisplays||{}).filter(([,v])=>v&&typeof v==='object').map(([id,v])=>[id,{id:v.id,color:color(v.color)?v.color:undefined,faceDown:v.faceDown,torch:v.torch,buzz:typeof v.buzz==='number'||typeof v.buzz==='boolean'?v.buzz:undefined,on:v.on,app:'',screen:'',time:'',battery:100}]))
    }
    return result
  }
  function filterMinds(src={},people={}){return Object.fromEntries(Object.entries(src).map(([n,m])=>{
    const d=m?.doing,kind=d&&own(catalog,d.kind)?d.kind:'task',text=d?.thought||m?.thought||''
    let count=thoughts.get(n)||{text:'',count:0}
    if(typeof text==='string'&&text&&text!==count.text)count={text,count:count.count+1}
    thoughts.set(n,count)
    const op=people?.[n]?.action?.op
    const plain=d?(kind==='draw'&&drawPhases.has(m.label)?m.label:catalog[kind]):bodyWords[op]||(['idle','rest',undefined].includes(op)?'Free':'Busy')
    return [n,{doing:d?{kind,progress:d.progress??null}:null,thinking:!!m.thinking,thought:count.count,plain}]
  }))}
  function host(h={}){const hud=h.hud?{n:h.hud.n,clock:h.hud.clock,smell:smell(h.hud.smell),touch:smell(h.hud.touch),near:(h.hud.near||[]).map(q=>{const v={name:q.name,d:q.d,x:q.x,y:q.y,z:q.z};if(['person','thing','building'].includes(q.kind))v.kind=q.kind;return v})}:null
    const seatPose=h.seatPose
    return {inside:!!h.inside,settings:{speed:Number.isFinite(h.settings?.speed)?h.settings.speed:1},worldSpeed:h.worldSpeed,speechSlow:!!h.speechSlow,saved:h.saved==='Save failed'?false:true,hud,
      seatPose:seatPose&&(seatPose.op==='sit'||seatPose.op==='stand')&&Number.isFinite(seatPose.at)?{op:seatPose.op,at:seatPose.at}:null}
  }
  // Only what moves comes fresh for each picture.
  function view(raw,s){return {...state(s||raw||{}),time:raw?.time,caption:raw?.caption,people:raw?.people,items:raw?.items,gear:raw?.gear}}
  return {state,host,view}
}
const pick=(o,keys,transform)=>{if(!o||typeof o!=='object')return o;const out={};for(const k of keys)if(own(o,k)){const v=transform?transform(o[k],k):o[k];if(v!==undefined)out[k]=v}return out}
const smell=v=>typeof v==='string'||Array.isArray(v)&&v.every(x=>typeof x==='string')?v:undefined
function filterStage(s){if(!s)return s;return pick(s,['active','backdrop','light','beat','bpm','marks','camera','speed'],()=>undefined)&&{...pick(s,['active','backdrop','light','beat','bpm','marks','camera','speed']),people:Object.fromEntries(Object.entries(s.people||{}).map(([n,p])=>[n,pick(p,['on','keep','frozen'])]))}}

function valid(kind,a,tool){
  const pos=point,word=short
  if(!textsOk(a))return false
  if(['pause'].includes(kind))return typeof a[0]==='boolean'
  if(kind==='setting')return a[0]==='speed'&&Number.isFinite(a[1])&&a[1]>=.1&&a[1]<=20
  if(['stop','free'].includes(kind))return a[0]==='everyone'
  if(kind==='lock')return typeof a[0]==='boolean'&&(a.length<2||typeof a[1]==='boolean')
  if(kind==='inside')return typeof a[0]==='boolean'&&(a[1]===undefined||pos(a[1]))
  if(kind==='keys')return Array.isArray(a[0])&&a[0].length<=12&&a[0].every(x=>typeof x==='string'&&/^[A-Za-z0-9]{1,16}$/.test(x))&&(a[1]==null||Array.isArray(a[1])&&a[1].length===2&&a[1].every(Number.isFinite))
  if(kind==='face')return a.length===2&&a.every(Number.isFinite)
  if(kind==='jump'||kind==='save'||kind==='quit')return a.length===0
  if(kind==='peek')return a.length===1&&(a[0]===null||word(a[0]))
  if(kind==='body')return word(a[0])&&(a[1]===undefined||word(a[1]))&&(a[2]===undefined||word(a[2]))
  if(kind==='car')return word(a[0])
  if(kind==='block')return ['place','fill','dig','press','tune','undo','redo'].includes(a[0])&&a.slice(1).every(x=>x===null||typeof x==='number'||word(x)||Array.isArray(x)&&x.every(y=>typeof y==='number'||y===null||word(y)))
  if(kind==='thing')return ['drop','move','use','keep','spawn','clamp','unclamp'].includes(a[0])&&a.slice(1).every(x=>x===undefined||typeof x==='boolean'||word(x)||pos(x))
  if(kind==='form')return a[0]==='drop'&&word(a[1])||a[0]==='add'&&a[1]&&typeof a[1]==='object'&&['shape','w','h','d','turn','tilt','roll','color','mat','x','y','z'].every(k=>!own(a[1],k)||typeof a[1][k]==='string'||Number.isFinite(a[1][k]))
  if(kind==='item')return word(a[0])&&(a[1]==='home'||pos(a[1]))
  if(kind==='stamp')return word(a[0])&&pos(a[1])
  if(kind==='flag')return pos(a[0])
  if(kind==='walk')return tool?.kind==='send'&&a[0]===tool.who&&pos(a[1])&&(a[2]===undefined||typeof a[2]==='boolean')
  if(kind==='resident')return a[0]==='teleport'&&tool?.kind==='carry'&&tool.what?.kind==='resident'&&a[1]===tool.what.id&&pos(a[2])
  return false
}

const pages={director:'/control.html',old:'/?screen=old',stage:'/screen.html'}
const steady=['keys','face','peek']
const kinds=['pause','setting','stop','free','lock','inside','keys','face','jump','peek','body','car','block','thing','form','item','stamp','flag','save','quit','walk','resident']
const words=['live','waiting','denied','closed']
const signal=(kind,at)=>publicView('signal',{at:Number.isFinite(at)?at:0,kind:kind==='error'?'error':'note',
  text:kind==='error'?'That did not work. See Director.':'Open Director first.'})
function stored(){
  try{return JSON.parse(localStorage.getItem('egg-kept')||'[]').map(row=>signal(row.kind,row.at))}
  catch{return []}
}

export function createGate({link,tool=()=>null,shown,redraw,on={},connectTo=connect,watch=watchViewer}){
  let key=''
  try{key=location.hash.slice(1)||sessionStorage.getItem('studio')||''}catch{}
  try{if(key)sessionStorage.setItem('studio',key);history.replaceState(null,'',location.pathname)}catch{}
  const filter=createFilter()
  let word='waiting',lastAt=0,lastKind='',driveAt=0,quitSent=false,dot=false,dotAt=0,saveFailed=false,damaged=false
  const call=(name,...args)=>{try{on[name]?.(...args)}catch(e){console.warn(name)}}
  const setWord=w=>{word=words.includes(w)?w:'waiting';if(word!=='live')quitSent=false;if(word==='live')damaged=false;call('word',word)}
  // Shared storage holds only fixed signals, never a server string.
  function keep(kind,text){
    if(link?.open)return
    try{localStorage.setItem('egg-kept',JSON.stringify([...stored(),signal(kind,Date.now())].slice(-50)))}catch{}
    dotAt=0
  }
  const mine=()=>lastAt>0&&Date.now()-lastAt<=1500
  const room=connectTo(key,{feed:'S',studio:shown,redraw,
    ready(){setWord('live');call('ready')},
    change(kind,v){
      if(kind==='ran'){keep('ran',v?.text);return}
      if(kind==='host'&&v?.damaged?.length&&!damaged){damaged=true;keep('error','Damaged entries kept aside: '+[v.damaged].flat().join(', '))}
      const failed=filter.host(room.h).saved===false
      if(failed&&!saveFailed)call('notSaved')
      saveFailed=failed
      call('change')
    },
    error(text){
      if(!room?.live)return
      keep('error',text)
      if(quitSent){if(text===quitFailure){quitSent=false;call('quitFailed')}}
      else if(mine())call('failed')
    },
    note(text){
      keep('note',text)
      if(lastKind==='block'&&mine()&&blockHistoryNotice(text))call('blockResult',text)
      else if(text==='Stop first.'&&lastKind==='car'&&mine())call('stopFirst')
      else if(text==='This ride is off.'&&driveAt&&Date.now()-driveAt<=1500)call('driveOff')
    },
    closed(){setWord('closed');call('closed')},
    state:setWord
  })
  const stopWatch=watch({api:(path,data)=>path==='blackbox-view'?room.api(path,data):Promise.reject(Error('Not allowed'))},'studio')
  return {
    get s(){return filter.state(room.s)},
    get h(){return filter.host(room.h)},
    get live(){return !!room.live},
    get word(){return word},
    get dot(){
      if(Date.now()-dotAt<1000)return dot
      dotAt=Date.now()
      const p=room.h?.phone
      return dot=stored().length>0||!!room.h?.phoneWaiting||!!p?.call?.ringing?.includes('You')||!!p?.messages?.some(m=>m.from!=='You'&&!own(m.read,'You'))
    },
    view(){return filter.view(room.view(),room.s)},
    send(kind,...args){
      if(!kinds.includes(kind)||!valid(kind,args,tool?.())){console.warn('Not for the Stage: '+(kinds.includes(kind)?kind:'unknown'));return false}
      if(!room.live)return false
      if(!steady.includes(kind)){lastAt=Date.now();lastKind=kind}
      if(kind==='keys'&&(args[0].length||args[1]?.some(Boolean)))driveAt=Date.now()
      if(kind==='quit')quitSent=true
      return room.send(kind,...args)
    },
    address:which=>own(pages,which)?pages[which]+'#'+key:'',
    assetHeaders:{'X-Room-Key':key},
    soundKey:key,
    dispose(){stopWatch?.();room.dispose()}
  }
}
