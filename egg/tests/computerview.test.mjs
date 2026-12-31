import assert from 'node:assert/strict'
import {computerView,computerPoint,computerKey,heldKey,computerFilePath,createComputerInput,encodeComputerFile} from '../web/computerview.js'
import {createScreenLease} from '../web/desklease.js'

const area={left:10,top:20,width:1000,height:600}
assert.deepEqual(computerPoint(area,1280,720,510,320),{x:500,y:500})
assert.equal(computerPoint(area,1280,720,510,20),null)
assert.equal(computerPoint(area,1280,720,NaN,30),null)
assert.deepEqual(computerPoint(area,1280,720,1500,30,true),{x:1000,y:0})
assert.deepEqual(computerPoint({left:0,top:0,width:600,height:180},1280,720,140,0),{x:0,y:0})
assert.equal(computerPoint({width:0,height:0},1280,720,0,0),null)
assert.deepEqual(['KeyW','Digit7','ArrowLeft','ShiftRight','F5','Space','IntlRo'].map(code=>heldKey({code})),['w','7','Left','shift','F5','space',null])
assert.deepEqual(computerKey({key:'T',ctrlKey:true,shiftKey:true}),{op:'key',keys:'ctrl+shift+t'})
assert.deepEqual(computerKey({key:'F4',altKey:true}),{op:'key',keys:'alt+F4'})
assert.deepEqual(computerKey({key:'?'}),{op:'key',keys:'question'})
assert.deepEqual(computerKey({key:'PageDown'}),{op:'key',keys:'Page_Down'})
assert.deepEqual(computerKey({key:'é'}),{op:'type',text:'é'})
assert.equal(computerKey({key:'Escape'}),null)
assert.equal(computerKey({key:'a',isComposing:true}),null)
assert.equal(computerFilePath('/drive','..'),null)
assert.equal(computerFilePath('/drive','a/b'),null)
assert.equal(computerFilePath('/drive/work','é.txt'),'/drive/work/é.txt')
const bytes=Uint8Array.from({length:65539},(_,i)=>i%256)
assert.deepEqual(Buffer.from(encodeComputerFile(bytes),'base64'),Buffer.from(bytes))

const drain=()=>new Promise(resolve=>setImmediate(resolve))
const queued=[],errors=[]
let unblock
const blocked=new Promise(resolve=>{unblock=resolve})
const queue=createComputerInput(async e=>{
  queued.push(e)
  if(e.op==='down')await blocked
  if(e.op==='key'&&e.keys==='bad')throw Error('rejected')
},e=>errors.push(e.message))
queue({op:'down'});queue({op:'move',x:1});queue({op:'move',x:2});queue({op:'key',keys:'bad'})
for(let i=0;i<100;i++)queue({op:'key',keys:String(i)})
assert.equal(queue({op:'up'}),true)
assert.equal(queue({op:'up'}),false)
unblock();await drain()
assert.deepEqual(queued.slice(0,3),[{op:'down'},{op:'move',x:2},{op:'key',keys:'bad'}])
assert.equal(queued.at(-1).op,'up')
assert.equal(queued.length,50)
assert.deepEqual(errors,['rejected'])

const links=[],listeners=new Map(),timers=new Map(),urls=new Set()
let timerId=0,urlId=0,observer,allowed=false,confirmations=0
class Element{
  constructor(tag){this.tag=tag;this.style={setProperty(){}};this.children=[];this.dataset={};this.attributes={};this.value='';this.naturalWidth=1280;this.naturalHeight=720}
  append(...kids){this.children.push(...kids)}
  replaceChildren(...kids){this.children=kids}
  setAttribute(k,v){this.attributes[k]=String(v);if(k==='hidden')this.hidden=true}
  removeAttribute(k){delete this.attributes[k];delete this[k]}
  get textContent(){return this.children.map(c=>c instanceof Element?c.textContent:c).join('')}
  set textContent(v){this.children=[v]}
  focus(){document.activeElement?.blur();document.activeElement=this}
  blur(){if(document.activeElement===this){document.activeElement=null;this.onblur?.()}}
  addEventListener(k,v){this['on'+k]=v}
  click(){if(this.tag==='a')links.push(this.attributes);else return this.onclick?.()}
  getBoundingClientRect(){return {left:0,top:0,width:320,height:180}}
  setPointerCapture(id){this.pointer=id}
  hasPointerCapture(id){return this.pointer===id}
  releasePointerCapture(){delete this.pointer;this.onlostpointercapture?.()}
  async requestFullscreen(){document.fullscreenElement=this;this.onfullscreenchange?.()}
}
const add=(k,fn)=>listeners.set(k,fn),remove=(k,fn)=>{if(listeners.get(k)===fn)listeners.delete(k)}
globalThis.document={createElement:tag=>new Element(tag),hidden:false,addEventListener:add,removeEventListener:remove}
document.exitFullscreen=async()=>{const old=document.fullscreenElement;document.fullscreenElement=null;old?.onfullscreenchange?.()}
globalThis.addEventListener=add;globalThis.removeEventListener=remove
globalThis.IntersectionObserver=class{
  constructor(callback){this.callback=callback;this.targets=[];observer=this}
  observe(view){this.targets.push(view)}
  disconnect(){this.targets=[]}
  show(target,isIntersecting){this.callback([{target,isIntersecting}])}
}
globalThis.setTimeout=(fn,ms)=>{timers.set(++timerId,{fn,ms});return timerId}
globalThis.clearTimeout=id=>timers.delete(id)
const cycle=async max=>{
  for(const [id,{fn,ms}] of [...timers])if(ms<=max&&timers.delete(id))fn()
  await drain()
}
URL.createObjectURL=()=>{const url='blob:test-'+ ++urlId;urls.add(url);return url}
URL.revokeObjectURL=url=>urls.delete(url)
globalThis.confirm=()=>{confirmations++;return allowed}

