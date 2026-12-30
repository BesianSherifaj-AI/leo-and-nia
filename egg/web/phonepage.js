import {showSaveWarning,saveMessage} from './save-status.js'
import {mountPhone} from './phonepanel.js'
import {connect} from './remote.js'
import {createVoice} from './voiceplay.js'
import {msg,startLanguage} from './lang.js'

void startLanguage()

const key=location.hash.slice(1)||sessionStorage.getItem('studio')||''
history.replaceState(null,'',location.pathname)
let room,ac,voice
function enable(){
  if(ac)return ac.resume()
  ac=new AudioContext()
  const out=ac.createGain()
  out.connect(ac.destination)
  voice=createVoice(key,{master:1,voice:1},()=>ac,{voice:out})
}
const panel=mountPhone(document.getElementById('phone'),{
  online:()=>room?.live&&room.role==='host',
  send:r=>room?.live&&room.role==='host'?room.send('phone',r):panel.notice(msg('Studio disconnected.')),
  api:(...a)=>room.api(...a),key,enable})
if(!key)panel.notice(msg('Open Phone from the studio or use its address with /phone.html before the #.'))
else room=connect(key,{
  change(kind,h){
    if(kind!=='host')return
    showSaveWarning(document.getElementById('phoneSaveWarning'),h)
    panel.update(h)
  },
  state:v=>{
    if(v==='live'&&room.role==='host'){sessionStorage.setItem('studio',key);panel.notice('')}
    else panel.notice(v==='denied'||room.role==='stream'?msg('Use the studio key to open Phone.'):msg('Reconnecting…'))
  },
  closed:()=>panel.notice(msg('The studio is closed.')),error:message=>panel.notice(saveMessage(message)),note:panel.notice
})
// Play only the accepted call's current speaker. No separate speech generation.
setInterval(()=>{
  if(!room?.live||!voice)return
  const s=room.s,c=room.h.phone?.call
  const caption=c?.live.includes('You')&&c.live.includes(s.caption?.who)?s.caption:null
  voice.speech({session:s.session,caption,time:s.time,paused:s.paused,people:s.people})
},45)
