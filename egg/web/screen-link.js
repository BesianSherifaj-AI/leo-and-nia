import {shapes,colours,materials} from './forms.js'

export const CHANNEL='egg-screen',LOCKS={stage:'egg-stage',director:'egg-control'}
export const WHY=['','nobody','nothing','nostage','busy','bad','closed','detail','blocked']
export const SECTIONS=['','person','mind','chat','talk','world','build','things','boards','stream','settings','messages','more']

const idPattern=/^[a-z0-9]{8}-\d+$/
const viewNames=['Orbit','Live','Top','Scope','Stage','Arena']
const askTypes=['view','view.reset','follow','goto','landmark','frame.body','arm','disarm','picture','tags','volume','clean']
const dirs={hello:'both',bye:'both','bye.newer':'director',brush:'both',view:'director', 'view.reset':'director',follow:'director',goto:'director',landmark:'director','frame.body':'director',arm:'director',disarm:'director',picture:'director',tags:'director',volume:'director',clean:'director',select:'director',did:'stage',state:'stage',open:'stage',talk:'stage'}
const empty=new Set(['bye','bye.newer','view.reset','disarm'])
const keys={hello:['ask'],brush:['brush','form'],view:['name'],follow:['who'],goto:['x','z','far','y'],landmark:['x','z','far'],'frame.body':['who'],arm:['tool'],picture:['key','value'],tags:['on'],volume:['key','value'],clean:['on'],select:['who'],did:['of','ok','why'],state:['who','view','following','tool','focus','far','inside','picture','volumes','sound','tags','hidden','brush','form'],open:['section','who'],talk:['on']}
const plain=o=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&(Object.getPrototypeOf(o)===Object.prototype||Object.getPrototypeOf(o)===null)
const exact=(o,names)=>plain(o)&&Reflect.ownKeys(o).length===names.length&&names.every(k=>Object.hasOwn(o,k))
const num=n=>typeof n==='number'&&Number.isFinite(n)
const word=(v,list)=>typeof v==='string'&&list.includes(v)
const bool=v=>typeof v==='boolean'
const switches=['step','detail','shadows','effects','surfaces','size','world','auto']
const quality=v=>word(v,['low','mid','high'])
function validSwitch(k,v){
  if(k==='detail')return Number.isInteger(v)&&v>=1&&v<=5
  if(k==='auto')return bool(v)
  if(k==='world')return word(v,['simple','full'])
  if(k==='shadows'&&v==='off')return true
  return word(k,switches)&&word(v,['low','medium','high'])
}
function checkPicture(p){
  if(exact(p,['quality'])&&quality(p.quality))return ''
  if(!exact(p,['quality','graphics','info'])||!quality(p.quality))return 'bad'
  const {graphics:g,info:i}=p
  if(!exact(g,[...switches,'chosen'])||!bool(g.chosen)||
     !switches.every(k=>validSwitch(k,g[k])||k==='step'&&g[k]==='custom'))return 'bad'
  return exact(i,['pictures','ms','asked','drawn','points'])&&validSwitch('detail',i.asked)&&validSwitch('detail',i.drawn)&&
    [i.pictures,i.points].every(n=>Number.isSafeInteger(n)&&n>=0)&&(i.ms===null||num(i.ms)&&i.ms>=0)?'':'bad'
}
const refKinds=['thing','item','block','gadget','machine']
function validator(message,known){
  const isKnown=(kind,id)=>{try{return typeof known==='function'&&known(kind,id)===true}catch{return false}}
  const who=v=>v===null?'':typeof v==='string'&&isKnown('who',v)?'':'nobody'
  const ref=(kind,v)=>typeof v==='string'&&isKnown(kind,v)?'':'nothing'
  const data=message?.data,type=message?.type
  if(!plain(message)||!exact(message,['v','from','id','type','data']))return 'bad'
  if(message.v!==1||!['stage','director'].includes(message.from)||typeof message.id!=='string'||!idPattern.test(message.id)||typeof type!=='string'||!Object.hasOwn(dirs,type)||!plain(data))return 'bad'
  const direction=dirs[type]
  if(direction!=='both'&&direction!==message.from)return 'bad'
  const names=empty.has(type)?[]:type==='goto'&&Object.hasOwn(data,'angle')?[...keys.goto,'angle']:keys[type]
  if(!names||!exact(data,names))return 'bad'
  const checkTool=t=>{
    if(!exact(t,['kind','name','who','what','back'])||!word(t.kind,['select','move','build','dig','use','form','flag','stamp','spawn','send','carry']))return 'bad'
    if(['select','move','build','dig','use','form','flag'].includes(t.kind))return t.name===null&&t.who===null&&t.what===null&&t.back===null?'':'bad'
    if(t.kind==='stamp')return t.name===null? 'bad': (t.who===null&&t.what===null&&t.back===null?ref('machine',t.name):'bad')
    if(t.kind==='spawn')return t.name===null?'bad':(t.who===null&&t.what===null&&t.back===null?ref('gadget',t.name):'bad')
    if(t.kind==='send')return t.name===null&&t.what===null&&t.back===null?who(t.who):'bad'
    if(t.name!==null||t.who!==null||!word(t.back,['select','move'])||!exact(t.what,['kind','id'])||!word(t.what.kind,['resident','thing','item']))return 'bad'
    return t.what.kind==='resident'?who(t.what.id):ref(t.what.kind,t.what.id)
  }
  const checkBrush=b=>exact(b,['block','data','face','shape','high'])?ref('block',b.block)||(!num(b.data)||!word(b.face,['away','right','towards','left','up','down'])||!word(b.shape,['one','box'])||!num(b.high)?'bad':''):'bad'
  const checkForm=f=>exact(f,['shape','w','h','d','turn','tilt','roll','color','mat'])&&word(f.shape,Object.keys(shapes))&&['w','h','d','turn','tilt','roll'].every(k=>num(f[k]))&&(word(f.color,Object.keys(colours))||typeof f.color==='string'&&/^#[0-9a-f]{6}$/i.test(f.color))&&word(f.mat,materials)?'':'bad'
  const checkVolumes=v=>exact(v,['master','voice','piano','effects','music'])&&Object.values(v).every(n=>num(n)&&n>=0&&n<=1)?'':'bad'
  switch(type){
    case 'hello': case 'tags': case 'clean': case 'talk': return bool(data.ask??data.on)?'':'bad'
    case 'brush': return checkBrush(data.brush)||checkForm(data.form)
    case 'view': return word(data.name,viewNames)?'':who(data.name)
    case 'follow': case 'select': case 'frame.body': return who(data.who)
    case 'goto': {
      const a=data.angle
      const angle=!Object.hasOwn(data,'angle')||exact(a,['yaw','pitch'])&&num(a.yaw)&&num(a.pitch)&&Math.abs(a.yaw)<=Math.PI&&a.pitch>=0&&a.pitch<Math.PI/2
      return angle&&keys.goto.every(k=>num(data[k]))?'':'bad'
    }
    case 'landmark': return ['x','z','far'].every(k=>num(data[k]))?'':'bad'
    case 'arm': return checkTool(data.tool)
    case 'picture': return (data.key==='quality'?quality(data.value):validSwitch(data.key,data.value))?'':'bad'
    case 'volume': return word(data.key,['master','voice','piano','effects','music'])&&num(data.value)&&data.value>=0&&data.value<=1?'':'bad'
    case 'did': return typeof data.of==='string'&&idPattern.test(data.of)&&bool(data.ok)&&word(data.why,WHY)?'':'bad'
    case 'state': {
      const a=who(data.who)||who(data.following)
      if(a)return a
      if(!(word(data.view,[...viewNames,'Walk','Test'])||typeof data.view==='string'&&isKnown('who',data.view)))return 'nobody'
      if(checkTool(data.tool)||!exact(data.focus,['x','y','z'])||!['x','y','z'].every(k=>num(data.focus[k]))||!num(data.far)||![data.inside,data.sound,data.tags,data.hidden].every(bool)||checkPicture(data.picture)||checkVolumes(data.volumes))return 'bad'
      return checkBrush(data.brush)||checkForm(data.form)
    }
    case 'open': return word(data.section,SECTIONS)?who(data.who):'bad'
    default: return ''
  }
}
export function check(message,known){return validator(message,known)}

const timer=(name,...args)=>globalThis[name](...args)
export function createLink(side,{known,on={},peer=()=>{},Channel=BroadcastChannel,locks=globalThis.navigator?.locks}={}){
  const channel=new Channel(CHANNEL),page=Array.from(crypto.getRandomValues(new Uint8Array(8)),n=>'0123456789abcdefghijklmnopqrstuvwxyz'[n%36]).join('')
  let count=0,closed=false,heard='',peerOpen=false,misses=0,poll=null
  const pending=new Map(),pagehide=e=>{if(!e.persisted)line.close()}
  const post=(type,data,id=page+'-'+(++count))=>{if(closed)return false;channel.postMessage({v:1,from:side,id,type,data});return id}
  const markOpen=()=>{if(!peerOpen){peerOpen=true;misses=0;peer(true,'hello');startPoll()}}
  const startPoll=()=>{if(poll!==null||!locks?.query)return;poll=timer('setInterval',async()=>{if(closed||!peerOpen)return;try{const q=await locks.query(),name=LOCKS[side==='stage'?'director':'stage'];if((q.held||[]).some(x=>x.name===name))misses=0;else if(++misses>=2){gone('lock')}}catch{}},1000)}
  const gone=why=>{if(!peerOpen)return;peerOpen=false;heard='';misses=0;if(poll!==null){timer('clearInterval',poll);poll=null}peer(false,why)}
  const answer=(id,ok,why)=>post('did',{of:id,ok,why})
  channel.onmessage=async event=>{
    const m=event?.data
    if(!m||typeof m!=='object')return
    const reason=validator(m,known),isNewer=m.type==='bye.newer'&&side==='director'&&m.from==='director'
    if(reason){console.warn(Object.hasOwn(dirs,m.type)?m.type:'unknown');if(m.v===1&&m.from!==side&&idPattern.test(m.id||'')&&askTypes.includes(m.type))answer(m.id,false,reason==='nobody'?'nobody':reason==='nothing'?'nothing':'bad');return}
    if(m.from===side&&!isNewer)return
    if(m.type==='did'){const p=pending.get(m.data.of);if(p){pending.delete(m.data.of);timer('clearTimeout',p.timer);p.resolve({ok:m.data.ok,why:m.data.why})}return}
    if(m.type==='bye') {if(m.id.slice(0,8)===heard)gone('bye');return}
    if(m.type==='hello'){
      if(m.data.ask)post('hello',{ask:false})
      heard=m.id.slice(0,8);markOpen();try{on.hello?.()}catch{console.warn('hello')}
      return
    }
    if(m.from!==side){if(!heard)heard=m.id.slice(0,8);markOpen()}
    if(askTypes.includes(m.type)){
      let result='nothing'
      if(typeof on[m.type]!=='function')result='bad'
      else try{const r=await on[m.type](m.data);result=r===true?'':word(r,WHY)&&r? r:'nothing'}catch{result='nothing'}
      answer(m.id,result===''||result==='blocked',result);return
    }
    try{on[m.type]?.(m.data)}catch{console.warn(m.type)}
  }
  globalThis.addEventListener?.('pagehide',pagehide)
  post('hello',{ask:true})
  const line={ask(type,data){if(closed)return Promise.resolve({ok:false,why:'closed'});const id=page+'-'+(++count),m={v:1,from:side,id,type,data};const no=validator(m,known);if(no)return Promise.resolve({ok:false,why:no});return new Promise(resolve=>{const t=timer('setTimeout',()=>{pending.delete(id);resolve({ok:false,why:'closed'})},1000);pending.set(id,{resolve,timer:t});channel.postMessage(m)})},tell(type,data){if(closed)return false;const m={v:1,from:side,id:page+'-'+(++count),type,data};if(validator(m,known))return false;channel.postMessage(m);return true},get open(){return peerOpen},close(){if(closed)return;post('bye',{});closed=true;if(poll!==null)timer('clearInterval',poll);poll=null;for(const p of pending.values()){timer('clearTimeout',p.timer);p.resolve({ok:false,why:'closed'})}pending.clear();channel.close();globalThis.removeEventListener?.('pagehide',pagehide)}}
  return line
}

export async function holdWindow(side,{link,locks=globalThis.navigator?.locks}={}){
  let releaseLock=()=>{},held=false,done=false,lostResolve
  const lost=new Promise(resolve=>{lostResolve=resolve})
  if(!locks)return {held:true,lost,release(){}}
  const name=LOCKS[side]
  const attempt=steal=>{
    let enter
    const gate=new Promise(resolve=>{enter=resolve})
    const request=locks.request(name,steal?{steal:true}:{ifAvailable:true},lock=>{
      if(!lock){enter(false);return}
      held=true;enter(true)
      return new Promise(resolve=>{releaseLock=resolve})
    }).catch(err=>{if(held){done=true;lostResolve()}else enter(false);if(err?.name!=='AbortError')return})
    return {gate,request}
  }
  if(side==='director'){
    const first=attempt(false),got=await first.gate
    if(got)return {held:true,lost,release(){if(done)return;done=true;releaseLock()}}
    link?.tell('bye.newer',{})
    // The older one saves its draft and lets go. Only one that does not answer is pushed out.
    const until=Date.now()+3000
    while(!held&&Date.now()<until){await new Promise(resolve=>timer('setTimeout',resolve,100));await attempt(false).gate}
    if(!held)await attempt(true).gate
    return {held:true,lost,release(){if(done)return;done=true;releaseLock()}}
  }
  const until=Date.now()+1500
  while(!held&&Date.now()<until){const a=attempt(false);if(await a.gate)break;await new Promise(resolve=>timer('setTimeout',resolve,Math.min(100,Math.max(0,until-Date.now()))))}
  return {held,lost,release(){if(done)return;done=true;if(held)releaseLock()}}
}

export function watched(values,changed,skip=['corner']){
  let queued=false
  const value=new Proxy(values,{set(target,key,next){const old=target[key],ok=Reflect.set(target,key,next);if(ok&&!skip.includes(key)&&!Object.is(old,next)&&!queued){queued=true;queueMicrotask(()=>{queued=false;changed()})}return ok},deleteProperty(){return false}})
  return {value,apply(next){for(const key of Reflect.ownKeys(next||{}))if(Object.hasOwn(values,key))Reflect.set(values,key,next[key])}}
}