const calls=[],commands=[],opened=[],machines={leo:{state:'on',hidden:false,n:1,fresh:false,internet:true,filter:true,user:'leo'},nia:{state:'on',hidden:false,n:2,user:'nia'}}
let installed=true,stalled,rejectPicture=false,off,delayedShot
const setupFacts=()=>off?{installed:false,setup:null,why:off}:{installed,setup:'wsl setup'}
const json=value=>({ok:true,json:async()=>value})
globalThis.fetch=async (url,options)=>{
  assert.equal(options.headers['X-Room-Key'],'host-test')
  const data=options.body&&JSON.parse(options.body)
  calls.push({url,data})
  if(url.endsWith('.jpg?n=1')||url.endsWith('.jpg?n=2'))return {ok:!rejectPicture,blob:async()=>new Blob(['dummy'])}
  if(url.includes('.json'))return json({...setupFacts(),...machines[url.split('/').at(-1).split('.')[0]]})
  const m=machines[data.pc]
  if(data.op==='shot'){
    assert.equal(url,'/api/computer')
    assert.equal(data.operatorPreview,true)
    assert.ok(m.hidden)
    return delayedShot||json({ok:true,n:m.n,...(data.n===m.n?{}:{image:'data:image/jpeg;base64,/9j/2Q=='})})
  }
  if(data.op==='hello')return json({ok:true,...setupFacts(),startWithEgg:false,pcs:machines,maxFileBytes:64})
  if(data.op==='stats')return json({ok:true,cpu:5,memory:{used:16,limit:32},disk:{used:256}})
  if(data.op==='context')return stalled?stalled:json({ok:true,password:'test-password'})
  if(data.op==='files')return json({ok:true,files:data.path==='/drive'?[{name:'work',dir:true}]:[{name:'a.txt',size:3},...Array.from({length:100},(_,i)=>({name:`b${i}.txt`,size:4}))]})
  if(data.op==='get')return json({ok:true,data:'YWJj'})
  if(data.op==='run')return json({ok:true,done:true,code:0,text:'done'})
  if(data.op==='privacy'){m.hidden=data.hidden;return json({ok:true,hidden:m.hidden})}
  return json({ok:true})
}
const room={s:{pcs:{leo:{input:'egg'},nia:{input:'linux'}}},send:(...args)=>commands.push(args)}
const deskFrames=[],deskStatus=[]
const desk=createScreenLease('nia',{headers:{'X-Room-Key':'host-test'},onStatus:value=>deskStatus.push(value),
  bitmap:async blob=>({blob,close(){}}),onFrame:img=>deskFrames.push(img.blob)})
