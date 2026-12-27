// Sample only the instrument currently visible. Publish only changed readings.
import {readings} from './apps/monitor.js'
import {mapDoc} from './apps/map.js'
import {inbox,cameras} from './deskdevices.js'
import {deskSession} from './deskstations.js'
const polls=new WeakMap()
export function refreshInstrument(s){
  const d=s.desk
  if(!d||!['monitor','map','messages','camera','pictures'].includes(d.app)||d.ui?.off)return
  const session=deskSession(s),previous=polls.get(session)
  if(previous?.desk===d&&s.time>=previous.at&&s.time-previous.at<.5)return
  let doc
  if(d.app==='monitor'){
    doc=readings(s);doc.wh=+doc.wh.toFixed(2)
  }else if(d.app==='map'){
    const focus=d.doc?.target?.name
    try{doc=mapDoc(s,focus)}catch{doc=mapDoc(s)}
  }else if(d.app==='messages'){
    const messages=inbox(s,d.by)
    doc={messages,by:d.by,summary:messages.map(m=>m.from+' · '+m.text).join('\n')}
  }else{
    const feeds=cameras(s,d.by),key=feeds.map(f=>f.title+'/'+f.at).join('|')
    polls.set(session,{at:s.time,desk:d,key})
    if(key===(d.doc?.feedKey||''))return
    d.doc={...d.doc,feeds,feedKey:key};d.summary=feeds.map(f=>f.title).join(', ');d.rev++;return
  }
  const key=JSON.stringify(doc)
  polls.set(session,{at:s.time,desk:d,key})
  if(previous?.desk===d&&previous.key===key)return
  if(!previous&&key===JSON.stringify(d.doc))return
  d.doc=doc;d.summary=doc.summary.slice(0,1100);d.rev++
}
