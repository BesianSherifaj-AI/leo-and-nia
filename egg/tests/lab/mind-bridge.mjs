// Engine tests reach the real Python mind store through this, so no SQL is imitated in JavaScript.
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export function mindBridge(folder=fs.mkdtempSync(path.join(os.tmpdir(),'egg-mind-'))){
  const child=spawn('py',['-3.11','-X','utf8',new URL('./mind_bridge.py',import.meta.url).pathname.replace(/^\/([A-Za-z]:)/,'$1'),folder],{stdio:['pipe','pipe','inherit']})
  const waiting=[],calls=[]
  createInterface({input:child.stdout}).on('line',line=>{
    const {ok,error}=JSON.parse(line),next=waiting.shift()
    error?next.reject(Error(error)):next.resolve(ok)
  })
  const ask=data=>new Promise((resolve,reject)=>{waiting.push({resolve,reject});child.stdin.write(JSON.stringify(data)+'\n')})
  const mind=(op,data)=>{calls.push({op,...data});return ask({op,...data})}
  return {folder,mind,calls,peek:(owner,more={})=>ask({op:'peek',owner,...more}),reopen:()=>ask({op:'reopen'}),
    close:()=>new Promise(resolve=>{child.on('exit',resolve);child.stdin.end()})}
}