const scene={decor:{furniture:{setDeskPreview:desk.setPreview}}}
const panel=computerView({room,scene},'host-test',pc=>opened.push(pc))
const walk=(node,test)=>node instanceof Element&&(test(node)?node:node.children.map(child=>walk(child,test)).find(Boolean))
const action=label=>walk(panel.root,n=>n.tag==='button'&&n.attributes['data-en-label']===label)
const input=label=>walk(panel.root,n=>n.attributes['aria-label']===label)
const setting=label=>walk(panel.root,n=>n.className==='switch'&&n.attributes['data-en-label']===label).children[0]
const count=pred=>calls.filter(pred).length
const sent=(op,pc='leo')=>calls.filter(c=>c.data?.op===op&&c.data?.pc===pc).map(c=>c.data)
assert.equal(calls.length,0)
panel.setOpen(true);await drain()
assert.ok(panel.root.textContent.includes('CPU 5 % · Memory 16 MB / 32 MB · Disk 256 MB'))
assert.equal(observer.targets.length,2)
const [leo,nia]=observer.targets
observer.show(leo,true);observer.show(nia,true);await drain()
assert.equal(count(c=>c.url.includes('.jpg?')),2)
await cycle(130)
assert.equal(count(c=>c.url.includes('.jpg?')),2)
const leoImage=leo.children[0],niaImage=nia.children[0],first=leoImage.src,second=niaImage.src
machines.leo.epoch=2
await cycle(130)
assert.notEqual(leoImage.src,first)
assert.equal(niaImage.src,second)
assert.ok(!urls.has(first))
action('Save Linux picture').click()
assert.equal(links.at(-1).href,leoImage.src)
machines.leo.epoch++;rejectPicture=true
await cycle(130)
assert.equal(leoImage.hidden,true)
assert.equal(action('Save Linux picture').disabled,true)
rejectPicture=false
await cycle(130)
assert.equal(leoImage.hidden,false)
machines.nia.state='off'
await cycle(130)
assert.equal(niaImage.hidden,true)
machines.nia.state='on'
await cycle(850)
assert.equal(niaImage.hidden,false)
const mouse={pointerId:2,button:0,clientX:160,clientY:90,preventDefault(){}}
leo.onpointerdown(mouse);leo.onpointerup(mouse)
const event=key=>({key,type:'keydown',preventDefault(){},stopPropagation(){}})
input("Leo's keyboard. Escape releases input.").onkeydown(event('w'))
input("Leo's keyboard. Escape releases input.").onkeydown(event('Escape'))
await drain()
assert.deepEqual(sent('down'),[{pc:'leo',op:'down',x:500,y:500,button:'left'}])
assert.deepEqual(sent('up'),[{pc:'leo',op:'up',x:500,y:500,button:'left'}])
assert.deepEqual(sent('key'),[{pc:'leo',op:'key',keys:'w'}])
assert.deepEqual(commands[0],['pcInput','leo','linux'])
assert.equal(document.activeElement,null)
await action('Full screen').click()
assert.ok(document.fullscreenElement?.children.includes(leo))
assert.equal(document.activeElement,input("Leo's keyboard. Escape releases input."))
leo.onpointerdown(mouse);await document.exitFullscreen();await drain()
assert.equal(document.activeElement,null);assert.equal(sent('up').length,2)

await action('Hide screen').click();assert.equal(leo.children[0].hidden,true)
assert.ok(panel.root.textContent.includes('Screen hidden for private input.'))
assert.deepEqual(sent('privacy'),[{op:'privacy',pc:'leo',hidden:true}])
const debug=setting('Show private screens in this window')
assert.ok(!debug.checked)
await cycle(130)
assert.equal(sent('shot').length,0)
const togglePreview=async checked=>{debug.checked=checked;debug.onchange({target:debug});await drain()}
await togglePreview(true)
assert.equal(leoImage.hidden,false)
assert.equal(action('Full screen').disabled,false)
assert.equal(action('Save Linux picture').disabled,true)
assert.equal(sent('shot','nia').length,0)
const privateUrl=leoImage.src
machines.nia.hidden=true // Private input begins while the preview is already on.
await cycle(350)
assert.equal(leoImage.src,privateUrl)
assert.equal(niaImage.hidden,false)
assert.ok(sent('shot','nia').length)
desk.update(true,0);await drain()
assert.equal(deskFrames.length,1)
assert.equal(deskFrames[0].type,'image/jpeg')
assert.equal(sent('privacy').length,1)
assert.equal(sent('privacy','nia').length,0)
let finishShot
delayedShot=new Promise(resolve=>{finishShot=resolve})
await cycle(350)
desk.update(true,350);await drain()
await togglePreview(false)
assert.ok(leoImage.hidden&&niaImage.hidden&&!urls.has(privateUrl))
assert.equal(action('Full screen').disabled,true)
assert.match(deskStatus.at(-1),/screen hidden/)
finishShot(json({ok:true,n:77,image:'data:image/jpeg;base64,/9j/2Q=='}))
await drain()
assert.ok(leoImage.hidden&&niaImage.hidden)
assert.equal(deskFrames.length,1)
assert.ok(machines.leo.hidden&&machines.nia.hidden)
desk.clear();delayedShot=null;machines.nia.hidden=false
leo.onpointerdown(mouse);observer.show(leo,false);await drain()
assert.equal(sent('up').length,3)
await action('Show screen').click();await action('Show password').click()
assert.equal(input('Current password').value,'test-password')
await action('Hide password').click();assert.equal(input('Current password').value,'')
let context
stalled=new Promise(resolve=>{context=resolve})
const pending=action('Show password').click()
const selection=input('Computer controls')
selection.value='nia';selection.onchange()
context(json({ok:true,password:'test-stale'}));await pending
assert.equal(input('Current password').value,'')
assert.equal(action('Show password').disabled,false)
stalled=null

 const passwordForm=walk(panel.root,n=>n.tag==='form'&&n.children.some(child=>child.attributes?.['data-en-label']==='Change password'))
