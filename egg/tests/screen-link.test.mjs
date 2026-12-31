import assert from 'node:assert/strict'
import {test} from 'node:test'
import {registerHooks} from 'node:module'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'

const hook=registerHooks({load(url,ctx,next){if(url.endsWith('/screen-link.js')||url.endsWith('/forms.js'))return {...next(url,ctx),format:'module'};return next(url,ctx)}})
const {check,createLink,holdWindow,watched,WHY}=await import('../web/screen-link.js')
hook.deregister()
const known=(kind,id)=>({who:['Ada','Bo'],thing:['t1'],item:['i1'],block:['b1'],gadget:['g1'],machine:['m1']}[kind]||[]).includes(id)
const msg=(from,type,data,id='abcdefgh-1')=>({v:1,from,id,type,data})
const tool={kind:'select',name:null,who:null,what:null,back:null}
const brush={block:'b1',data:0,face:'up',shape:'one',high:0}
const form={shape:'box',w:1,h:1,d:1,turn:0,tilt:0,roll:0,color:'white',mat:'plain'}
const volume={master:.5,voice:.5,piano:.5,effects:.5,music:.5}
const samples={
  hello:{ask:true},bye:{},'bye.newer':{},brush:{brush,form},view:{name:'Orbit'},'view.reset':{},follow:{who:null},goto:{x:0,z:0,far:1,y:0},landmark:{x:20,z:-11,far:12},'frame.body':{who:'Ada'},arm:{tool},disarm:{},picture:{key:'quality',value:'mid'},tags:{on:true},volume:{key:'master',value:.5},clean:{on:true},select:{who:'Ada'},did:{of:'abcdefgh-2',ok:true,why:''},state:{who:null,view:'Walk',following:null,tool,focus:{x:0,y:0,z:0},far:1,inside:false,picture:{quality:'mid'},volumes:volume,sound:false,tags:true,hidden:false,brush,form},open:{section:'talk',who:null},talk:{on:true}
}
const dirs={hello:['stage','director'],bye:['stage','director'],'bye.newer':['director'],brush:['stage','director'],view:['director'],'view.reset':['director'],follow:['director'],goto:['director'],landmark:['director'],'frame.body':['director'],arm:['director'],disarm:['director'],picture:['director'],tags:['director'],volume:['director'],clean:['director'],select:['director'],did:['stage'],state:['stage'],open:['stage'],talk:['stage']}

test('message table accepts valid records and refuses missing, extra, wrong type, and wrong direction',()=>{
  for(const [type,data] of Object.entries(samples)){
    const from=dirs[type][0],m=msg(from,type,data)
    assert.equal(check(m,known),'',type)
    if(Reflect.ownKeys(data).length){const missing=structuredClone(m);delete missing.data[Reflect.ownKeys(missing.data)[0]];assert.notEqual(check(missing,known),'',type+' missing')}
    assert.notEqual(check({...m,data:{...data,extra:true}},known),'',type+' extra')
    assert.notEqual(check({...m,data:{...data,[Reflect.ownKeys(data)[0]]:'bad'}},known),'',type+' type')
    if(dirs[type].length===1)assert.notEqual(check({...m,from:from==='stage'?'director':'stage'},known),'',type+' direction')
  }
})

test('planted words are refused without being repeated in a reason',()=>{
  const planted='PLANTED secret words'
  for(const [type,data] of Object.entries(samples)){
    const walk=(value,path=[])=>{
      if(value&&typeof value==='object')for(const key of Reflect.ownKeys(value)){const copy=structuredClone(data);let target=copy;for(const part of path)target=target[part];target[key]=planted;const reason=check(msg(dirs[type][0],type,copy),known);assert.notEqual(reason,'',type+' '+[...path,key].join('.'));assert.ok(!reason.includes(planted));walk(value[key],[...path,key])}
    }
    walk(data)
    assert.ok(!check(msg(dirs[type][0],type,{...data,extra:planted}),known).includes(planted))
  }
})

class Bus {
  static all=new Set()
  static history=[]
  constructor(){this.onmessage=null;Bus.all.add(this)}
  postMessage(data){Bus.history.push(structuredClone(data));for(const line of Bus.all)if(line!==this)queueMicrotask(()=>line.onmessage?.({data:structuredClone(data)}))}
  close(){Bus.all.delete(this)}
}
const flush=()=>new Promise(resolve=>setImmediate(resolve))
test('hello is answered once and ask receives did; refusal paths answer safely',async t=>{
  Bus.all.clear();Bus.history=[]
  const stage=new Bus(),director=new Bus(),got=[]
  const s=createLink('stage',{Channel:class extends Bus{constructor(){super();return stage}},known,on:{view:()=>true}})
  const d=createLink('director',{Channel:class extends Bus{constructor(){super();return director}},known})
  await flush();await flush()
  assert.equal(Bus.history.filter(m=>m.type==='hello'&&m.data.ask).length,2)
  assert.equal(Bus.history.filter(m=>m.type==='hello'&&!m.data.ask).length,2)
  assert.equal(await d.ask('view',{name:'Orbit'}).then(x=>x.why),'')
  assert.deepEqual(await d.ask('view',{name:'missing'}),{ok:false,why:'nobody'})
  assert.equal(d.tell('view',{name:'missing'}),false)
  assert.equal(d.tell('select',{who:'Ada'}),true)
  await flush()
  d.close();s.close();assert.deepEqual(got,[])
  t.mock.timers.enable({apis:['setTimeout']})
  const lone=new Bus(),l=createLink('director',{Channel:class extends Bus{constructor(){super();return lone}},known})
  const timeout=l.ask('view',{name:'Orbit'});t.mock.timers.tick(1000);assert.deepEqual(await timeout,{ok:false,why:'closed'});l.close()
})

