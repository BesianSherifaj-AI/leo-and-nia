import {h,text,group,note,button,field,fill,controls as uiControls,row} from './ui.js'
import {msg} from './lang.js'
import {askVoices} from './voiceoffer.js'
import {roughLanguages,voiceEngines,voiceLanguages,voiceRequest,voiceSample,voiceSelection} from './voicesettings.js'
import {fixedFace} from './bodies.js'

export function voiceAvailability(models,mouth=false){
  if(!models)return msg('Voice installation status is unavailable.')
  const missing=[!models.shqip&&'Kokoro Shqip',!models.zonos&&'ZONOS3-Mini',models.ctc===false&&'Omnilingual'].filter(Boolean).join(', ')
  if(!missing)return msg('Kokoro Shqip and ZONOS3-Mini are installed.')
  const values={missing,command:'py -3.11 -X utf8 egg/tts/fetch.py --install'}
  if(!models.shqip||!models.zonos)
    return msg('Missing or incomplete: {missing}. Run {command} and restart Egg. Egg tries older voices when a new voice is unavailable.',values)
  return mouth?msg('Missing or incomplete: {missing}. Run {command} and restart Egg. Mouth movement follows audio levels until word timing is installed.',values):
    msg('Missing or incomplete: {missing}. Run {command} and restart Egg.',values)
}

export function voiceControls(c,app,cast,edit){
  const get=()=>cast()?.voice||{},sel=()=>voiceSelection(get())
  const engine=c.pick(msg('Voice engine'),voiceEngines.map(([v,label])=>[v,msg(label)]),()=>sel().engine,v=>edit({engine:v}))
  const language=c.pick(msg('Voice language'),voiceLanguages.map(([v,label])=>[v,msg(label)]),()=>sel().language,v=>edit({language:v}),msg('Guides voice selection and word timing. ZONOS infers pronunciation from the text.'))
  const selectedEngine=engine.querySelector('select'),picker=h('select'),preset=field(msg('Old voice preset'),picker)
  const rough=note(msg('In our test, a speech recogniser understood little of the new voice in this language.'))
  picker.onchange=()=>{
    picker.touched=performance.now()
    edit({engine:'old',name:picker.value})
  }
  let names,old,signature
  c.bind(()=>{
    const current=get().name||'',available=app.status()?.voices
    preset.hidden=selectedEngine.value!=='old'
    rough.hidden=selectedEngine.value==='old'||!roughLanguages.has(sel().language)
    if(preset.hidden)return
    if(available!==names||current!==old){
      names=available
      old=current
      const choices=['',...new Set([...(available||[]),...(current?[current]:[])])]
      const joined=choices.join('\0')
      if(signature!==joined){
        signature=joined
        picker.replaceChildren(...choices.map(v=>h('option',{value:v},v?v.replace(/^Microsoft /,''):msg('Automatic preset'))))
      }
    }
    fill(picker,current)
  })
  const tuning=h('div.two',null,
    c.slider(msg('Speed'),{min:-6,max:6,get:()=>get().rate||0,set:v=>edit({rate:v})}),
    c.slider(msg('Pitch'),{min:-10,max:10,get:()=>get().pitch||0,set:v=>edit({pitch:v})}))
  return [engine,language,preset,tuning,rough]
}

