// slot.py owns the lock for the entire lifetime of a Python batch. Never
// terminate the lock holder to interrupt a question that is still running.
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {once} from 'node:events'
import {fileURLToPath} from 'node:url'

export const root=fileURLToPath(new URL('../../../',import.meta.url))
export const python=process.platform==='win32'?['py','-3.11']:['python3']

export async function host(){
  const [cmd,...flags]=python
  const proc=spawn(cmd,[...flags,'-B','-X','utf8','egg/tests/lab/live_host.py',process.execPath,...process.argv.slice(2)],
    {cwd:root,windowsHide:true,stdio:'inherit'})
  const [code]=await once(proc,'close')
  process.exitCode=code??1
}

export class ModelQueue{
  number=0
  batches=0
  waitMs=0
  async open(){
    if(this.child)return this.profile
    const before=performance.now()
    this.lines??=createInterface({input:process.stdin,crlfDelay:Infinity})[Symbol.asyncIterator]()
    process.stdout.write('open\n')
    this.child=true
    const profile=await this.read()
    this.waitMs+=performance.now()-before
    if(!profile.ready)throw Error(profile.error||'No running model')
    if(this.profile&&profile.model!==this.profile.model)throw Error('The active model changed between batches')
    this.batches++;this.since=performance.now()
    return this.profile=profile
  }
  async read(){
    const {done,value}=await this.lines.next()
    if(done)throw Error('Model slot closed before a reply. No question retried.')
    return JSON.parse(value)
  }
  async close(){
    if(!this.child)return
    process.stdout.write('close\n')
    this.child=false
    const code=await this.read()
    if(code)throw Error('Model slot exited '+code)
  }
  async ask(kind,c){
    if(this.busy)throw Error('Overlapping model calls')
    this.busy=true
    try{
      if(this.child&&performance.now()-this.since>117000)await this.close()
      await this.open()
      const id=++this.number
      process.stdout.write(JSON.stringify({id,kind,c})+'\n')
      const result=await this.read()
      if(result.id!==id)throw Error('Unexpected model reply id')
      return result
    }finally{this.busy=false}
  }
}