test('ask handler throws to nothing, unknown people to nobody, missing handler to bad',async()=>{
  Bus.all.clear()
  const left=new Bus(),right=new Bus()
  const s=createLink('stage',{Channel:class extends Bus{constructor(){super();return left}},known,on:{view:()=>{throw Error('private')}}})
  const d=createLink('director',{Channel:class extends Bus{constructor(){super();return right}},known})
  await flush();await flush()
  assert.deepEqual(await d.ask('view',{name:'Orbit'}),{ok:false,why:'nothing'})
  const old=known
  assert.equal(check(msg('director','follow',{who:'missing'}),old),'nobody')
  right.postMessage({v:1,from:'director',id:'director1-3',type:'follow',data:{who:'missing'}});await flush()
  assert.deepEqual(await d.ask('tags',{on:true}),{ok:false,why:'bad'})
  d.close();s.close()
})

test('bye from an older director does not close the newer peer',async()=>{
  Bus.all.clear();const stageWire=new Bus(),peerWire=new Bus(),peers=[]
  const stage=createLink('stage',{Channel:class extends Bus{constructor(){super();return stageWire}},known,peer:(...x)=>peers.push(x)})
  const say=(id,type,data)=>peerWire.postMessage({v:1,from:'director',id,type,data})
  say('direct01-1','hello',{ask:true});await flush()
  say('direct02-1','hello',{ask:true});await flush()
  say('direct01-2','bye',{});await flush()
  assert.equal(stage.open,true,JSON.stringify(peers));assert.deepEqual(peers.filter(x=>x[0]===false),[]);stage.close()
})

test('lock loss needs two consecutive failed queries after a peer was heard',async t=>{
  Bus.all.clear();const stageWire=new Bus(),peerWire=new Bus(),events=[],queries=[]
  t.mock.timers.enable({apis:['setInterval']})
  const locks={query:async()=>{const next=queries.shift()??[];return {held:next.map(name=>({name}))}}}
  const stage=createLink('stage',{Channel:class extends Bus{constructor(){super();return stageWire}},known,locks,peer:(...x)=>events.push(x)})
  const peer=new Bus();peer.postMessage({v:1,from:'director',id:'direct01-1',type:'hello',data:{ask:true}});await flush()
  queries.push(['egg-control'],[],[]);t.mock.timers.tick(1000);await flush();await flush();assert.equal(stage.open,true)
  t.mock.timers.tick(1000);await flush();await flush();assert.equal(stage.open,true)
  t.mock.timers.tick(1000);await flush();await flush();assert.equal(stage.open,false)
  assert.deepEqual(events,[[true,'hello'],[false,'lock']]);stage.close()
})

test('stage lock refuses a second owner and releases once available',async t=>{
  t.mock.timers.enable({apis:['setTimeout','Date']})
  let owner=false
  const locks={request:async(name,opts,callback)=>{
    if(opts.ifAvailable&&owner)return callback(null)
    owner=true
    return callback({name})
  }}
  const first=await holdWindow('stage',{locks});assert.equal(first.held,true)
  const secondPromise=holdWindow('stage',{locks})
  for(let i=0;i<15;i++){t.mock.timers.tick(100);await flush()}
  const second=await secondPromise
  assert.equal(second.held,false);first.release();first.release()
})

test('a Director denied both regular requests and takeover never reports holding the lock',async t=>{
  t.mock.timers.enable({apis:['setTimeout','Date']})
  const requests=[]
  const locks={async request(name,options){requests.push([name,options]);throw new Error('denied')}}
  const pending=holdWindow('director',{locks})
  await flush()
  for(let i=0;i<30;i++){t.mock.timers.tick(100);await flush()}
  const lease=await pending
  assert.equal(lease.held,false)
  assert.deepEqual(requests[0],['egg-control',{ifAvailable:true}])
  assert.deepEqual(requests.at(-1),['egg-control',{steal:true}])
  lease.release()
})