export function voicePanel(c,app){
  const {room}=app,crew=()=>Object.keys(room.h.minds||{}),cast=n=>room.h.cast?.[n]
  const who=h('select'),availability=note(),controls=h('div'),message=h('p.note',{role:'status'})
  const player=h('audio',{controls:true,hidden:true,preload:'none','aria-label':msg('Voice preview')})
  let names,chosen=app.who,built,refreshers=[],settings,active
  const stop=()=>{
    active?.abort()
    active=null
    player.onended=null
    if(player.hasAttribute('src')){
      player.pause()
      player.removeAttribute('src')
      player.load()
    }
    player.hidden=true
    hear.disabled=!cast(chosen)
    text(hear,msg('Hear it'))
    text(message,'')
  }
  async function playPart(job,clip,data,seen){
    const limit=setTimeout(()=>job.abort(new Error('The voice sample took too long. Try again.')),25000)
    hear.disabled=true
    text(hear,msg('Preparing sample…'))
    try{
      let res=await room.api('voice-preview',data,job.signal)
      for(let i=0;i<5&&res.pending;i++){
        if(job!==active)return
        clip=res.retry||clip
        res=await room.api('voice-preview',{continuation:clip},job.signal)
      }
      if(job!==active||!player.isConnected)return
      if(res.pending)throw Error('The voice sample took too long. Try again.')
      if(!res.ok)throw Error('A voice sample could not be generated.')
      seen.add(clip)
      const next=res.timeline?.next
      player.onended=()=>{
        if(job!==active)return
        player.onended=null
        if(next&&!seen.has(next)&&seen.size<384)return playPart(job,next,{continuation:next},seen)
        active=null
      }
      const src=app.voiceClipURL(clip)
      player.src=src
      player.volume=Math.max(0,Math.min(1,app.prefs.master*app.prefs.voice))
      player.hidden=false
      player.play().catch(e=>{
        if(player.getAttribute('src')===src)text(message,e.name==='NotAllowedError'?
          msg('Use the audio player to hear the sample.'):msg('The voice sample could not be played.'))
      })
    }catch(e){
      if(job===active){
        player.onended=null
        text(message,msg(e.message))
      }
    }finally{
      clearTimeout(limit)
      if(job===active){
        hear.disabled=false
        text(hear,msg('Hear it'))
      }
    }
  }
  const hear=button(msg('Hear it'),()=>{
    const resident=cast(chosen)
    if(!resident||hear.disabled)return
    stop()
    const job=active=new AbortController(),id='preview-'+crypto.randomUUID()
    const [engine,language,preset]=settings.slice(0,3).map(el=>el.querySelector('select').value)
    const [rate,pitch]=Array.from(settings[3].children,el=>Number(el.querySelector('input').value))
    const voice={...resident.voice,engine,language,rate,pitch,name:engine==='old'?preset:resident.voice?.name}
    return playPart(job,id,voiceRequest({...resident,voice},{id,who:chosen,text:voiceSample(language)}),new Set())
  },'main',{'data-dock-control':'voice-preview'}) // dock
  player.onerror=()=>{if(player.hasAttribute('src'))text(message,msg('The voice sample could not be played.'))}
  who.onchange=()=>{
    chosen=who.value
    stop()
    app.refresh()
  }
  const install=button(msg('Install old voice pack'),()=>askVoices(app.status()?.voiceSetup,room,app.toast),'quiet')
  c.bind(()=>{
    const people=crew(),joined=people.join('\0')
    if(names!==joined){
      names=joined
      if(!people.includes(chosen)){
        chosen=people[0]
        stop()
      }
      who.replaceChildren(...people.map(n=>h('option',{value:n},n)))
    }
    if(who.value!==(chosen||''))who.value=chosen||''
    if(built!==chosen){
      built=chosen
      const n=chosen
      refreshers=[]
      settings=n?voiceControls(uiControls(refreshers),app,()=>cast(n),voice=>room.send('resident','edit',n,{voice})):[]
      controls.replaceChildren(...settings)
    }
    for(const refresh of refreshers)refresh()
    const status=app.status()
    const mouth=!!(chosen&&room.s&&!fixedFace(room.s,chosen))
    text(availability,status?voiceAvailability(status.voiceModels,mouth):msg('Checking voice installation…'))
    controls.hidden=who.disabled=!chosen
    if(!chosen)hear.disabled=true
    install.hidden=!status?.voiceSetup?.needed
  })
  return {body:group(msg('Resident voices'),field(msg('Resident'),who),controls,row(hear,install),player,message,availability),stop}
}
