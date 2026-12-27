// A lease exists only while this camera can see the screen. Poll the serial so
// the unchanged JPEG never needs fetching or decoding again.
export function createScreenLease(pc,{headers,onFrame,onStatus,request=fetch,bitmap=globalThis.createImageBitmap}={}){
  let pending,n,due=0,expires=0,state,visible=false
  const path='/pc/'+pc
  function stop(){
    visible=false;pending?.abort();pending=null;due=0
  }
  function update(inView,now=performance.now()){
    if(!inView||!bitmap||!headers){if(visible)stop();return}
    visible=true
    if(pending&&now>=expires){pending.abort();pending=null}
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
        if(next.hidden||next.state!=='on'){
          n=undefined;due=now+1500
          const status=next.hidden?'Private entry · screen hidden':next.installed===false?'Linux setup required':next.state||'Desktop unavailable'
          if(status!==state)onStatus(status)
          state=status
          return
        }
        if(!Number.isSafeInteger(next.n)||next.n<=0){
          if(state!=='Waiting for picture')onStatus('Waiting for picture')
          state='Waiting for picture';return
        }
        if(next.n===n)return
        const frame=await request(path+'.jpg?n='+next.n,options)
        if(!current()||!frame.ok)return
        const blob=await frame.blob()
        if(!current())return
        const img=await bitmap(blob)
        try{
          if(current()){onFrame(img);n=next.n;state='on'}
        }finally{img.close()}
      }catch(err){
        if(current()){
          n=undefined;due=now+2500
          if(state!=='Desktop unavailable')onStatus('Desktop unavailable')
          state='Desktop unavailable'
        }
      }finally{if(pending===wait)pending=null}
    }
    receive()
  }
  function clear(){stop();n=undefined;state=undefined}
  return {update,clear}
}
