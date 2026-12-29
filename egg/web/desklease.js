import {frameKey} from './linuxmonitor.js'
// A lease exists only while this camera can see the screen. Poll the serial so
// the unchanged JPEG never needs fetching or decoding again.
export function createScreenLease(pc,{headers,onFrame,onStatus,request=fetch,bitmap=globalThis.createImageBitmap}={}){
  let pending,key,due=0,expires=0,state,visible=false
  const path='/pc/'+pc
  function reset(label){
    key=undefined
    if(label!==state)onStatus(label)
    state=label
  }
  function stop(){
    visible=false;pending?.abort();pending=null;due=0
  }
  function update(inView,now=performance.now()){
    if(!inView||!bitmap||!headers){if(visible){stop();if(key)reset('Waiting for picture')}return}
    visible=true
    if(pending&&now>=expires){pending.abort();pending=null;reset('Desktop unavailable')}
    if(pending||now<due)return
    const wait=pending=new AbortController(),options={headers,signal:wait.signal,cache:'no-store'}
    due=now+350;expires=now+2500
    const current=()=>pending===wait&&!wait.signal.aborted
    async function receive(){
      try{
        const response=await request(path+'.json',options)
        if(!current())return
        if(!response.ok)throw Error('Desktop unavailable')
        const next=await response.json()
        if(!current())return
        const identity=frameKey(next)
        if(!identity){
          if(next.hidden||next.state!=='on')due=now+1500
          reset(next.hidden?'Private entry · screen hidden':next.installed===false?'Linux setup required':
            next.state==='on'?'Waiting for picture':next.state||'Desktop unavailable')
          return
        }
        if(identity===key)return
        if(key&&!key.startsWith((next.epoch??'legacy')+'/'))reset('Waiting for picture')
        const frame=await request(path+'.jpg?n='+next.n,options)
        if(!current())return
        if(!frame.ok){reset('Waiting for picture');return}
        const blob=await frame.blob()
        if(!current())return
        const img=await bitmap(blob)
        try{
          if(current()){onFrame(img);key=identity;state='on'}
        }finally{img.close()}
      }catch(err){
        if(current()){
          due=now+1500;reset('Desktop unavailable')
        }
      }finally{if(pending===wait)pending=null}
    }
    receive()
  }
  function clear(){stop();key=undefined;state=undefined}
  return {update,clear}
}
