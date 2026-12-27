// Opt-in stream entry. Reuse the signed-in viewer and its public snapshot.
// No second world, subscription, renderer, storage or copy of the stream key.
import {installReturn} from './return.js'
import {localize,msg,startLanguage,translateMarkup} from './lang.js'

void startLanguage()

async function open(){
  const res=await fetch(new URL('./live.html',import.meta.url),{referrerPolicy:'no-referrer'})
  if(!res.ok)throw Error(String(msg('Live shell unavailable')))
  const doc=new DOMParser().parseFromString(await res.text(),'text/html')
  doc.querySelectorAll('script').forEach(node=>node.remove())
  document.body.replaceWith(doc.body)
  translateMarkup(document.body)
  await import('./live.js')
  const q=new URLSearchParams(location.search)
  if((q.get('ui')||'full')!=='full'||q.get('journal')==='0')return
  const features=Object.fromEntries(['chronicle','clips','together','creations','following'].map(k=>[k,q.get(k)!=='0']))
  const {room}=window.egg
  let journal
  function stop(){journal?.destroy();journal=null}
  function sample(){
    if(room.role!=='stream')return stop()
    if(!room.live)return
    journal??=installReturn({features})
    journal.update(room.s)
  }
  // Slow public events survive in the snapshot's ring across several frames.
  // This display timer has no access to the worker's decision or control path.
  let timer=setInterval(sample,250)
  addEventListener('pagehide',()=>{clearInterval(timer);stop()})
  addEventListener('pageshow',e=>{if(e.persisted)timer=setInterval(sample,250)})
  sample()
}
try{await open()}catch{
  const notice=document.getElementById('waitText')
  if(notice)localize(notice,msg('The journal could not open. Reopen your usual stream link.'))
  throw Error(String(msg('Journal startup failed')))
}
