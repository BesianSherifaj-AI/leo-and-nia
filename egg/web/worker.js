import {consoleInstallChoices,installPlacedConsole} from './world/console-install.js'
import {instrumentChoices,instrumentCommand} from './instrument-install.js'
import {placeLibraryModel} from './host-library.js'
import {mindDetails} from './mind-details.js'
import {createDirectorFacts,publicRequests} from './director-facts.js'
import {cameraReference,directorSettings} from './director-settings.js'
import {ownerPhone,publicActivity,publicView} from './public-view.js'
import {flightRows,refreshPrinterWindows} from './deskglance.js'
import {phoneBridge} from './phonebridge.js'
import {production,receiveParts,savedProduction} from './studiowire.js'
import {modelCommand} from './modeller.js'
import {flight,printerState,printerPiece} from './printer.js'
import {startRoads,vehicleGear,vehicleTool} from './vehicle.js'
import {roadTool} from './roads.js'
import {controls} from './vehicleactions.js'
import {initPhysics} from './physics.js'
import {clothSnapshot} from './cloth-panel.js'
import {projectConsoleLeads} from './console-lead-view.js'
import {arenaPublic,arenaControl,arenaDesk} from './arena.js'
// The one place where the simulation runs. It owns the save, all residents, their eyes
// and the public feed. Windows only send input and draw what they receive.
import {larder,lots} from './places.js'
import {createSceneAsync} from './scene.js'
import {eyeStart} from './picture-eyes.js'
import {nextTask} from './picture-tasks.js'
import {createStage,moveInfo,createWorld,upgrade,move,enqueue,halt,reset} from './engine.js'
import {animalCommand} from './animals.js'
import {createStageRoom} from './stageroom.js'
import {createLife,goalFor} from './life.js'
import {modelPicture} from './deepthink.js'
import {materialCommand,useMaterials} from './substances.js'
import {musicCommand,musicIndex} from './band.js'
import {isMusicPause} from './deskapps.js'
import {catalog} from './agenda.js'
import {picture} from './own.js'
import {publishInk} from './board.js'
import {index} from './grid.js'
import {blockCommand} from './blockcommands.js'
import {blockHistoryNotice,undoSession,undoChanged,redoChanged} from './block-history.js'
import {msg} from './lang.js'
import {editorState,placeCommand} from './plans.js'
import {closeDraft} from './place.js'
import {god,skySettings,worldSettings} from './god.js'
import {createSettingsTransactions,settingsObject} from './settings-transaction.js'
import {senses,setFeelText,eyesOpen,bodyEyesOpen,eyesUnavailable,setEyesUnavailable} from './senses.js'
import {fileIndex} from './deskedit.js'
import {connectComputer} from './deskdevices.js'
import {createLinuxDesktop} from './linuxdesktop.js'
import {refund,refusal,spend,drain} from './powers.js'
import {typingKey} from './deskkeys.js'
import {withDesk,deskPC,stationForPC,chairUser,pcNames,seatPC} from './deskstations.js'
import {send as sendMail} from './messages.js'
import * as bench from './workshop.js'
import {isMachine} from './things.js'
import {homePlace,clockText,dateText,airTemperature,skyText} from './clock.js'
import {saveFailure,closeFailure,building} from './save-status.js'
import {zone} from './nav.js'
import {contents} from './store.js'
import {doingText,label as itemLabel} from './agent.js'
import {sightLine} from './senses.js'
import {veil,live} from './mind.js'
import {restHands,step as express} from './express.js'
import {follow} from './cues.js'
import {feelText} from './touch.js'
import {handActivity} from './hands.js'
import {keptOrder} from './heldarms.js'
import {createSpeech} from './speech.js'
import {stepWorldPace,worldSpeed,speechActive} from './pace.js'
import {createRecorder} from './recorder.js'
import {seatPose,serializeSnapshot,worldSnapshot} from './snapshot.js'

import {useApprovedRigs} from './garmentState.js'
import {canShow} from './bodies.js'
useApprovedRigs(canShow)
setFeelText(feelText)
// The desk messenger is the resident's own phone line on a bigger screen.
connectComputer({control:bench.control,send(s,by,to,text){sendMail(s,by,to,text);return {ok:true}}})