test('stage retries a reload gap and director sends bye.newer before stealing',async t=>{
  t.mock.timers.enable({apis:['setTimeout','Date']})
  class LockBox {
    owner=null
    rejectOwner=null
    queue=[]
    drain(){if(!this.owner&&this.queue.length)this.queue.shift()()}
    async request(name,options,callback){
      return new Promise((resolve,reject)=>{
        const abort=()=>reject(new DOMException('aborted','AbortError'))
        // Browsers refuse these pairs (Web Locks API, request() steps).
        if(options.signal&&(options.steal||options.ifAvailable))return reject(new DOMException('pair','NotSupportedError'))
        if(options.signal?.aborted)return abort()
        if(this.owner&&options.ifAvailable){Promise.resolve(callback(null)).then(resolve,reject);return}
        const start=()=>{
          const token={};this.owner=token
          this.rejectOwner=reject
          options.signal?.addEventListener('abort',abort,{once:true})
          Promise.resolve().then(()=>callback({name})).then(resolve,reject).finally(()=>{
            options.signal?.removeEventListener('abort',abort)
            if(this.owner===token){this.owner=null;this.drain()}
          })
        }
        if(this.owner&&options.steal){this.rejectOwner?.(new DOMException('stolen','AbortError'));this.owner=null}
        if(this.owner&&options.ifAvailable){Promise.resolve(callback(null)).then(resolve,reject);return}
        if(this.owner)this.queue.push(start)
        else start()
      })
    }
  }
  const locks=new LockBox(),first=await holdWindow('stage',{locks})
  const secondPromise=holdWindow('stage',{locks})
  setTimeout(()=>first.release(),800)
  for(let i=0;i<9;i++){t.mock.timers.tick(100);await flush()}
  const second=await secondPromise;assert.equal(second.held,true);second.release()

  const directorLocks=new LockBox(),old=await holdWindow('director',{locks:directorLocks}),sent=[]
  const newerPromise=holdWindow('director',{locks:directorLocks,link:{tell:(...args)=>{sent.push(args);return true}}})
  await flush();assert.deepEqual(sent,[['bye.newer',{}]])
  let early=false;newerPromise.then(()=>{early=true});for(let i=0;i<29;i++){t.mock.timers.tick(100);await flush()}
  assert.equal(early,false,'the older window has three seconds');t.mock.timers.tick(100);await flush();await flush()
  const newer=await newerPromise;assert.equal(newer.held,true);await old.lost;newer.release()
})

test('watched batches writes, skips corner, equality, and apply',async()=>{
  const raw={face:'up',corner:0},calls=[]
  const w=watched(raw,()=>calls.push('changed'))
  w.value.face='down';w.value.face='left';w.value.corner=1;await flush();assert.equal(calls.length,1)
  w.value.face='left';w.apply({face:'up',corner:2,newKey:1});await flush();assert.equal(calls.length,1);assert.equal(raw.corner,2)
})

test('switch routing and button behavior in a small VM page',async()=>{
  const source=readFileSync(new URL('../web/screen-switch.js',import.meta.url),'utf8')
  const run=({search='',hash='',choice=null,old=null,say='' }={})=>{
    const children=[],events={},dock={append:n=>children.push(n)},buttonStore=new Map(),storage=(v)=>({getItem:k=>v[k]??null,setItem:(k,x)=>v[k]=x,removeItem:k=>delete v[k]})
    const ss=storage(old===null?{}:{'egg-old':old}),ls=storage(choice===null?{}:{'egg-choice':choice}),nav=[]
    const window={location:{search,hash,replace:x=>nav.push(['replace',x]),assign:x=>nav.push(['assign',x])},stop:()=>nav.push(['stop']),sessionStorage:ss,localStorage:ls,addEventListener:(k,f)=>events[k]=f}
    const document={readyState:'complete',getElementById:id=>id==='dock'?dock:id==='say'?{value:say}:null,head:{append(){}},createElement:()=>({setAttribute(k,v){this[k]=v}}) ,addEventListener(){}}
    window.document=document
    const context={window,document,URLSearchParams,setTimeout:()=>1,clearTimeout(){},Promise}
    vm.runInNewContext(source,context)
    return {nav,children,ss,ls}
  }
  assert.equal(run().nav.length,0)
  assert.equal(run({choice:'stage',hash:'#KEY'}).nav[0][0],'stop')
  assert.deepEqual(run({choice:'stage',hash:'#KEY'}).nav,[['stop'],['replace','/screen.html#KEY']])
  assert.equal(run({choice:'stage',old:'1'}).nav.length,0)
  assert.equal(run({search:'?screen=old'}).ss.getItem('egg-old'),'1')
  const x=run(),b=x.children[0];assert.equal(b.id,'newScreen');b.onclick();assert.equal(x.ls.getItem('egg-choice'),'stage');assert.deepEqual(x.nav,[['replace','/screen.html']])
  const y=run({say:'unsent words'});y.children[0].onclick();assert.equal(y.nav.length,0);assert.equal(y.children[0].textContent,'Sure? Click again')
  y.children[0].onclick();assert.deepEqual(y.nav,[['replace','/screen.html']])
})

test('index loads one switch script before its first module',()=>{
  const html=readFileSync(new URL('../web/index.html',import.meta.url),'utf8'),lines=html.split('\n'),script=lines.findIndex(x=>x.includes('/screen-switch.js')),module=lines.findIndex(x=>x.includes('type="module"'))
  assert.equal(lines.filter(x=>x.includes('/screen-switch.js')).length,1);assert.ok(script>0&&script<module);assert.match(lines[script-1],/<link rel="icon"/)
})