const secret=walk(passwordForm,n=>n.type==='password')
secret.value='new-test-password';await passwordForm.onsubmit({preventDefault(){}})
assert.equal(secret.value,'');assert.deepEqual(sent('password','nia'),[{op:'password',pc:'nia',text:'new-test-password'}])
await setting('Internet').onchange({target:{checked:false}});await setting('Start with the Egg').onchange({target:{checked:true}})
assert.deepEqual(sent('settings','nia'),[{op:'settings',pc:'nia',internet:false}])
assert.ok(calls.some(c=>c.data?.op==='settings'&&!c.data.pc&&c.data.startWithEgg===true))

action('Sit at desk').click()
action('Arch Linux').click()
assert.deepEqual(commands.slice(-2),[['pcSit','nia'],['pcInput','nia','linux']])
action('Fresh Arch').click();await drain();assert.equal(sent('original','nia').length,0)
allowed=true;action('Fresh Arch').click();await drain()
assert.equal(sent('original','nia').length,1);assert.equal(confirmations,2)
action('Open').click();await drain();assert.ok(panel.root.textContent.includes('/drive/work'))
assert.ok(panel.root.textContent.includes('Files 1–100 of 101'))
action('Next files').click();assert.ok(panel.root.textContent.includes('b99.txt'))
action('Previous files').click()
await action('Download').click()
assert.deepEqual(sent('get','nia'),[{op:'get',pc:'nia',path:'/drive/work/a.txt',max:64}])
assert.equal(links.at(-1).download,'a.txt')
input('Choose a file to upload').files=[{name:'new.bin',size:3,arrayBuffer:async()=>new Uint8Array([0,129,255]).buffer}]
await action('Upload').click();await drain()
assert.deepEqual(sent('put','nia'),[{op:'put',pc:'nia',path:'/drive/work/new.bin',data:'AIH/'}])
input('Choose a file to upload').files=[{name:'huge.bin',size:65,arrayBuffer:async()=>assert.fail()}]
await action('Upload').click()
assert.equal(sent('put','nia').length,1)
const terminal=input('Terminal command')
terminal.value='printf done'
const form=walk(panel.root,n=>n.tag==='form'&&n.children.includes(terminal))
await form.onsubmit({preventDefault(){}})
assert.ok(panel.root.textContent.includes('done\nExit code 0'))
action('Egg workshop screen').click();assert.deepEqual(opened,['nia'])
assert.deepEqual(commands.slice(-2),[['pcInput','nia','egg'],['program','app','','home','nia']])

document.hidden=true;listeners.get('visibilitychange')()
assert.equal(timers.size,0);assert.equal(urls.size,0);assert.equal(observer.targets.length,0)
document.hidden=false;listeners.get('visibilitychange')();await drain()
assert.equal(observer.targets.length,2)
panel.setOpen(false)
assert.equal(timers.size,0);assert.equal(listeners.size,0);assert.equal(urls.size,0)
assert.equal(observer.targets.length,0)
installed=false;panel.setOpen(true);await drain()
assert.ok(panel.root.textContent.includes('Linux is not installed.'))
assert.ok(panel.root.textContent.includes('wsl setup'))
panel.setOpen(false)
// An Egg with another data folder has no Linux computers: the panel says so and offers no setup command.
off='This data folder has no Linux computers of its own, so they are off in this Egg.';panel.setOpen(true);await drain()
assert.ok(panel.root.textContent.includes(off))
assert.ok(!panel.root.textContent.includes('wsl setup'))
panel.setOpen(false)
console.log('Computers studio · input ordering, visibility, privacy, setup, controls, files and terminal pass')
