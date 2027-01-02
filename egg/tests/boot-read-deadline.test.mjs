import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import test from 'node:test'

const worker=readFileSync(new URL('../web/worker.js',import.meta.url),'utf8')
// Exercise the worker entry point without loading its browser and renderer dependencies.
const bootSource=worker.slice(worker.indexOf('window.boot='))

test('a stalled initial load or status body rejects startup before opening a world',async()=>{
  for(const stalled of ['/api/load','/api/status']){
    const requests=[],deadlines=[],worlds=[],window={}
    const clock={timeout(ms){
      const controller=new AbortController()
      deadlines.push({ms,expire:()=>controller.abort(new DOMException('Startup read timed out','TimeoutError'))})
      return controller.signal
    }}
    const stalledRead=Promise.withResolvers()
    const fetch=async(path,{signal})=>{
      requests.push(path)
      const hang=()=>new Promise((_,reject)=>{
        signal?.addEventListener('abort',()=>reject(signal.reason),{once:true})
        stalledRead.resolve()
      })
      if(path===stalled&&path==='/api/load')return hang()
      return {ok:true,json:path===stalled?hang:async()=>({state:null})}
    }
    runInNewContext(bootSource,{window,fetch,AbortSignal:clock,createWorld:()=>worlds.push('new'),upgrade:()=>worlds.push('saved')})
    const boot=window.boot('test-key','unused')
    await stalledRead.promise
    assert.deepEqual(requests,['/api/load','/api/status'])
    assert.ok(deadlines.length&&deadlines.every(({ms})=>Number.isFinite(ms)&&ms>=30000&&ms<=300000),'initial reads need a generous finite deadline')
    for(const deadline of deadlines)deadline.expire()
    await assert.rejects(boot,{name:'TimeoutError'})
    assert.deepEqual(worlds,[])
  }
})
