import test from 'node:test'
import assert from 'node:assert/strict'
import {computerView} from '../web/computerview.js'

class Element{
  constructor(tag){Object.assign(this,{tag,dataset:{},children:[],value:''})}
  append(...items){this.children.push(...items)}
  replaceChildren(...items){this.children=items}
  setAttribute(k,v){this[k]=v}
  removeAttribute(k){delete this[k]}
  get textContent(){return this.children.map(item=>item.textContent??item).join('')}
  set textContent(value){this.children=[value]}
  addEventListener(){}
  blur(){}
  find(fn){
    if(fn(this))return this
    for(const item of this.children){
      const found=item.find?.(fn)
      if(found)return found
    }
  }
}

const drain=()=>new Promise(setImmediate)
async function studio(t,answer){
  const timers=new Map(),calls=[]
  const noop=()=>{}
  Object.assign(globalThis,{
    document:{createElement:name=>new Element(name),addEventListener:noop,removeEventListener:noop},
    addEventListener:noop,removeEventListener:noop,
    IntersectionObserver:class{observe(){}disconnect(){}},
    fetch:async (url,{body})=>{
      const data=body?JSON.parse(body):{url}
      if(body)calls.push(data)
      const result=await answer(data)??({hello:{installed:true},stats:{memory:37,limit:512,cpu:1,diskUsed:43},
        run:{done:false,job:'pending'},job:{done:true,code:7,text:'completed'}}[data.op]||{state:'on'})
      return {ok:true,json:async()=>({ok:true,...result})}
    }
  })
  t.mock.method(globalThis,'setTimeout',fn=>{timers.set(fn,fn);return fn})
  t.mock.method(globalThis,'clearTimeout',fn=>timers.delete(fn))
  const panel=computerView({room:{s:{},send:noop}},'fixture',noop)
  panel.setOpen(true)
  t.after(()=>{panel.setOpen(false);assert.equal(timers.size,0)})
  await drain()
 const form=panel.root.find(n=>n.tag==='form'&&n.children.some(child=>child['data-en-label']==='Run'))
  const input=form.children[0]
  return {panel,calls,input,submit(value){
    input.value=value
    return form.onsubmit({preventDefault:noop})
  },async cycle(){
    for(const fn of [...timers.keys()]){timers.delete(fn);fn()}
    await drain()
  }}
}

test('studio displays the memory limit reported by protocol 1',async t=>{
  const {panel}=await studio(t,()=>{})
  assert.match(panel.root.textContent,/37 MB \/ 512 MB/)
})

test('one missing Arch disk leaves the other computer accessible',async t=>{
  const {panel}=await studio(t,({url})=>url?.includes('leo.json')?{state:'off',installed:false}:undefined)
  const controls=panel.root.find(n=>n.className==='pc-controls')
  assert.equal(controls.hidden,false)
  assert.match(panel.root.textContent,/Leo.*not installed/i)
})

test('studio preserves leading and trailing shell input including a final newline',async t=>{
  const {submit,calls,input}=await studio(t,()=>{})
  const body='  printf "hello"  \n'
  await submit(body)
  assert.equal(calls.find(c=>c.op==='run').command,body)
  assert.equal(input.tag,'textarea')
  assert.equal(input.maxLength,20000)
})

test('a long studio command is polled by job and reaches a final exit code exactly once',async t=>{
  const {submit,cycle,calls,panel}=await studio(t,()=>{})
  await submit('fixture')
  await cycle()
  await cycle()
  assert.deepEqual(calls.filter(c=>['terminal','job'].includes(c.op)),[{op:'job',pc:'leo',job:'pending'}])
  assert.match(panel.root.textContent,/completed\nExit code 7/)
})

test('a late job cannot replace the result of a subsequent command',async t=>{
  const late=Promise.withResolvers()
  const {submit,cycle,panel}=await studio(t,data=>{
    if(data.op==='job'||data.op==='terminal')return late.promise
    if(data.command==='second')return {done:true,text:'new',code:0}
  })
  await submit('first')
  await cycle()
  await submit('second')
  late.resolve({done:true,text:'old',code:44})
  await drain()
  assert.match(panel.root.textContent,/new\nExit code 0/)
})

test('losing a job ends polling and reports the missing completion',async t=>{
  const {submit,cycle,calls,panel}=await studio(t,({op})=>op==='job'?{ok:false,why:'Job expired.'}:undefined)
  await submit('fixture')
  await cycle()
  await cycle()
  assert.match(panel.root.textContent,/Job expired/)
  assert.equal(calls.filter(c=>c.op==='job').length,1)
})
