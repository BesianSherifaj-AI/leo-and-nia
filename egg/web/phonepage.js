import {showSaveWarning,saveMessage} from './save-status.js'
import {mountPhone,sendPhone} from './phonepanel.js'
import {connect} from './remote.js'
import {createVoice} from './voiceplay.js'
import {createFloor} from './voicefloor.js'
import {localize,msg,startLanguage} from './lang.js'

void startLanguage()

const key=location.hash.slice(1)||sessionStorage.getItem('studio')||''
history.replaceState(null,'',location.pathname+(location.search||''))
let room,ac,voice,closed=false
// Voice notes asked for here are answered here, not in the Director.
const reply=crypto.randomUUID()
const floor=createFloor('guest')
function enable(){
  if(closed)return
  if(ac)return ac.resume()
  ac=new AudioContext()
  const out=ac.createGain()
  out.connect(ac.destination)
  voice=createVoice(key,{master:1,voice:1},()=>ac,{voice:out},()=>!floor.mine())
}
const panel=mountPhone(document.getElementById('phone'),{
  online:()=>room?.live&&room.role==='host',
  send:r=>room?.live&&room.role==='host'?sendPhone(room,r.action==='play'?{...r,reply}:r):false,
  note:new URLSearchParams(location.search).get('viewers')==='1'?msg('Viewers hear what residents say on a call.'):undefined,
  api:(...a)=>room.api(...a),key,enable})
if(!key)panel.notice(msg('Open Phone from the studio or use its address with /phone.html before the #.'))
else room=connect(key,{feed:'P',
  change(kind,h){
    if(kind==='phoneNote'&&h.reply===reply){
      if(h.failed)panel.notice(msg('Voice note audio unavailable. The text is saved.'))
      else if(h.clip)panel.update({phoneClip:h.clip})
    }
    if(kind!=='host')return
    // Phone's restricted feed never carries the Director's private disk diagnostics.
    const warning=document.getElementById('phoneSaveWarning')
    if('saveError' in h)showSaveWarning(warning,h)
    else if(h.saved==='Save failed'){
      localize(warning,msg('Save failed. Keep the studio open.'))
      warning.hidden=false
    }else if(h.saved==='Saved'||h.saved==='Loaded')showSaveWarning(warning,{saveError:''})
    panel.update(h)
  },
  state:v=>{
    if(v==='live'&&room.role==='host'){sessionStorage.setItem('studio',key);panel.notice('')}
    else panel.notice(v==='denied'||room.role==='stream'?msg('Use the studio key to open Phone.'):msg('Reconnecting…'))
  },
  closed:()=>{stop();panel.notice(msg('The studio is closed.'));setTimeout(()=>window.close(),1500)},error:message=>panel.notice(saveMessage(message)),note:panel.notice
})
// Play only the accepted call's current speaker. No separate speech generation.
const speaking=setInterval(()=>{
  if(!room?.live||!voice)return
  const s=room.s,c=room.h.phone?.call
  const caption=c?.live.includes('You')&&c.live.includes(s.caption?.who)?s.caption:null
  voice.speech({session:s.session,caption,time:s.time,paused:s.paused,people:s.people,voiceCut:s.voiceCut})
},45)
// A browser may refuse window.close. The page then stays, with its notice and nothing running.
function stop(){
  if(closed)return
  closed=true
  clearInterval(speaking);floor.dispose();panel.stop?.()
  ac?.close().catch(()=>{});ac=voice=null
}