window.boot=async function(key,url,{requireMigrationSave=false}={}){
  const deadlines={load:30000,status:15000,save:30000,quit:8000,blackbox:5000,stagefeed:5000}
  const api=async(path,data={},signal)=>{
    const response=await fetch('/api/'+path,{method:'POST',headers:{'X-Room-Key':key,'Content-Type':'application/json'},body:JSON.stringify(data),
      signal:signal??(Object.hasOwn(deadlines,path)?AbortSignal.timeout(deadlines[path]):undefined)})
    const result=await response.json()
    if(!response.ok)throw Object.assign(Error(result.error||'Local server unavailable'),{conflict:result.conflict})
    if(path==='save'&&result?.revision!==data.revision+1)throw Error('The server did not confirm the save.')
    return result
  }
  const bootDeadline=AbortSignal.timeout(120000)
  const [record,first]=await Promise.all([api('load',{},bootDeadline),api('status',{},bootDeadline)])
  let migrationPending=record.state&&(Object.values(record.state.minds||{}).some(m=>!m.residentId)||!record.state.pcs||record.state.arenaSite===undefined||record.state.landVersion!==2)
  const s=record.state?upgrade(record.state):createWorld()
  const physics=await initPhysics(s);startRoads(s)
  useMaterials(s)
  if(!record.state){for(const m of Object.values(s.minds))m.initiative=true;s.people.You.away=true}
  if(!s.v2){s.v2=true;for(const m of Object.values(s.minds))m.initiative=true}
  if(migrationPending&&requireMigrationSave){
    try{record.revision=(await api('save',{revision:record.revision,state:s})).revision}
    catch(e){physics?.dispose();throw Error(saveFailure(e))}
    migrationPending=false
  }
  const crew=()=>Object.keys(s.minds)
  let voiceFailure
  function voiceStatus(state,id){
    if(state==='preparing')console.info(msg('Preparing voices…').english,id)
    else{
      voiceFailure={state,id}
      console.warn(msg('Voice').english,msg('Failed').english,id)
    }
  }
  const speech=createSpeech(s,api,voiceStatus)
  const assetHeaders={'X-Room-Key':key}
  let scene
  for(const p of Object.values(s.people))p.speaking=false
  const isolated=first.isolated===true
  let model=first,chatLive=first.audience?.state==='live',paused=!!s.paused,recorder=createRecorder(api,()=>s)
  let revision=record.revision,dirty=!record.state,writing=null,watch=false,quitting=false,conflict=false,wasPaused=false
  let saveError='',saveStatus=dirty?'Saving…':'Loaded',lastTick=performance.now(),connectedAt=lastTick,savedAt=lastTick
  let full=true,changed=true,nextSlow=0,prev={},keys=new Set(),heldUntil=0
  const engineId=crypto.randomUUID()
  const sheets={wall:{of:()=>s,sent:0,ink:null},garden:{of:()=>s.boards.garden,sent:0,ink:null}}

  // ---- Minds --------------------------------------------------------------
  // Every thought is one numbered question over the socket, so many can be open at once.
  const socket=new WebSocket(url),asked=new Map(),times=[]
  let number=0,nextAnswer
  // After a queue expiry, wait for an open question to retire before taking another picture.
  const waitForSlot=()=>asked.size?Promise.race([(nextAnswer??=Promise.withResolvers()).promise,
    new Promise(resolve=>setTimeout(resolve,1000))]):undefined
  // The name of the town never reaches a window that can be on a stream.
  function post(audience,data){
    if(!watch||socket.readyState!==1)return
    // Free-form notices and program output belong only to the owner.
    const own=audience==='D'||audience==='R'||audience==='M'
    const packet=audience==='M'?ownerPhone(data):own?data:publicView(audience,data,true)
    if(audience==='H'&&!data.receipt&&!packet?.note)post('D',data)
    if(!packet)return
    // publicView already rounded its numbers; everything for the owner is walked here.
    const text=own?serializeSnapshot(packet):JSON.stringify(packet)
    socket.send(audience+(audience==='A'?veil(s,text):text))
  }
  function cancelQuestion(id,reason){
    const q=asked.get(id)
    if(!q)return
    // Retire the local callbacks even if the relay is already gone.
    q.no(Error(reason))
    if(isolated&&socket.readyState===1)try{socket.send('C'+id)}catch{}
  }
  function cancelBrain(name){
    for(const [id,q] of asked)if(name===undefined||q.name===name)
      cancelQuestion(id,name===undefined?'The model changed during this decision.':'Superseded decision')
  }
  const directorFacts=createDirectorFacts(doingText,itemLabel)
  const brain=(kind,context,first,timeout,generation=model.generation,eyeCapturedAt,onRequest,signal)=>new Promise((resolve,reject)=>{
    if(socket.readyState!==1)return reject(Error('Not connected'))
    if(isolated&&(!model.ready||generation!==model.generation))return reject(Error('Superseded decision'))
    if(signal?.aborted)return reject(Error('Superseded decision'))
    const id=++number,at=performance.now(),abort=()=>cancelQuestion(id,'Superseded decision')
    const done=f=>v=>{signal?.removeEventListener('abort',abort);clearTimeout(timer);asked.delete(id);onRequest?.(false);if(nextAnswer){nextAnswer.resolve();nextAnswer=null}times.push([performance.now(),performance.now()-at]);if(times.length>60)times.shift();recorder.questionEnd(id,v);f(v)}
    const timer=setTimeout(()=>cancelQuestion(id,'The model took too long.'),Math.max(1,timeout!=null?timeout+2000:(kind==='deepthink'?150000:model.provider==='local'?480000:180000)))
    asked.set(id,{kind,name:context.name,first,ok:done(resolve),no:done(reject)})
    signal?.addEventListener('abort',abort,{once:true})

    try{
      recorder.questionStart(id,context.name,kind,context)
      const stageFacts=stage.describe(context.name)
      if(stageFacts)context.where=stageFacts+' '+(context.where||'')
      if(context.linux?.input!=='linux'&&model.sees&&context.phone&&eyesOpen(s,context.name)){
        const before=context.image
        phone.crop(context.name,context)
        if(isolated&&before!==context.image){
          eyeCapturedAt=undefined
          if(context.motion)delete context.motion.legend
        }
      }
      // Only the isolated wire copy carries the capture clock.
      const timed=isolated&&Number.isSafeInteger(eyeCapturedAt)&&
        typeof context.image==='string'&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(context.image)
      const wire=timed?{...context,_eyeCapturedAt:eyeCapturedAt}:context
      socket.send('T'+JSON.stringify(isolated?[id,kind,wire,generation]:[id,kind,context]))
      directorFacts.question(s,kind,context)
      onRequest?.(true)
    }catch(e){asked.get(id)?.no(e)}
  })
  const paper=document.createElement('canvas')
  // What the eyes of a resident are drawn from: the real state, never a snapshot.
  const looked={all:true,n:0,list:new Set(),cells:null}
  function outlook(){
    const g=s.grid;if(looked.cells!==g.cells){looked.cells=g.cells;looked.all=true}
    for(const k of index(s).changed)looked.list.add(k)
    const news={all:looked.all,n:++looked.n,list:[...looked.list]};looked.all=false;looked.list.clear()
    return {...s,stage:stage.public(),blocks:g.cells,notes:g.notes||{},printer:printer(),fabrication:printerState(s),printPiece:printerPiece(s),consoleLeads:projectConsoleLeads(s),news,spin:g.spin,darts:g.darts,shots:[],sheets:{wall:s.lines,garden:s.boards.garden.lines},felled:g.felled||[],gear:Object.fromEntries(s.things.map(t=>[t.id,isMachine(t)?bench.gear(s,t.id):t]))}
  }
  // Something new in view, such as fresh clothes, is prepared in small steps. Only this look waits for it.
  async function look(view,n,scope,request){
    const signal=sight.signal,generation=model.generation
    const active=()=>scene===view&&awake&&eyesOpen(s,n)&&(!isolated||!paused&&generation===model.generation)
    let stop,abort,deadline
    try{
      for(let tries=0;tries<9&&active();tries++){
        const wait=view.focusEyes(outlook(),n,scope,request)
        if(!wait)break
        if(!stop){
          stop=new Promise(resolve=>{abort=resolve;signal.addEventListener('abort',abort,{once:true})})
          deadline=setTimeout(()=>{if(active())failEyes('A view exceeded 90 seconds.');else abort()},90000)
        }
        await Promise.race([wait,stop])
      }
      if(!active())return null
      const image=await capture(view,n,scope,request,true)
      return active()?image:null
    }catch(e){if(active())failEyes(e.message);return null}
    finally{if(stop){clearTimeout(deadline);signal.removeEventListener('abort',abort)}}
  }
  function capture(view,n,scope,request,later){
    if(scene!==view||!awake||!eyesOpen(s,n))return null
    // One lost picture is told and the next look tries again. Three in a row mean that the eyes are broken.
    const got=image=>{if(image!==undefined&&scene===view)missed=falls=0;return image}
    const lost=e=>{
      console.warn('Eyes: one picture failed. '+e.message)
      if(scene===view&&++missed>2)failEyes(e.message)
      return null
    }
    try{
      const image=view.capture(outlook(),n,scope,request,later)
      return image?.then?image.then(got,lost):got(image)
    }catch(e){return lost(e)}
  }
  function eyes(n,scope,request,patient){
    if(!eyesOpen(s,n)||!scene||!awake)return null
    // A photo, the telescope and a phone lens need their picture in this very step.
    return patient||request?.view?look(scene,n,scope,request):capture(scene,n,scope,request)
  }
  // The first look has the whole valley, both bodies and all clothes to prepare. The world
  // runs meanwhile, and nobody decides anything before they can see where they are.
  const canvas=document.getElementById('eyes'),eyeEvents=new AbortController()
  let awake=false,waking,sight,missed=0,falls=0,again
  function stopWake(){
    if(!waking)return
    const {deadline,retry,resume}=waking
    waking=null;clearTimeout(deadline);clearTimeout(retry);resume?.()
  }
  function dropEyes(){
    stopWake();awake=false;life.clearEyes()
    const old=scene;scene=undefined
    sight?.abort();sight=undefined
    old?.dispose()
  }
  function failEyes(message){
    setEyesUnavailable(s,true)
    dropEyes();missed=0
    // They go on without a picture, and the eyes are prepared again after a pause.
    const pause=Math.min(900,60*3**falls++)
    clearTimeout(again)
    if(!eyeEvents.signal.aborted)again=setTimeout(wake,pause*1000)
    console.warn('Eyes: '+message+' Next try in '+pause+' s.')
  }
  async function wake(){
    if(waking||awake||eyeEvents.signal.aborted)return
    const run=waking={deadline:setTimeout(()=>failEyes('Preparation exceeded 90 seconds.'),90000)}
    const current=()=>waking===run
    const began=performance.now()
    try{
      const view=await createSceneAsync(canvas,()=>{},false,null,{eyes:true,mouth:speech.mouth,assetHeaders})
      if(!current()){view.dispose();return}
      scene=view;sight=new AbortController()
      view.setScenery(s.scenery)
      await nextTask()
      if(!current())return
      view.prepareEyes(s)
      while(current()){
        let prepared=true,looking=false
        for(const n of crew()){
          await nextTask()
          if(!current())return
          if(!bodyEyesOpen(s,n))continue
          looking=true
          const wait=view.focusEyes(outlook(),n)
          if(wait){prepared=false;await wait;if(!current())return}
        }
        if(!looking||prepared&&view.dressed(s)&&view.built())break
        await new Promise(resolve=>{run.resume=resolve;run.retry=setTimeout(resolve,150)})
      }
    }catch(e){if(current())failEyes(e.message);return}
    if(!current())return
    stopWake();life.clearEyes();setEyesUnavailable(s,false);awake=true;missed=0
    console.info('Eyes open after '+((performance.now()-began)/1000).toFixed(1)+' s')
  }
  canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();failEyes('Graphics context lost.')},{signal:eyeEvents.signal})
  canvas.addEventListener('webglcontextrestored',wake,{signal:eyeEvents.signal})
  function closeEyes(){clearTimeout(again);opening.dispose();eyeEvents.abort();dropEyes()}
  const phone=phoneBridge(s,{api,post,eyes,drawing:arg=>picture(paper,arg==='garden'?s.boards.garden.lines:s.lines)})
  const printer=()=>flight(s)
  const desktop=createLinuxDesktop(s,{api,canSee:()=>model.sees,spend,refund,refusal,headers:assetHeaders,modelRoot:id=>scene?.decor?.wild.models.get(id)?.root,changed:touch,notify(n,text){
    live(s,n,text)
    const m=s.minds[n]
    m.news=[...(m.news||[]),{text,at:s.time}].slice(-6)
  }})
  const ready=()=>model.ready&&!paused&&!quitting&&!conflict&&socket.readyState===1&&(awake||eyesUnavailable(s)||!model.sees)
  // The private camera needs no viewer. It draws only while a model with sight is connected.
  function sampleEyes(n,urgent){
    if(!model?.sees)return undefined
    if(!awake||!scene)return null
    return capture(scene,n,undefined,{view:'moment',sample:true,urgent:!!urgent})
  }
  // A stop can overtake an automatic send on another studio socket.
  let stopRevision=0
  const stops=Object.create(null)
  function stopped(n){
    stops[n]=++stopRevision
    post('D',{host:{stops}})
  }
  const life=createLife(s,{desktop,stopped,hostApi:api,archive:(op,data)=>api('archive',{op,...data}),mind:(op,data)=>api('mind',{op,...data}),model:()=>model,ready,demo:()=>!model.ready&&!!model.demo,changed:touch,hostHeard:directorFacts.hear,
    released:(n,reason)=>{console.warn('Waiting ended for '+n+': '+reason);recorder.released?.(n,reason)},
    // On the graphics card they look at their own work. On the processor they remember it.
    picture:(lines,side,opts)=>model.sees?picture(paper,lines,side,opts):null,eyes:(n,...rest)=>model.sees?eyes(n,...rest):null,
    phonePicture:(n,context)=>phone.crop(n,context),modelImage:piece=>modelPicture(paper,piece),
    sampleEyes:isolated?sampleEyes:undefined,
    cancelBrain:isolated?cancelBrain:undefined,
    momentEyes:n=>model.sees&&eyesOpen(s,n)?scene.capture(outlook(),n,undefined,{view:'moment'}):null,
    engaged:()=>false,brain,waitForSlot,speak:speech.speak,voiceStatus})
  const host=god(s,life)
  restHands(s)
  const stage=createStageRoom(s,life,api,ready,touch)
  s.place??=homePlace();s.pantry??=larder();s.sky.sync??=true;s.settings.hidePlace??=true;s.settings.manner??='order';s.settings.wishes??='free';s.settings.printer??=1;s.settings.memory??=0;s.settings.gather??=false;s.settings.figures??=false;s.settings.thoughts??=false;s.settings.freeEnergy??=false;s.settings.powers??={}
  s.settings.voice??=true;s.settings.names??=true;s.settings.bubbles??=true;s.settings.bodies??='real';s.settings.speed??=1;s.settings.book??=2400;s.settings.heat??=1;s.settings.language??=''
  s.settings.goal??={label:'',target:lots.length,mode:'builds',now:0};s.settings.title??='AI World · Live with Leo & Nia'
  // A stream title nobody changed takes the new name of the game. A title the host wrote stays as it is.
  if(s.settings.title==='Leo & Nia · Live from the Egg')s.settings.title='AI World · Live with Leo & Nia'
  // No goal is shown until the host names one.
  // The valley has grown since older saves. A goal the host wrote stays as it is.
  if(s.settings.goal.mode==='builds'&&s.settings.goal.label==='Fill the valley together')s.settings.goal.target=lots.length

  let builds=0,editVersion=0,savedOrders=life.hasOrders()
  const simSettings=()=>({speed:s.settings.speed,paused})
  let skyRate,skySync,skyWeather,skyUntil,skyLights
  let transactions // dock: allocate the owner only when a private settings request arrives
  const settingsOwner=()=>transactions??=createSettingsTransactions({
    epoch:engineId,now:()=>performance.now(),available:()=>!conflict&&!quitting,
    sample(scope){
      if(scope==='world.sim')return simSettings()
      return scope==='world.sky'?skySettings(s.sky,s.time,s.scope):worldSettings(s)
    },
    signature(scope){
      if(scope==='world.sim')return JSON.stringify(simSettings())
      if(scope==='world.settings')return JSON.stringify(worldSettings(s))
      const {rate,sync,weather,until,lights}=s.sky
      skyRate=rate;skySync=sync;skyWeather=weather;skyUntil=until;skyLights=lights
      return JSON.stringify([rate,sync,weather,until,lights])
    },
    prepare(scope,patch){
      let candidate
      if(scope==='world.sim'&&settingsObject(patch)&&Object.hasOwn(patch,'paused')){
        if(Object.keys(patch).length!==1)return {code:'unsafe_batch'}
        if(typeof patch.paused!=='boolean')return {code:'invalid_value'}
        candidate={keys:['paused'],commit:patch.paused!==paused?()=>pause(patch.paused):null}
      }else candidate=host.prepareSettings(scope,patch)
      if(!candidate.commit)return candidate
      const settings={...s.settings},sky=s.sky,scopeValues=s.scope&&{...s.scope}
      const before={dirty,changed,editVersion,paused,lastTick,publish,heavy:s.heavy,savedPause:s.paused}
      const oldKeys=new Set(keys),oldPad=pad
      return {...candidate,rollback(){
        for(const key of Object.keys(s.settings))if(!Object.hasOwn(settings,key))delete s.settings[key]
        Object.assign(s.settings,settings)
        s.sky=sky
        if(scopeValues)Object.assign(s.scope,scopeValues)
        s.heavy=before.heavy;s.paused=before.savedPause
        ;({dirty,changed,editVersion,paused,lastTick,publish}=before)
        keys=oldKeys;pad=oldPad
      },commit(){
        candidate.commit()
        if(candidate.motion)life.clearEyes()
        if(candidate.approval)stage.holdRequests()
        editVersion++;touch()
      }}
    },
    applied(scope,keys,tick){recorder.host('settings.apply',{scope,keys,tick})},
    reply(route,packet){
      if(socket.readyState===1)try{socket.send('X'+JSON.stringify([route,packet]))}catch{}
    }
  })
  let writeId
  // A private answer about the owner's files is never written to the disk.
  function saveState(){const {voiceCut,...state}=s;return state.chat?.some(row=>row.hostFile)?{...state,chat:state.chat.filter(row=>!row.hostFile)}:state}
  async function writeSnapshot(){
    writeId??=crypto.randomUUID()
    let reply=await api('save',{revision,writeId,state:saveState()})
    if(reply.duplicate){
      // This receipt covers only the write whose reply went missing.
      // The current edits must be committed under their own revision.
      if(reply.writeId!==writeId)throw Error('The server did not confirm the save.')
      revision=reply.revision
      writeId=crypto.randomUUID()
      reply=await api('save',{revision,writeId,state:saveState()})
      if(reply.duplicate)throw Error('The server did not confirm the save.')
    }
    writeId=undefined
    return reply
  }
  function touch(){changed=dirty=true}
  function publishSave(){
    changed=true
    post('D',{host:{saved:saveStatus,saveError}})
    post('S',{host:{saved:saveStatus}})
    post('P',{host:{saved:saveStatus}})
  }
  async function save(){
    if(conflict)return
    // Another waiter may already have started the write covering this request.
    if(writing){await writing;return dirty?save():writing}
    if(!dirty)return
    dirty=false;savedAt=performance.now()
    s.paused=quitting?wasPaused:paused
    const orders=life.hasOrders(),version=editVersion
    savedOrders||=orders
    writing=writeSnapshot().then(r=>{
      revision=r.revision;migrationPending=false;savedOrders=orders
      if(builds){
        dirty=true;saveStatus='Save failed'
        saveError=saveFailure(Error(building))
        return false
      }
      saveStatus=(quitting&&dirty)||version!==editVersion?'Saving…':'Saved';saveError=''
      return true
    }).catch(e=>{
      // Stop on the first failed migration write. The owner can resume
      // explicitly while the warning stays up, or retry while paused.
      if(migrationPending&&!saveError&&!e.conflict)doors.pause(true)
      dirty=true;saveStatus='Save failed';saveError=saveFailure(e)
      if(e.conflict){conflict=true;paused=true;transactions?.reconcile('world.sim');life.clearEyes()}
      post('H',{error:e.message})
    }).finally(()=>{
      writing=null;publishSave()
    })
    return writing
  }

  // ---- What each window may see -------------------------------------------
  const activityTitle=a=>a?.title||(a?.secret?'':a?.idea)||''
  function privateMindDetails(n,m,p,label){
    const title=activityTitle(m.doing)
    const activity=m.doing||p.action&&!['idle','rest'].includes(p.action.op)?label+(title?': '+title:''):''
    return mindDetails(m,life.nextMindOrder(n),activity)
  }
  const task=(n,t)=>({id:t.id,given:t.given,text:t.text,from:t.from,sourceKind:t.sourceKind,sourceName:t.sourceName,must:t.must,status:t.status,at:t.at,result:t.result||t.why,secret:t.secret,queue:t.queue,blocked:life.blockedText(t,n),block:life.blockDetails(n,t),choice:t.choice,
    state:['waiting','thinking','doing','done','said','failed','paused','stopped'].includes(t.state)?t.state:
      t.status==='active'?'doing':t.status==='done'&&t.word?'said':t.status==='done'?'done':t.status==='failed'?'failed':t.status==='stopped'?'stopped':t.status==='paused'?'paused':'waiting',word:!!t.word,woke:t.woke})
  function publicLife(){
    const minds=Object.fromEntries(crew().map(n=>{
      const m=s.minds[n],a=m.doing,k=a&&catalog[a.kind]
      let bottom=a;while(bottom?.under)bottom=bottom.under
      const stream=bottom?.sourceKind==='stream'||m.tasks.some(t=>t.id===bottom?.row&&t.sourceKind==='stream')
      return [n,{residentId:m.residentId,mood:m.mood,feeling:m.feeling||'',feelingHost:!!m.feeling&&m.hostFeeling===m.feeling,...(s.settings.thoughts?{thought:m.thought||''}:{}),label:life.label(n),icon:k?.icon||'·',thinking:life.thinking(n),host:life.listening(n,true)||m.tasks.some(t=>t.must&&t.status==='active'&&t.sourceKind==='owner'),
        doing:a?{kind:a.kind,title:activityTitle(a),ask:a.ask,by:a.by,thought:a.secret?'':a.see||'',progress:a.progress??null,at:a.at,finished:!!a.finished,...(a.kind==='build'?{on:a.on}:a.kind==='site'?{make:a.make}:{}),host:!stream&&!!(a.must||a.host||bottom?.must||bottom?.host)}:null,
        recent:m.recent.slice(-6).map(r=>({kind:r.kind,label:catalog[r.kind]?.label||r.kind,title:r.title,ask:r.ask}))}]
    }))
    const {poll}=s,built=s.history.length+s.world.length+s.modelLibrary.length+s.grid.makes.filter(m=>m.done).length
    return {minds,flag:s.flag||null,events:s.events.slice(-24),garden:s.garden,hoops:s.hoops,game:s.game,basket:s.basket,soccer:s.soccer,built,
      requests:publicRequests(s.requests).sort((a,b)=>b.weight-a.weight||a.at-b.at).slice(0,8).map(({id,kind,idea,user,who})=>({id,kind,label:catalog[kind]?.label||'Question',idea,user,who})),
      credits:Object.entries(s.credits).filter(([k])=>k!=='chat').sort((a,b)=>b[1]-a[1]).slice(0,8),
      poll:poll&&{id:poll.id,ends:poll.ends,done:poll.done,winner:poll.winner,options:poll.options},
      show:{title:s.settings.title,goal:{...s.settings.goal,now:s.settings.goal.mode==='builds'?built:s.settings.goal.now},voice:s.settings.voice!==false,names:s.settings.names,bodies:s.settings.bodies,bubbles:s.settings.bubbles,captions:s.settings.captions!==false,figures:!!s.settings.figures,chatLive},
      engine:{ready:model.ready,label:isolated?(model.ready?(model.provider==='local'?'Local':'Vast'):'Manual'):model.ready?model.label+' · '+model.device:model.demo?'Scripted demo, no AI':'Their minds are asleep'},paused}
  }
  // Task words, private listening and the name of an awaited person stay in Director.
  // A viewer reads the fixed name of the activity instead.
  function publicLabel({label,doing}){
    const heard=label==='Listening to the stream'
    return doing?.kind==='task'&&!heard?catalog.task.label:publicActivity(label)??catalog[doing?.kind]?.label??'Free'
  }
  // Names and distances of whatever a resident can see from where they stand.
  function nearOf(n){
    const p=s.people[n],lens=sightLine(s,n),near=[]
    if(!lens.open)return near
    const see=(id,name,q,kind,h)=>{const d=Math.hypot(q.x-p.x,q.z-p.z),at={x:q.x,y:(q.y||0)+h,z:q.z};if(d>.5&&d<26&&lens.sees(at,kind==='person'?id:null,kind==='building'))near.push({id:kind+':'+id,name,kind,d:Math.round(d*10)/10,...at})}
    for(const [k,q] of Object.entries(s.people))if(k!==n&&!q.away)see(k,k==='You'?'Host':k,q,'person',1.85)
    for(const t of s.things){const q=t.big?t:s.items[t.id];if(q&&!q.hidden)see(t.id,t.name,q,'thing',.35)}
    for(const q of s.grid.makes)if(q.name)see(q.id??q.x+','+q.z,q.name,{x:(q.x+q.w/2)*.5,z:(q.z+q.d/2)*.5},'building',2.6)
    return near.sort((a,b)=>a.d-b.d).slice(0,12)
  }
  // The display in the eyes of the resident that the host is looking through.
  let peek=null,shown=null
  function hud(){
    if(!peek||!s.minds[peek])return null
    if(shown&&!(paused&&changed)&&shown.n===peek&&s.time-shown.at<.9&&s.time>=shown.at)return shown
    const p=s.people[peek],m=s.minds[peek],near=nearOf(peek)
    return shown={n:peek,at:s.time,...senses(s,peek),clock:clockText(s),date:dateText(s),air:airTemperature(s),energy:Math.round(m.mood.energy),feeling:m.feeling||'',goal:m.goal||'',thought:m.thought||'',see:m.doing?.see||'',held:[p.held,p.heldLeft].filter(Boolean).map(id=>s.things.find(t=>t.id===id)?.name||id.replace(/\d+$/,'')),bag:p.bag||{},near}
  }
  function hostView(){
    const recent=times.filter(t=>performance.now()-t[0]<60000)
    return {session:s.session,voiceFailure,stops,settings:s.settings,skills:s.skills,requests:s.requests.map(({lines,...r})=>r),model,saved:saveStatus,saveError,inside:!s.people.You.away,hud:hud(),place:s.place,sky:skyText(s),wishes:s.settings.wishes,wildlife:s.wildlife,
      directorFacts:Object.fromEntries(crew().map(n=>[n,directorFacts.read(s,n)])),
      worldSpeed:worldSpeed(s),speechSlow:speechActive(s)||!!s.paceClock,seatPose:seatPose(s.people.You)??null,
      load:{open:asked.size,minute:recent.length,wait:recent.length?Math.round(recent.reduce((a,t)=>a+t[1],0)/recent.length)/1000:0},
      count:{blocks:index(s).map.size,things:s.things.length,album:s.album.length},
      minds:Object.fromEntries(crew().map(n=>{const m=s.minds[n],p=s.people[n],blocked=life.blockDetails(n,life.currentBlock(n)),label=life.label(n)
        const result=m.result
        return [n,{mood:m.mood,pace:m.pace??'auto',guidance:m.guidance,initiative:m.initiative,vision:m.vision!==false,hearing:m.hearing!==false,heat:m.heat||1,tasks:[...life.orderList(n),...m.tasks.filter((r,i,list)=>i>=list.length-24||['active','waiting','paused'].includes(r.status))].map(t=>task(n,t)),book:m.book,error:m.error||'',archiveError:m.archiveError||'',memoryBackpressure:!!m.memoryBackpressure,feeling:m.feeling||'',goal:m.goal||'',thought:m.thought||'',thoughtAt:m.thoughtAt||null,modelState:life.modelState(n),...privateMindDetails(n,m,p,label),past:m.past||'',pages:(m.story||[]).length,story:(m.story||[]).slice(-40),food:Math.round(p.sense?.food??80),wet:Math.round((p.sense?.wet||0)*100),warm:Math.round((p.sense?.warm??21)*10)/10,bag:p.bag||{},
        movement:moveInfo(s,n),held:p.held||null,heldLeft:p.heldLeft||null,hands:feelText(s,n),handActivity:{right:handActivity(p,'right'),left:handActivity(p,'left')},keptOrder:keptOrder(p),ride:p.ride||null,label,blocked,thinking:life.thinking(n),last:result?{ok:result.ok,text:result.result}:null,see:m.doing?.see||''}]}))}
  }
  // A big save is sent once. After that only what changed.
  function heavy(out,snap,id,value,make){if(full||prev[id]!==value){Object.assign(snap,make());prev[id]=value}}
  function broadcast(now){
    if(!watch||socket.readyState!==1||socket.bufferedAmount>4_000_000)return
    const snap=worldSnapshot(s,{printer:printer(),gearFor:t=>isMachine(t)?bench.gear(s,t.id):t.vehicle?vehicleGear(t):t.big?{x:t.x,y:t.y,z:t.z,yaw:t.yaw,v:t.v,on:t.on,done:t.done}:{yaw:t.yaw,on:t.on,done:t.done}})
    snap.arenaSite=s.arenaSite
    snap.arena=arenaPublic(s)
    snap.fabrication=printerState(s)
    const m=snap.fabrication
    snap.caption=speech.caption()
    snap.voiceCut=Object.fromEntries(Object.entries(s.voiceCut||{}).filter(([n,id])=>Object.hasOwn(s.people,n)&&Number.isSafeInteger(id)))
    snap.paused=paused;snap.artShow=s.artShow||0;snap.drawSpeed=s.drawSpeed||1
    const out={full,snap}
    heavy(out,snap,'clothPanel',s.clothPanel?.rev,()=>({clothPanel:clothSnapshot(s.clothPanel)}))
    // Only a world with console leads speaks of them. An empty list once takes the last ones away.
    const consoleLeads=projectConsoleLeads(s),leadKey=consoleLeads.length?JSON.stringify(consoleLeads):''
    if(leadKey||prev.consoleLeads)heavy(out,snap,'consoleLeads',leadKey,()=>({consoleLeads}))
    if(full)out.engineId=engineId
    for(const [n,p] of Object.entries(s.people))if(p.seatAnchor?.desk)snap.people[n].deskPC=seatPC(p)
    const {leo,nia}=s.pcs
    heavy(out,snap,'madeSound',s.madeSoundEvent?.id,()=>({madeSoundEvent:s.madeSoundEvent||null}))
    heavy(out,snap,'madeAssets',s.madeRev,()=>({madeAssets:s.madeAssets||{}}))
    if(leo.gesture||nia.gesture)snap.pcCaps={leo:leo.gesture&&typingKey(s,'leo')?.key,nia:nia.gesture&&typingKey(s,'nia')?.key}
    const workshopOn=nia.desk?.app==='workshop'||nia.screen?.work
    heavy(out,snap,'pcs',[leo.input,leo.screenChosen,nia.input,nia.screenChosen,leo.gesture?.at,nia.gesture?.at,nia.layout?.x,nia.layout?.z,nia.layout?.blocked,
      nia.desk?.rev,nia.screen?.id,nia.screen?.off,nia.monitor?.serial,workshopOn?s.work.rev:''].join('/'),()=>({
      pcs:{leo:{input:leo.input,screenChosen:leo.screenChosen,gesture:leo.gesture},nia:{input:nia.input,screenChosen:nia.screenChosen,gesture:nia.gesture,layout:nia.layout,desk:nia.desk,
        work:workshopOn?withDesk(s,'nia',()=>bench.publicWork(s)):undefined,
        monitor:nia.monitor,screen:nia.screen?{...nia.screen,work:undefined}:null}}
    }))
    heavy(out,snap,'wildlife',s.wildlife?.rev||0,()=>({wildlife:s.wildlife?{enabled:s.wildlife.enabled,list:s.wildlife.list.map(({id,kind,name,x,y,z,yaw,phase,headYaw,walk,mode,hunger,sleep,curiosity,trust,learned})=>({id,kind,name,x,y,z,yaw,phase,headYaw,walk,mode,hunger,sleep,curiosity,trust,learned})),food:s.wildlife.food.map(({id,kind,x,y,z,available})=>({id,kind,x,y,z,available})),events:s.wildlife.events.slice(-8)}:null}))
    heavy(out,snap,'feature',s.artShow||0,()=>({featured:s.album.find(g=>g.id===s.artShow)||null}))
    heavy(out,snap,'printPiece',(m.legacy||m.tray||m.queue[0])?.id??null,()=>({printPiece:printerPiece(s)}))
    // Wipes can clear and replace ink between two consecutive messages.
    for(const [id,q] of Object.entries(sheets)){
      publishInk(out,id,q,full)
    }
    const grid=index(s)
    heavy(out,snap,'preview',s.preview||null,()=>({preview:s.preview||null}))
    heavy(out,snap,'materials',s.materialRev||0,()=>({materials:s.materials||{},materialRev:s.materialRev||0,materialSample:s.materialSample||null}))
    heavy(out,snap,'phoneGlass',[s.phoneRev,clockText(s),Object.values(s.phones).map(d=>[d.battery|0,d.buzz,d.charge]).join(),Object.values(s.people).map(p=>[p.held,p.heldLeft]).join()].join('/'),()=>({phoneDisplays:phone.displays(),phoneClip:s.phoneClip||null}))
    heavy(out,snap,'blockTypes',s.grid.types,()=>({types:s.grid.types||{}}))
    if(full||prev.cells!==s.grid.cells){snap.blocks=s.grid.cells;prev.cells=s.grid.cells;looked.all=true;grid.changed.clear()}
    else if(grid.changed.size){out.blocks=[...grid.changed].map(k=>{looked.list.add(k);return [k,s.grid.cells[k]||0]});grid.changed.clear()}
    // Free shapes never change once they stand, so only new ones and lost ones travel.
    if(full){snap.forms=s.forms||[];prev.forms=new Map((s.forms||[]).map(f=>[f.id,f]));prev.formRev=s.formRev}
    else if(prev.formRev!==s.formRev){
      prev.formRev=s.formRev;const now=new Map((s.forms||[]).map(f=>[f.id,f])),add=[],drop=[]
      for(const [id,f] of now)if(prev.forms.get(id)!==f)add.push(f)
      for(const id of prev.forms.keys())if(!now.has(id))drop.push(id)
      if(add.length||drop.length)out.forms=[add,drop];prev.forms=now
    }
    const shot=s.grid.shots.at(-1)?.id||0
    if(shot!==prev.shot){snap.shots=full?[]:s.grid.shots.filter(q=>q.id>(prev.shot||0));prev.shot=shot}
    heavy(out,snap,'roads',s.roadRev||0,()=>({roads:s.roads,roadRev:s.roadRev||0}))
    heavy(out,snap,'things',s.thingRev||0,()=>({things:s.things.map(({px,pz,check,keys,...t})=>t)}))
    heavy(out,snap,'notes',s.noteRev||0,()=>({notes:s.grid.notes||{},noteRev:s.noteRev||0}))
    heavy(out,snap,'work',[s.work.rev,s.formRev,s.thingRev,s.screen?.id,s.screen?.off].join('/'),()=>({work:bench.publicWork(s)}))
    snap.deskLoad=asked.size
    heavy(out,snap,'deskPhotos',s.deskPhotos?.at(-1)?.at,()=>({deskPhotos:s.deskPhotos||[]}))
    if(s.desk?.app==='printer'||nia.desk?.app==='printer')snap.deskQueue=flightRows(s)
    heavy(out,snap,'libraryIndex',s.work.rev,()=>({libraryIndex:Object.values(s.work.shelf).map(({name,kind,by,ref})=>({name,kind,by,ref}))}))
    heavy(out,snap,'desk',s.desk?.rev,()=>({desk:s.desk||null}))
    heavy(out,snap,'monitor',s.monitor?.serial,()=>({monitor:s.monitor||null}))
    heavy(out,snap,'fileIndex',(s.fileRev||0)+'/'+s.heavy,()=>({fileIndex:fileIndex(s)}))
    heavy(out,snap,'screen',(s.screen?.id||0)+'/'+(s.screen?.off||0),()=>({screen:s.screen?{...s.screen,work:undefined}:null}))
    heavy(out,snap,'cast',s.castRev||0,()=>({cast:Object.fromEntries(Object.entries(s.cast).map(([n,c])=>[n,{look:c.look}]))}))
    const slow=full||changed&&(paused||now>=nextSlow-250)||now>=nextSlow
    if(slow){
      nextSlow=now+400
      heavy(out,snap,'paint',s.paint.length+JSON.stringify(s.paint.at(-1)||''),()=>({paint:s.paint}))
      Object.assign(snap,publicLife())
      snap.show.production=program
      snap.show.streamCamera=directorSettings(undefined,s.settings.streamCamera,ref=>cameraReference(s,ref))
      snap.stage=stage.public()
    }
    const plot=s.plot?s.plot.at+'/'+s.plot.name+'/'+s.plot.cells.length+'/':'',progress=plot+(s.plot?.done??'')
    if(full||progress!==prev.plot){
      snap.plot=s.plot&&(full||!prev.plot||!prev.plot.startsWith(plot)?{...s.plot,log:undefined}:{...s.plot,log:undefined,cells:undefined,total:s.plot.cells.length})
      prev.plot=progress
    }
    heavy(out,snap,'musicKeys',s.musicKeys?.at(-1)?.id||0,()=>({musicKeys:s.musicKeys||[]}))
    heavy(out,snap,'musicRoom',s.musicRev||0,()=>({musicIndex:musicIndex(s),instruments:s.instruments||{},musicLevels:s.musicLevels||{}}))
    heavy(out,snap,'tune',s.tune?s.tune.id+'/'+!!s.tune.over:'',()=>({tune:s.tune}))
    heavy(out,snap,'heavy',s.heavy,()=>({world:s.world,gallery:s.gallery,notes2:s.notes2.slice(-12),boardTitle:s.boardTitle||null,gardenTitle:s.boards.garden.boardTitle||null,felled:s.grid.felled||[],makes:s.grid.makes.map(({log,...m})=>m)}))
    // A resident reading mail must not copy a conversation into the public phone glass.
    const conversations={}
    for(const [id,display] of Object.entries(snap.phoneDisplays||{})){
      if(!display.rows)continue
      conversations[id]=display
      snap.phoneDisplays[id]={...display,screen:'',rows:undefined,chat:undefined,image:undefined}
    }
    // A legacy model label can include a local filename or device description.
    const engine=snap.engine
    if(engine?.ready&&!isolated)snap.engine={ready:true,label:'Connected'}
    const minds=snap.minds
    if(minds)snap.minds=Object.fromEntries(Object.entries(minds).map(([n,m])=>[n,{...m,label:publicLabel(m)}]))
    post('A',out)
    if(minds)snap.minds=minds
    if(engine)snap.engine=engine
    // Keep the original studio's detailed panels and private phone glass.
    const privateScene={}
    for(const k of ['minds','events','stage','phoneDisplays','phoneClip','desk','pcs','monitor','screen','fileIndex','work','deskPhotos','libraryIndex','cast','notes','pcCaps','engine','types'])
      if(Object.hasOwn(snap,k))privateScene[k]=snap[k]
    if(privateScene.phoneDisplays)Object.assign(privateScene.phoneDisplays,conversations)
    // A slow frame already has a Director packet. Send intervening deltas on their own.
    if(!slow&&Object.keys(privateScene).length)post('D',{privateScene})
    if(slow){
      const view=hostView()
      heavy(out,view,'phoneMail',s.mailRev+'/'+crew().join(),()=>({phone:phone.view()}))
      if(full)view.damaged=Object.keys(s.damaged||{})
      view.stage=stage.host()
      view.arenaDesk=arenaDesk(s)
      heavy(out,view,'editor',s.editorRev||0,()=>editorState(s))
      heavy(out,view,'hostWork',s.work.rev,()=>({work:bench.hostWork(s)}))
      heavy(out,view,'chat',s.session+'/'+crew().join()+'/'+s.chat.length+'/'+s.chat.at(-1)?.id+'/'+life.chatEdits(),()=>({chat:s.chat.slice(-260)}))
      heavy(out,view,'album',s.heavy+'/'+s.album.length,()=>({album:s.album}))
      heavy(out,view,'stores',(s.storeRev||0)+'/'+s.heavy,()=>({stores:Object.fromEntries(Object.entries(s.grid.stores||{}).map(([k,q])=>[k,{blocks:q.blocks,things:q.things.map(t=>t.name)}])),pantry:s.pantry||{}}))
      heavy(out,view,'files',(s.fileRev||0)+'/'+Object.entries(s.files||{}).map(([k,f])=>k+f.at).join()+'/'+Object.values(s.grid.code||{}).map(c=>c.name+c.error).join(),()=>({files:s.files||{},code:s.grid.code||{}}))
      heavy(out,view,'casting',s.castRev||0,()=>({cast:s.cast}))
      // The Stage needs the controls and an unread dot, never the host's mail or chat.
      const {inside,saved,worldSpeed,speechSlow,seatPose,damaged,hud,phone:mail}=view
      const stageView={inside,saved,worldSpeed,speechSlow,seatPose,damaged:damaged?.map(()=>'Damaged entry'),settings:{speed:view.settings.speed},
        hud:hud&&{n:hud.n,clock:hud.clock,near:hud.near,smell:hud.smell,touch:hud.touch}}
      if(mail){
        stageView.phoneWaiting=!!mail.call?.ringing?.includes('You')||mail.messages.some(m=>m.from!=='You'&&!Object.hasOwn(m.read,'You'))
        // The full mail goes first, so a Phone window never shows the empty public shape.
        post('M',{ownerPhone:{phone:mail}})
        post('P',{host:{phone:mail,saved}})
      }
      post('S',{host:stageView})
      post('D',{privateScene,host:view})
      changed=false
    }
    full=false
  }

  // ---- Input ----------------------------------------------------------------
  let pad=null,driveKeys=new Set(),drivePad=false
  const driveCodes=['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowLeft','ArrowDown','ArrowRight']
  function walk(dt,now){
    const p=s.people.You,axis=(a,b)=>Number(keys.has(a))-Number(keys.has(b))
    if(p.away)return
    if(now>heldUntil){keys.clear();pad=null}
    const ride=p.ride&&s.things.find(t=>t.id===p.ride)
    if(ride){
      if(ride.driveOff||ride.vehicle&&(ride.rider!=='You'||ride.boarding))return
      const f=axis('KeyW','KeyS')||axis('ArrowUp','ArrowDown'),r=axis('KeyD','KeyA')||axis('ArrowRight','ArrowLeft')
      ride.keys=true;ride.driven=s.time;ride.goalSpeed=(ride.boot?0:pad?.[0]??f)*(1.2+(ride.speed||5)*.75);ride.steer=pad?.[1]??r*1.7;if((f||pad?.[0])&&!ride.on){ride.on=true;s.thingRev++}
      return
    }
    if(!keys.size){if(!p.action)p.walk=0;return}
    const r=axis('KeyD','KeyA'),f=axis('KeyW','KeyS')
    p.pitch=Math.max(-1.4,Math.min(1.4,p.pitch+axis('ArrowUp','ArrowDown')*dt*1.5))
    if(p.seated||p.sitProgress||['stand','sit'].includes(p.action?.op))return
    const speed=dt*((r||f)&&keys.has('ShiftLeft')&&drain(s,'You','run',dt).ok?4.6:2.1)/Math.max(1,Math.hypot(r,f))
    p.yaw+=axis('ArrowRight','ArrowLeft')*dt*1.9
    if(p.action&&p.action.op!=='jump')halt(s,'You')
    move(s,'You',(Math.sin(p.yaw)*f+Math.cos(p.yaw)*r)*speed,(-Math.cos(p.yaw)*f+Math.sin(p.yaw)*r)*speed)
  }
  function wipe(kind){
    if(!['Minds','Environment','Everything','Skills','Creations'].includes(kind))return
    if(kind==='Skills')return reset(s,kind)
    stage.reset(kind)
    for(const n of crew())life.cancel(n)
    const kept=s.settings,away=s.people.You.away
    reset(s,kind)
    if(kind==='Everything'||kind==='Creations'){delete s.roads;s.roadRev=(s.roadRev||0)+1;startRoads(s)}
    if(kind==='Everything'){delete s.materials;delete s.materialSample;s.materialRev=(s.materialRev||0)+1;useMaterials(s)}
    if(kind==='Everything'||kind==='Creations'){delete s.pc;delete s.modelDrafts;delete s.modelGifts;if(s.desk?.app==='model')delete s.desk}
    if(kind==='Everything'||kind==='Creations'){delete s.songbook;delete s.musicRecording;delete s.instruments;delete s.musicLevels;delete s.musicKeys;if(s.desk?.app==='music')delete s.desk;s.musicRev=(s.musicRev||0)+1}
    s.settings=kept;s.place??=homePlace();s.sky.sync??=true;s.requests??=[];s.credits??={};s.v2=true;s.people.You.away=away
    if(kind==='Everything'||kind==='Environment')transactions?.reconcile('world.sky',true)
    if(kind==='Everything'){s.credits={};s.viewers=[];s.requests=[];s.poll=null;for(const m of Object.values(s.minds))m.initiative=true}
    s.caption=null;s.lines2=[];delete s.voiceCut;delete s.expressions;voiceFailure=undefined;speech.reset()
    for(const p of Object.values(s.people)){delete p.face;delete p.gesture;delete p.lean;p.speaking=false}
    s.castRev=(s.castRev||0)+1;s.thingRev=(s.thingRev||0)+1;full=true;keys.clear();life.reset()
  }
  const limbs=createStage(s)
  let program=production({},savedProduction(s.settings.streamProduction))
  const drafts=Object.fromEntries(pcNames.map(pc=>[pc,receiveParts(cmd=>doors.modelEdit(cmd,pc))]))
  const opening=eyeStart(wake)
  if(isolated){opening.dispose();void wake()}
  function pause(on){
    if(conflict&&!on)throw Error('A newer snapshot exists.')
    if(paused&&!on){lastTick=performance.now();publish=0}
    if(on)life.pause()
    s.paused=paused=!!on;doors.releaseControls(false)
  }
  const doors={
    'settings.apply':(...args)=>settingsOwner().apply(...args),
    'settings.read':(...args)=>settingsOwner().read(...args),
    studio:opening.studio,
    hostFiles(v){life.hostFiles(v)},
    pcInput(pc,input){
      desktop.switchInput(pc,input)
      s.pcs[pc].screenChosen=true
      touch()
    },
    pcSit(pc){
      if(!pcNames.includes(pc))throw Error('Choose Leo or Nia.')
      if(s.pcs[pc].layout?.blocked)throw Error('No clear space for that desk and chair in this room.')
      const p=s.people.You,other=chairUser(s,pc,'You'),target=stationForPC(pc)
      if(p.away)throw Error('Step inside first.')
      if(other)throw Error(other+' is at this chair.')
      if(p.seated==='computer'&&seatPC(p)===pc)return
      keys.clear();halt(s,'You')
      enqueue(s,'You',[...(p.sitProgress||p.seated?[{op:'stand'}]:[]),{op:'station',target},{op:'sit',target}])
    },
    broadcast(patch){
      const next=production(program,patch)
      if(next.screen!==program.screen||next.theme!==program.theme)s.settings.streamProduction=savedProduction(next)
      program=next
    },
    streamCamera(patch){
      s.settings.streamCamera=directorSettings(s.settings.streamCamera,patch,ref=>cameraReference(s,ref))
      touch()
    },
    modelPart(id,offset,part,name,pc=deskPC(s,'You')){
      if(!pcNames.includes(pc))throw Error('Choose Leo or Nia.')
      return drafts[pc](id,offset,part,name)
    },
    phone:phone.input,
    async deliver(id,owners,command){
      const [kind,...args]=command
      let ok=false
      try{
        if(!['chat','stop','phone','direct','task'].includes(kind))return
        if(Object.entries(owners).some(([name,identity])=>!identity||s.minds[name]?.residentId!==identity))return
        const delivered=s.deliveryIds??=[]
        if(delivered.includes(id)){ok=true;return}
        const result=doors[kind](...args)
        ok=result!==false
        if(ok){
          delivered.push(id)
          if(delivered.length>2048)delivered.shift()
        }
      }catch(e){post('D',{error:e.message})}
      finally{post('H',{receipt:id,ok})}
    },
    hold(n,part,point){limbs.hold(n,part,point)},
    release(n,part){limbs.release(n,part)},
    attach(){watch=true;full=true},
    detach(){watch=false;return doors.releaseControls()},
    releaseControls(persist=true){
      keys.clear();pad=null;driveKeys.clear();drivePad=false;bench.release(s,'You');stage.disconnect()
      for(const n in s.people)limbs.release(n)
      if(persist&&!quitting&&(savedOrders||life.hasOrders()))return save()
    },
    async libraryPlace(id){
      const r=await placeLibraryModel(s,id,api,()=>!quitting)
      post('H',r.ok?{note:r.text}:{error:r.text})
    },
    stage(op,data){stage.command(op,data)},
    arena(cmd){const r=arenaControl(s,cmd);post('H',r.ok?{note:r.text}:{error:r.text})},
    animals(command){const r=animalCommand(s,'You',command||{});if(s.wildlife)s.wildlife.rev++;post('H',{note:r.text})},
    material(data){post('H',{note:materialCommand(s,'You',data).text})},
    music(data,pc=deskPC(s,'You')){
      desktop.switchInput(pc,'egg')
      const note=withDesk(s,pc,()=>musicCommand(s,'You',data))
      if(note)post('H',{note})
    },
    control(id,part,value){const r=bench.control(s,'You',id,part,value);if(!r.ok)post('H',{note:r.text})},
    workshop(reply,pc=deskPC(s,'You')){
      desktop.switchInput(pc,'egg')
      const r=withDesk(s,pc,()=>bench.apply(s,'You',reply))
      if(r.job)enqueue(s,'You',[r.job])
      if(r.text)post('H',{note:r.text})
    },
    model(v){
      if(isolated){
        if(!v?.isolated||!Number.isSafeInteger(v.generation)||v.generation<=(model.generation??-1))return
        if(!['manual','local','vast'].includes(v.provider)||v.ready!==(v.provider!=='manual'))return
      }
      // A new offline status can change link preferences without replacing a mind.
      if(isolated?(model.ready||v.ready):model.ready&&(!v.ready||model.generation!==v.generation)){
        if(model.ready)speech.reset()
        life.modelLost()
      }
      model=v
      if(!quitting&&!model.ready&&life.hasOrders()){touch();return save()}
    },
    // The server says when the Twitch chat connects or drops. Nothing about it is saved.
    chatLive(on){chatLive=on===true},
    sentence(id,text){asked.get(id)?.first?.(text)},
    thought(id,result,error){const q=asked.get(id);if(q)error?q.no(Error(error)):q.ok(result)},
    chat(channel,text,to,manner,recordedAt){
      const spoken=manner?.spoken===true
      if(spoken){
        recordedAt=manner.recordedAt
        const {ref,unsure}=manner
        manner={spoken:true,ref:Number.isSafeInteger(ref)?ref:undefined,unsure:unsure===true,manner:manner.manner,...(manner.group===true?{group:true}:{})}
      }
      const lastStop=channel==='Room'?Math.max(0,...Object.values(stops)):stops[channel]||0
      if(recordedAt!=null&&recordedAt<lastStop)throw Error('Stop cancelled an earlier recording.')
      const intent=spoken?manner.manner:manner
      if(intent!=null&&!['ask','order'].includes(intent))throw Error('Choose Ask or Order.')
      // On loss, retain the instruction for the next decision. Older unmarked
      // routes are safe for built-ins only on an initial manual boot.
      const offline=isolated&&!model.ready
      const manual=offline&&!model.link?.trying&&(model.manualOrders??model.generation===0)
      const note=host.chat(channel,text,to,model.ready||offline&&!manual,manual,manner)
      if(spoken&&note&&typeof note==='object')post('D',{host:{heard:note}})
      else if(note)post('H',{note})
      return spoken?!!note:!note?.startsWith('Message not sent.')
    },
    // From the audience bridge or from the host's queue.
    request(a){try{life.request(a)}catch{}},
    vote(a){life.vote(String(a.user),a.choice)},
    thanks(a){life.thank(String(a.user).slice(0,40),String(a.what||'').slice(0,60))},
    overheard(a){life.overhear(a.rows)},
    approve(id){life.approve(id)},drop(id){life.drop(id)},poll(){if(!s.poll)life.openPoll(60)},
    direct(n,kind,idea,extra){
      if(isolated&&!model.ready){post('H',{note:'Activity unavailable while offline. Use a built-in order or Stage.'});return false}
      if(!s.minds[n]||!catalog[kind])throw Error('Choose a resident and an activity.')
      const secret=!!extra?.secret
      if(secret&&(extra.with||catalog[kind].duo))throw Error('A private order cannot have a partner. Nothing was started.')
      life.resume(n);life.direct(n,goalFor(kind,String(idea||'').slice(0,160),{host:true,...(secret?{secret:true}:{}),...(extra?.with&&s.minds[extra.with]?{data:{with:extra.with}}:{})}))
    },
    stop(n){if(n!=='everyone'&&!s.minds[n])throw Error('That resident has left.');for(const k of n==='everyone'?crew():[n])if(s.minds[k])life.stop(k,30)},
    free(n){for(const k of n==='everyone'?crew():[n])if(s.minds[k])life.resume(k)},
    setting(k,v){
      const scope=k==='speed'?'world.sim':'world.settings',before=transactions&&JSON.stringify(s.settings[k])
      transactions?.reconcile(scope)
      host.set(k,v)
      transactions?.reconcile(scope,JSON.stringify(s.settings[k])!==before)
      if(k==='motion'||k==='eyes')life.clearEyes()
      if(k==='approve')stage.holdRequests()
    },
    resident(what,a,b){
      if(what==='add'){const made=host.add(a||{});post('H',{note:made.join(', ')+(made.length>1?' have':' has')+' moved in.'})}
      else if(what==='drop')host.drop(a)
      else if(what==='edit'){host.edit(a,b);if(b?.vision!==undefined)life.clearEyes(a)}
      else if(what==='rename')host.rename(a,b)
      else if(what==='teleport'){host.teleport(a,b);life.clearEyes(a)}
      else if(what==='give')host.give(a,b)
      // The host puts words in somebody's mouth, for a test or for the show.
      else if(what==='say'&&s.minds[a])life.tell(a,String(b||''))
    },
    task(n,what,id,value,extra){
      // The second studio can still be showing online controls during
      // close. Keep its addition on the list until the next manual connection.
      if(isolated&&!model.ready&&(what==='now'||what==='add'&&!quitting))
        {post('H',{note:'Planning is offline. Use a built-in order or Stage.'});return false}
      if(s.minds[n])life.task(n,what,id,value,extra)
    },
    book(...a){host.book(...a)},
    editor(cmd,editorClient){
      if((cmd?.editor||cmd?.request||cmd?.op==='draft')&&(!editorClient||typeof cmd.editor!=='string'||!cmd.editor))return
      if(cmd?.editor&&cmd.session!==engineId){
        if(editorClient&&cmd.request)post('D',{editorClient,host:{editorResult:{request:cmd.request,editor:cmd.editor,text:undoSession,ok:false}}})
        return
      }
      const r=placeCommand(s,'You',cmd,editorClient)
      if(cmd?.op==='closeDraft'||cmd?.op==='draft'&&r.ok)return
      if(cmd?.request||cmd?.op==='draft')post('D',{editorClient,host:{editorResult:{request:cmd.request,editor:cmd.editor,draft:r.draft,text:r.text,hint:r.hint,ok:r.ok}}})
      else {
        const sentence=r.hint?r.text+'. '+r.hint:r.text
        post('D',{editorClient,...(r.ok||r.text==='Nothing to undo'||r.text==='Nothing to redo'?{note:sentence}:{error:sentence})})
      }
    },
    closeEditorClient(client){closeDraft(s,'You',undefined,client)},
    async modelEdit(cmd,pc=deskPC(s,'You')){
      desktop.switchInput(pc,'egg')
      builds++
      try{
        const r=await withDesk(s,pc,()=>modelCommand(s,'You',cmd))
        post('H',{note:r.text})
      }finally{builds--;editVersion++;touch()}
    },
    blockKit(cmd,pc=deskPC(s,'You')){post('H',{note:withDesk(s,pc,()=>blockCommand(s,'You',cmd))})},
    block(...a){
      try{const r=host.block(...a);if(typeof r==='string')post('H',{note:r})}
      catch(e){
        if(!['undo','redo'].includes(a[0]))throw e
        const text=e.message
        if(text==='The building has changed since it was stamped.'){post('H',{note:a[0]==='undo'?undoChanged:redoChanged});return}
        const note=text.endsWith(undoSession)?undoSession:text.startsWith('The host locked the area ')?'This area is locked.':text.startsWith('There is already ')?'That cell is occupied.':text
        if(!blockHistoryNotice(note))throw e
        if(note!==text&&note!==undoSession)post('D',{note:text})
        post('H',{note})
      }
    },
    thing(...a){
      // The answers about console props go to the private Director window only.
      if(a[0]==='console choices')return post('D',{consoleInstallChoices:consoleInstallChoices(s)})
      if(a[0]==='install console')return post('H',{note:installPlacedConsole(s,a[1]).text})
      if(a[0]==='instrument choices'){
        const nonce=a[1]
        if(a.length===2&&typeof nonce==='string'&&nonce.length===36&&/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(nonce))
          post('D',{instrumentChoices:{nonce,choices:instrumentChoices(s)}})
        return false
      }
      if(a[0]==='meter-install'){
        const result=instrumentCommand(s,a[0],a[1])
        post('D',{note:result.text})
        return result.ok
      }
      const r=host.thing(...a)
      if(a[0]==='use'&&s.people.You.ride===a[1]&&s.things.find(t=>t.id===a[1])?.driveOff){keys.clear();pad=null}
      if(typeof r==='string')post('H',{note:r})
    },
    item(...a){host.item(...a)},
    stamp(name,at){host.stamp(name,at)},
    flag(at){host.flag(at)},
    walk(n,at,run){host.walk(n,at,run)},
    board(...a){host.board(...a)},
    album(...a){host.album(...a)},
    sky(a){
      transactions?.reconcile('world.sky')
      const hour=s.sky.hour
      host.sky(a)
      transactions?.reconcile('world.sky',hour!==s.sky.hour)
    },
    speaking(on){life.speaking(!!on)},
    peek(n){peek=n&&s.minds[n]?n:null;shown=null;if(paused)changed=true},
    lock(on,call){host.lock(on,call)},
    place(a){host.place(a)},
    form(...a){const r=host.form(...a);if(typeof r==='string')post('H',{note:r})},
    program(what,src,name,at,pc=deskPC(s,'You')){
      if(pcNames.includes(at)){pc=at;at=undefined}
      if((what!=='input'||src?.type!=='release')&&!(what==='app'&&isMusicPause(name,src)))desktop.switchInput(pc,'egg')
      const r=withDesk(s,pc,()=>host.program(what,src,name,at))
      if(r)post('H',{ran:{...r,pc}})
    },
    store(...a){host.store(...a)},
    inside(on,at){
      const p=s.people.You;halt(s,'You')
      for(const hand of ['right','left'])if(p[hand==='right'?'held':'heldLeft'])enqueue(s,'You',[{op:'drop',hand}])
      if(p.ride){const t=s.things.find(t=>t.id===p.ride);if(t)t[t.passenger==='You'?'passenger':'rider']=null;p.ride=null;delete p.pedals}
      if(on){if(at)host.teleport('You',at);else Object.assign(p,{x:0,y:0,z:5.6,yaw:0,pitch:-.18})}
      p.away=!on
    },
    face(yaw,pitch){const p=s.people.You;if(!p.away&&Number.isFinite(yaw)&&!p.ride){if(paused)changed=true;p.yaw=yaw;p.pitch=Math.max(-1.4,Math.min(1.4,Number(pitch)||0))}},
    scenery(on){s.scenery=!!on;scene?.setScenery(s.scenery)},
    pause(on){pause(on);transactions?.reconcile('world.sim')},
    reset:wipe,
    async save(saveId){
      if(conflict)throw Error('A newer snapshot exists.')
      dirty=true
      // World ticks also set dirty. Only repeat for a completed edit
      // that missed the snapshot, or a running world could never confirm.
      let version
      do{
        version=editVersion
        if(!await save())return
      }while(version!==editVersion)
      post('D',{note:'Saved.',saveId})
    },
    garage(o){const r=vehicleTool(s,'You',o);post('H',{note:r.text})},
    road(o){const r=roadTool(s,'You',o);post('H',{note:r.text})},
    car(c){const t=s.things.find(t=>t.vehicle&&t.rider==='You');if(t)post('H',{note:controls(s,t,c)||'Stop first.'})},
    keys(list,axes){
      const now=performance.now(),p=s.people.You,ride=!p.away&&p.ride&&s.things.find(t=>t.id===p.ride)
      if(now>heldUntil){driveKeys.clear();drivePad=false}
      pad=Array.isArray(axes)&&axes.length===2&&axes.every(v=>Number.isFinite(v)&&Math.abs(v)<=1)?axes:null;keys=new Set(list)
      const nextKeys=new Set(driveCodes.filter(code=>keys.has(code))),nextPad=!!pad?.some(v=>Math.abs(v)>.1)
      if(ride?.driveOff&&(nextPad&&!drivePad||[...nextKeys].some(code=>!driveKeys.has(code))))post('H',{note:msg('This ride is off.').english})
      driveKeys=nextKeys;drivePad=nextPad;heldUntil=now+440
    },
    jump(){const p=s.people.You;if(!paused&&!p.away&&!p.seated&&!p.sitProgress)enqueue(s,'You',[{op:'jump'}])},
    body(op,a,b){
      const p=s.people.You;if(p.away)throw Error('Step inside first.')
      keys.clear();halt(s,'You')
      if(op==='stop')return
      const big=s.things.find(t=>t.id===a)
      const list={ride:[{op:'ride',id:a}],off:[{op:'off'}],fire:[{op:'fire',id:a||p.held,to:b||''}],greet:[{op:'greet',to:a,kind:b||'handshake',seconds:12}],kick:[{op:'kick',to:a||'red goal',power:55,lift:6}],point:[{op:'point',to:a,seconds:3}],
        take:[...(big||a&&Math.hypot(s.items[a]?.x||0,s.items[a]?.z||0)>7?[{op:'go',to:a,near:.7}]:[{op:'approach',target:a}]),{op:'take',target:a,hand:b||'right'}]}[op]
      enqueue(s,'You',list||[{op,target:op==='sit'?'bench':op==='wipe'?'board':a,...(op==='drop'?{hand:b}:{})}])
    },
    async quit(){
      life.pause()
      wasPaused=paused;quitting=true;paused=true;dirty=true
      // Another window can still Stop, or a build can finish during the write.
      let saved=await save()
      if(saved)await recorder.close()
      let accepted=false
      try{
        if(saved)accepted=(await api('quit',{prepare:true})).ok===true
        // Stop and pause still win while the acknowledgement is in flight.
        while(accepted&&saved&&dirty)saved=await save()
        if(accepted&&saved)socket.send('A{"closed":true}')
      }catch{accepted=false}
      if(!saved||!accepted){
        if(recorder.closed)recorder=createRecorder(api,()=>s)
        lastTick=performance.now();quitting=false;paused=conflict||wasPaused||s.paused
        throw Error(saved?msg('Not connected right now.').english:closeFailure)
      }
      clearInterval(loop);closeEyes();desktop.close()
    }
  }
  const invalidAddresses=new Set()
  const silent=new Set(['chatLive','keys','peek','face','thought','sentence','detach','releaseControls','attach','studio','closeEditorClient','streamCamera'])
  async function input([kind,...rest]){
    if(kind==='chatHistory'){
      const [ticket]=rest
      if(typeof ticket==='string'&&/^[\w-]{24}$/.test(ticket))post('R',{ticket,session:s.session,rows:s.chat})
      return
    }
    if(!Object.hasOwn(doors,kind))return
    if(kind==='settings.apply'||kind==='settings.read')return doors[kind](...rest)
    if(quitting){
      if(kind==='pause'&&rest[0])wasPaused=s.paused=dirty=true
      if(!['stop','model','chat','task'].includes(kind)&&!(kind==='deliver'&&['chat','task','stop'].includes(rest[2]?.[0])))return
      touch()
    }
    // After a failed legacy send, a name alone cannot identify the intended person.
    if(kind==='chat'){
      const target=rest[0]==='Room'?rest[2]:rest[0]
      if(target&&!['everyone','anyone'].includes(target)&&(!s.minds[target]||invalidAddresses.has(target))){
        invalidAddresses.add(target)
        return post('H',{error:'Message not sent. Check the text and recipient.'})
      }
    }
    if(kind==='thing'&&['instrument choices','meter-install'].includes(rest[0])){
      if(doors.thing(...rest)){
        recorder.host(kind)
        editVersion++
        touch()
      }
      return
    }
    await doors[kind](...rest)
    if(!silent.has(kind))recorder.host(kind,kind==='setting'?rest[0]:undefined)
    if(!silent.has(kind)&&!['save','quit','modelEdit'].includes(kind))touch()
  }
  socket.onopen=()=>socket.send(key)
  socket.onmessage=event=>{
    const command=JSON.parse(event.data)
    return input(command).catch(e=>{
      if(command?.[0]!=='settings.apply'&&command?.[0]!=='settings.read')post('H',{error:e.message})
    })
  }
  socket.onclose=()=>{clearInterval(loop);recorder.close().catch(()=>{});closeEyes();desktop.close();doors.releaseControls();for(const q of [...asked.values()])q.no(Error('Not connected'));physics?.dispose()}
  // The server waits for the next number. A slow step is not a broken engine, a lost line is.
  let steps=1
  window.beat=old=>socket.readyState>1||socket.readyState===0&&performance.now()-connectedAt>8000?'lost':quitting?'closing':steps!==old&&steps
  let publish=0,wasHidden=!!document.hidden
  const visibility=()=>{wasHidden=!!document.hidden;lastTick=performance.now()}
  document.addEventListener?.('visibilitychange',visibility)
  socket.addEventListener?.('close',()=>document.removeEventListener?.('visibilitychange',visibility))
  const loop=setInterval(()=>{
    if(quitting||socket.readyState!==1)return
    transactions?.boundary()
    const began=performance.now(),now=began,elapsed=Math.max(0,(now-lastTick)/1000),dt=Math.min(.25,elapsed)
    if(elapsed>1)console.warn('The engine paused for '+elapsed.toFixed(1)+' s')
    if(!conflict&&!paused){
      walk(dt,now)
      stepWorldPace(s,Math.min(elapsed,.25));speech.step(elapsed,dt);express(s,elapsed);follow(s,elapsed)
      // Faster time runs more engine steps. The residents think as fast as the model allows.
      const before=s.time
      stage.advance(dt)
      refreshPrinterWindows(s)
      const workSeconds=!document.hidden&&!wasHidden&&elapsed<=1&&s.time>before?dt:0
      life.step(elapsed,workSeconds);host.step()
    }
    if(transactions){
      const {rate,sync,weather,until,lights}=s.sky
      if(rate!==skyRate||sync!==skySync||weather!==skyWeather||until!==skyUntil||lights!==skyLights)
        transactions.reconcile('world.sky')
    }
    stage.poll(now)
    wasHidden=!!document.hidden;lastTick=now;steps++
    if(!paused)dirty=true
    if(dirty&&now-savedAt>15000)save()
    // Keep feeding the viewer watchdog while idle. Edits and new viewers
    // need a fresh packet even when the simulation clock hasn't moved.
    if(watch&&(now>=publish||paused&&(full||changed))){
      broadcast(now)
      publish=now+(paused?1500:crew().length>12?45:30)
    }
    recorder.tick(elapsed,performance.now()-began,performance.now())
  },15)
  Object.assign(window,{egg:{s,life,host}})
}
