import {recordHearing,rememberPerception} from './mind-details.js'
import {contactFacts,contactHint,setContactOrderCheck,liveContactAsk,answerContact,stillForContact} from './resident-contact.js'
import {programInfo} from './deskprogram.js'
import {planCells} from './site-turn.js'
import {createDeepThoughts,sentence as thoughtSentence} from './deepthink.js'
import {deepSettings,spend,refund,restoreFocus,powerFacts,refusal} from './powers.js'
import {byHost,dropArms,heldHand,keptOrder} from './heldarms.js'
import {createQuick} from './quickturn.js'
import {meetViewer,viewerFacts,viewerBrief,chatNews} from './viewers.js'
// Free time. Asks each resident what they want to do, and then asks again for every
// stroke, block, phrase, throw and word. The answers become small steps for the
// engine. The scripted demo with its built-in library runs only when the host picks
// it or when there is no model on this PC, and it is labelled.
import {enqueue,halt,setWalkHold,say as post} from './engine.js'
import {createHostFiles,isHostStep,narrow} from './hostfiles.js'
import {catalog,boardFor,possible,begin,finishDoing,next,pauseProgress,freeWork,peerOf,others,open,targetsByActivity,chipsOf,typedSoFar,noteSteps,drawSurfaceText,sleeping,drawingIntent,drawingStatus,drawingStands} from './agenda.js'
import {freeDrawingRoom,fitDrawingOps,drawingBase,freshSheet} from './board.js'
import {advanceWorkSession,sessionLimit,renewWorkSession} from './work-session.js'
import {settle as settleJob,compile,scene,hostNamed,surroundings,doingText,siteView,shapesText,siteKinds,powerText,playText,playJob,pantryText,whereText,label as itemName,candidates} from './agent.js'
import {attention,applyAttention,interrupts} from './attention.js'
import {createEvents} from './thoughtEvents.js'
import {roomFor,joinTalk,passFloor,receive,address,talkContext,reminders,present,heardName} from './conversation.js'
import {createEyeMemory,createPrivateEyeMemory,motionSettings} from './eye-memory.js'
import {phoneContext} from './phone.js'
import {connected,callLine} from './messages.js'
import {eyesOpen,eyesUnavailable} from './senses.js'
import {stepFocus,eyeRequest,legend,planLook,restEyes} from './focus.js'
import {eyeText} from './eyeframe.js'
import {takePhoto} from './deskedit.js'
import {workContext} from './workbench.js'
import {deskPC,deskScreens,withDesk} from './deskstations.js'
import {openApp} from './deskapps.js'
import {deskDecisions} from './deskdecision.js'
import {member} from './cast.js'
import {crowd,crowdLine,cheerLimit,describeCrowd} from './arena.js'
import {pruneDrawingOrders} from './recovery.js'
import {drawings,builds,find,beyond,line,chatter,page,seedsFor} from './library.js'
import {strokes} from './drawing.js'
import {expand} from './build.js'
import {compose,styleNames} from './music.js'
import {limits,strokeOps,strokeText,drawTurn,seeDrawing,place,views} from './own.js'
import {musicContext,musicTurn,stepBand,leaveBand} from './band.js'
import {workStream} from './workStream.js'
import {checkMarks,leftOut} from './checkMarks.js'
import {computerReceipt,modelSeparation,printStatus,refused,unmade} from './workFeedback.js'
import {moods,weathers,seeds,dances,emotes,hoop} from './places.js'
import {isNight,wins,record} from './activities.js'
import {live,budget,size,oldPages,turnPage,selfFacts,discreet,recallNotes,bodyRecord} from './mind.js'
import {checkpoint as taskCheckpoint,close as taskClose,skill as taskSkill,trackReuse,forgetReuse,failedReuse,cooked,potBack,dishMade,recipeChosen,recipeLine,assembled,sheetChosen,sheetLine,bedChosen,bedLine,gardened,gardenMade,drawn,undrawn,drawingLine,machineOf,mindBatch,mindAck,queueMind,recallView,orderWords} from './taskcontext.js'
import {printerStatus} from './printer.js'
import {observe,adviceFor,noteLoad,mayReflect,privateRow} from './observer.js'
import {upgradeMind,archiveBatch,archiveAck,queueArchive,reviewDue,finishReview,failReview,forgetMemory,rowText} from './keep.js'
import {pace} from './stagebeat.js'
import {deeds,track,spoke,inARow,closeBy,openAsks} from './deeds.js'
import {freshFacts} from './freshfacts.js'
import {moveTurn} from './moves.js'
import {muscleInfo} from './muscles.js'
import {runProgram} from './chips.js'
import {startPrint} from './store.js'
import {skyText,skyTargets,clockStamp,dateText} from './clock.js'
import {createTogether,scheduleStep} from './together.js'
import {compass} from './sky.js'
import {start as begin_,stopExpression,expressionState,expressionResult,expressionChoices} from './express.js'
import {resolve} from './cues.js'
import {zone} from './nav.js'
import {PATIENCE,SOON,REPEAT,lineSeconds,hears,breakPoint,heardUntil} from './talkpace.js'
import {B} from './grid.js'
import {siteKit,prepareTurn,finishTurn} from './blockcommands.js'
import {blockForms} from './blockcatalog.js'
import {createPlaces,placesOf} from './turnplaces.js'
import {planRetries,retryKind,waitingWords,orderParts,witness,judge,patience,hostStop,sleepIntent,deliveredOrder,asksWords,orderNeedsWords,missingOrderThing,conflictFact,otherOrderWord,remainingTrip,countedOrder,limitLaps,interruptedLaps,handOver,notHanded,replacesOrder,contradictsOrder,releases} from './orderbook.js'
import {msg} from './lang.js'
import {OPEN,openProject,closeProject,describe,projectRow,projectLine,projectOptions,mayOpen,measure,forgetProjects} from './projects.js'

const pick=(list,r=Math.random)=>list[Math.floor(r()*list.length)]
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
const has=(text,list)=>list.find(k=>text.toLowerCase().includes(k))
// The one that is named first, when somebody mentions several.
const first=(text,list)=>{const t=text.toLowerCase();return list.filter(k=>t.includes(k)).sort((a,b)=>t.indexOf(a)-t.indexOf(b))[0]}
const words=[
  ['build',/\b(?:build|construct|make (?:me |us )?an? (?:house|castle|tower|bridge|city|temple|tree ?house|statue|lighthouse|spaceship)|lay (?:some )?blocks?)\b/i],
  ['draw',/\b(?:draw|sketch|doodle|paint(?! can)|illustrate)\b/i],
  ['music',/\b(?:play (?:me |us )?(?:a |some |the )?(?:song|tune|music|piano|melody|something)|piano|compose)\b/i],
  ['dance',/\bdanc(?:e|ing)\b/i],
  ['hoops',/\b(?:hoops?|basketball|shoot (?:some )?(?:hoops|baskets?|the ball)|score a basket)\b/i],
  ['game',/\b(?:tic[- ]?tac[- ]?toe|noughts and crosses|play (?:a |the )?(?:board )?game)\b/i],
  ['garden',/\b(?:garden|plant (?!pot)|water the|harvest)\b/i],
  ['stargaze',/\b(?:telescope|stargaz\w*|look at the (?:stars|sky))\b/i],
  ['weather',/\bmake it (?:rain|snow)|\b(?:aurora|fireflies)\b/i],
  ['lights',/\b(?:change|set|turn) (?:the )?(?:lights?|lamp|mood)\b|\bparty (?:lights|mode)\b/i],
  ['highfive',/\bhigh[- ]?five\b/i],
  ['nap',/\b(?:(?:go|get|off) to (?:sleep|bed)|(?:take|have) (?:a |your )?(?:\w+ )?nap|lie down (?:and|to) (?:sleep|nap)|fall asleep|get some sleep|sleep (?:now|for (?:a|an|one|\d+)))\b|^\s*(?:(?:please|leo|nia)[, ]+)*sleep(?:[, ]+(?:please|leo|nia))*[.! ]*$/i],
  ['snack',/\b(?:eat (?:the |an? )?(?:apple|orange|snack|fruit)|have a snack)\b/i],
  ['write',/\b(?:write (?:a |in your )?(?:note|diary|journal|poem|story))\b/i]
]
// Plain activity requests in the host's chat. Everything else keeps the
// measured, eye-based path in controller.js.
export function activityRequest(text){
  if(/\b(?:don't|do not|stop|never|without)\b/i.test(text)||/^\s*(?:what|who|where|why|when|did|do you|are you|have you|how)\b/i.test(text))return null
  if(/\b(?:left|right) (?:hand|arm)\b|\bline from\b|\berase\b|\bwipe\b/i.test(text))return null
  const hit=words.find(([,r])=>r.test(text))
  if(!hit)return null
  const idea=text.replace(/^(?:\s*(?:hey|hi|ok|okay|please|leo|nia|both|can you|could you|would you|let's|lets|and)\b[\s,:!]*)+/i,'')
    .replace(/^(?:please\s+)?(?:build|construct|draw|sketch|doodle|paint|illustrate|compose|play|make|plant|write)\s+(?:me\s+|us\s+)?/i,'').replace(/\s+/g,' ').replace(/[.!?]+$/,'').trim().slice(0,120)
  return {kind:hit[0],idea}
}
// Direct host selections and residents' choices use only explicit fields. The
// demo may use its library to fill in details when nobody is thinking.
// Where the picture of this finished drawing is kept. An older picture with the same title is
// another picture, and “Leo” did not draw what “Leonie” drew.
export function keptPicture(s,n,a){
  const id=s.drawingOrders?.[a.sharedOrder]?.piece||a.picture
  const find=list=>id&&list?.find(g=>g.id===id&&String(g.by??'').split(' & ').includes(n))
  return {album:!!find(s.album),gallery:!!find(s.gallery)}
}
export function goalFor(kind,idea='',extra={}){
  return {kind,idea:String(idea),...extra,data:{...extra.data}}
}
const weatherFor=text=>has(text,weathers)||(/firefl/i.test(text)?'fireflies':/sun|stop/i.test(text)?'clear':/north|green sky/i.test(text)?'aurora':pick(weathers.slice(1)))
function demoGoal(kind,idea='',extra={}){
  const text=String(idea),data={}
  if(kind==='dance'){const k=has(text,dances);if(k)data.style=k;else data.styles=[pick(dances),pick(dances)]}
  if(kind==='lights'||kind==='weather')data.open=true
  if(kind==='lights')data.pick=has(text,moods)||(/night|sleep|warm|calm/i.test(text)?'cozy':/disco|dance|club/i.test(text)?'party':pick(moods))
  if(kind==='weather')data.pick=weatherFor(text)
  if(kind==='garden'){const k=seedsFor(text);if(k)data.seed=k;else data.pick=pick(seeds)}
  if(kind==='emote')data.pick=has(text,emotes)||pick(emotes)
  if((kind==='lights'||kind==='weather')&&(has(text,[...moods,...weathers])||/night|sleep|warm|calm|disco|club|firefl|sun|stop|north|green sky/i.test(text)))data.open=false
  if(kind==='gallery')data.piece=text||Math.floor(Math.random()*12)
  if(kind==='talk'){data.max=4;data.pause=1.2;if(/sit|bench/i.test(text))data.sit=true}
  if(kind==='rest'&&/sit|bench/i.test(text))data.sit=true
  if(kind==='outside'&&text)data.pick=text
  if(['snack','wander'].includes(kind)&&text)data.pick=first(text,['apple','orange','garden','telescope','stage','gallery','piano','lamp'])||undefined
  return {kind,idea:text,...extra,data:{...data,...extra.data}}
}

// Words that give an activity away. A line about something else is not spoken.
const about={draw:/\b(?:draw\w*|sketch\w*|paint\w*|doodl\w*)\b/i,build:/\b(?:buil[dt]\w*|blocks?|bricks?|stack\w*)\b/i,music:/\b(?:piano|songs?|tunes?|melod\w+|music|compos\w+|play\w* something)\b/i,
  dance:/\b(?:danc\w+|moves?)\b/i,hoops:/\b(?:hoops?|baskets?|basketball|shots?)\b/i,game:/\b(?:tic\W?tac\W?toe|game|match|three in a row)\b/i,garden:/\b(?:garden\w*|plant\w*|harvest\w*|water\w*|seeds?)\b/i,
  nap:/\b(?:nap|sleep|rest)\b/i,snack:/\b(?:snack|eat|apple|orange|fruit|hungry)\b/i,lights:/\b(?:lights?|lamps?|glow\w*)\b/i,weather:/\b(?:weather|sky|rain\w*|snow\w*|firefl\w+|aurora|clear)\b/i,
  stargaze:/\b(?:telescope|stars?|sky)\b/i,gallery:/\b(?:gallery|drawings?|wall|pictures?)\b/i,highfive:/\b(?:high five|up top|hand)\b/i,stretch:/\bstretch\w*\b/i,wander:/\b(?:look\w*|walk\w*|wander\w*|around)\b/i}
// A line about some other activity is not spoken, so words and deeds stay together.
export function honest(plan,text,idea=''){
  if(!text)return false
  if(['talk','write','rest','watch','task','site','invent','football','outside','resume'].includes(plan.kind))return true
  const low=text.toLowerCase()
  if(about[plan.kind]?.test(low)||beyond(null,idea).some(w=>low.includes(w.replace(/s$/,''))))return true
  return !['draw','build','music','dance','hoops','garden','nap'].some(k=>k!==plan.kind&&about[k].test(low))
}

// What just happened, in plain facts. The resident finds the words, or stays quiet.
const moments={
  request:d=>d.ask+' requested '+d.idea+'.',
  thanks:d=>d.ask+' supported the stream'+(d.what?' ('+d.what+')':'')+'.',
  built:d=>'The building “'+d.title+'” is finished. It now stands outside in the valley.',
  scored:()=>'Your last throw went through the hoop.',
  won:d=>'You just won a round of tic-tac-toe against '+d.peer+'.',lost:d=>'You just lost a round of tic-tac-toe against '+d.peer+'.',
  gaveUp:d=>'The attempt did not work'+(d.why?' because '+d.why:'')+'.',
  did:d=>'The work ended. '+d.what,
  nextTurn:d=>d.peer+' is using the station.',
  nextBuild:()=>'There is already a building on the rug.',
  paused:()=>'Your host stopped the activity.',okay:d=>'Request received: '+d.idea
}

// The names of activities as a mind reads them.
// Match the foreground document chosen by desktop.js, including older saves.
export function activeApp(s){
  const d=s.desk,q=s.screen
  if(d&&(!q||d.screen===q.id||d.at>=q.at))return d.app
  if(!q||q.off)return 'sky'
  return q.work||s.work?.screen?'workshop':'code'
}

export const named={
  draw:'drawing or painting',build:'small model with blocks',site:'outside build (houses, custom blocks and printer)',
  computer:'computer (programs, games and machine workshop)',invent:'invent a gadget',music:'music',
  dance:'dance or practise body movements',hoops:'basketball',game:'tic-tac-toe',football:'football',
  garden:'tend the garden',cook:'cook',stargaze:'telescope',talk:'talk',watch:'watch somebody',
  gallery:'visit the gallery',write:'write in the notebook',snack:'eat fruit',nap:'sleep',
  highfive:'offer a high five',stretch:'stretch',emote:'gesture',wander:'look around',
  lights:'change the lights',outside:'walk outside',task:'own steps',rest:'nothing'
}
// Somebody says of itself that it goes to sleep now. Judged sentence by sentence.
const claims=[
  /\b(?:I['’]m|I am|I['’]ll|I will|let me|gonna)\b[^.;:]{0,30}?\b(?:(?:go|going|off|head|heading|drift|drifting) (?:straight |right |back )?to (?:sleep|bed)|(?:about|ready|going|gonna) (?:to )?(?:sleep|nap|doze)|(?:take|taking|have|having|for) (?:a |my )?(?:\w+ )?nap|(?:get|getting|catch) some sleep|fall(?:ing)? asleep|doz(?:e|ing) off|l(?:ie|ying) down (?:and|to) (?:sleep|nap))\b/i,
  /\b(?:I['’]m|I am) asleep\b/i,/\b(?:I['’]ll|I will|let me) (?:just |now )?(?:sleep|nap|doze)\b/i,/\bgonna (?:sleep|nap|doze)\b/i,
  /\btime (?:for (?:a |my )?(?:\w+ )?(?:nap|sleep|bed)|to (?:go to )?(?:sleep|bed))\b/i
]
// Each clause is judged by itself, so “thank you” beside it changes nothing.
export function sleepWords(text){
  return String(text||'').replace(/’/g,"'").split(/(?<=[.!?…])\s+|\n+/).some(sentence=>{
    const clauses=sentence.split(/[,;:–—]|\s-\s/).map(c=>c.trim()).filter(Boolean)
    return clauses.some((c,i)=>{
      if(/\?$|n't\b|\b(?:not|never|tomorrow|later|soon|before|after|when|if|once)\b|\bsleep on (?:it|this|that|(?:the|that|this|your) (?:idea|question|thought))\b/i.test(c))return false
      const before=clauses.slice(0,i)
      if(before.some(q=>/^(?:when|if|once|after|before|unless|while|first|tomorrow|later)\b/i.test(q))||/\b(?:says?|sings?|story|song|whispers?)\b/i.test([...before,c].join(' ')))return false
      if(/^(?:just |now )?(?:going|heading|off) (?:straight |right |back )?to (?:sleep|bed)(?: now| then| right now)?[.!…]*$/i.test(c)||/\b(?:I'm|I am) sleeping(?: now| already)?[.!…]*$/i.test(c))return true
      // Nobody else may stand between “I'm” and the sleep: “I'm watching Leo go to sleep”.
      return claims.some(r=>{const hit=r.exec(c)?.[0];return hit&&!/\b(?:you|he|she|they|him|her|them|let (?!me))\b/i.test(hit)&&!/ (?!I\b)[A-Z]/.test(hit)})
    })
  })
}
// The host's words tell this resident to sleep. In doubt no: it only decides who hears that it is still awake.
export function sleepAsked(text,n,names=[]){
  const words=String(text||'').replace(/’/g,"'"),any=l=>l.map(k=>k.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|')
  if(/n't\b|\b(?:not|never|pretend|wait|when|once|after|before|if|unless|later|tomorrow|rest|awake|relax|break)\b/i.test(words))return false
  const lead=new RegExp("^(?:(?:hey|hi|ok|okay|please|now|just|both of you|all of you|everybody|everyone|you two|(?:can|could|will|would) you|you (?:must|should|have to|need to)|i want you to|i'd like you to|"+any([n,...names])+")\\b[,\\s]*)+",'i')
  const called=k=>new RegExp('\\b'+any([k])+'\\b','i')
  return words.split(/(?<=[.!?])\s+|\n+/).some(sentence=>(called(n).test(sentence)||!names.some(k=>k!==n&&called(k).test(sentence)))
    &&sentence.split(/[,;.!?]|\b(?:and|then)\b/i).some(c=>/^(?:(?:go|get) (?:straight |right |back )?to (?:sleep|bed)|go sleep|get some sleep|fall asleep|lie down (?:to|for) (?:a )?(?:sleep|nap)|(?:take|have) (?:a |your )?(?:\w+ )?nap|nap|sleep(?! (?:is|was|on it)))\b/i.test(c.trim().replace(lead,''))))
}
// Questions that need the whole scene. The others are about the work in the hands.
const wide=new Set(['choose','look','remark','line','reply','answer','note','step','hear','act','asked','code','cook','sky','togetherReply'])
const roomView=new Set(['choose','look','hear','act','site'])
const privateRoomView=new Set([...roomView,'line','reply','answer','asked','remark'])
// This hint only budgets extra captures. It never decides or carries out an order.
const asksForView=text=>/\b(?:(?:what|can|could|do) you see|what (?:are you|you are) looking at|look around|describe (?:the (?:scene|view|room)|your surroundings)|what(?:'s| is) in front of you)\b/i.test(text)

export function createLife(s,{brain,cancelBrain,stopped,waitForSlot,ready,model=()=>null,demo=()=>!model()?.ready&&!ready(),picture,eyes,sampleEyes,momentEyes,phonePicture,modelImage,engaged,speak,voiceStatus=()=>{},changed,desktop,hostApi,archive,mind,hostHeard,released=()=>{},random=Math.random,playCues=begin_,monotonic=()=>performance.now()/1000,archiveNow=()=>Date.now()}){
  const thinking={},hold={},rest={},epoch={},waiting={},heard={},saidSleep={},toldSleep={}
  const quick=createQuick(s,{now:monotonic})
  const places=createPlaces({size:()=>placesOf(model()),now:monotonic,spare:quick.spare})
  const linuxDone=new WeakMap(),pcs=deskDecisions(),atDesk=(n,fn)=>desktop?withDesk(s,deskPC(s,n),fn):fn()
  const screens=desktop&&deskScreens(s,desktop,{
    changed,
    openApp:(n,pc,app)=>withDesk(s,pc,()=>openApp(s,n,app)),
    meter:(n,op)=>refusal(spend(s,n,op))
  })
  const hostFiles=hostApi&&createHostFiles({now:monotonic,api:hostApi})
  // Only work that the host himself ordered may open his files. Free time, viewers and the other resident may not.
  const mayRead=(n,a)=>{
    if(!hostFiles||!a)return false
    const top=root(a),row=s.minds[n].tasks.find(q=>q.id===top.row)
    return !!row&&ownerRow(row)&&!a.with
  }
  // From its first file step an order is private for good, with everything that is still to come.
  function sealFiles(n,a){
    const top=root(a),row=s.minds[n].tasks.find(q=>q.id===top.row)
    for(let q=a;q;q=q.under)q.secret=true
    top.filed=true
    if(row)row.secret=true
  }
  // Scene observations stay local. A saved walk keeps only its starting pose.
  const events=createEvents(s)
  const memory=sampleEyes?createPrivateEyeMemory(s,sampleEyes,{now:()=>monotonic()*1000}):createEyeMemory(s,eyes)
  const previous=new Map(),guards=new WeakMap(),heardDuringWork=new WeakSet()
  const together=createTogether(s,{
    ask:(n,invitation,answer,valid)=>offer(n,'togetherReply',{invitation},null,{source:'peer',channel:n,answer,valid}),
    report:(n,text)=>{live(s,n,text);changed()},
    available:n=>!demo()&&!engaged?.(n)&&!root(s.minds[n]?.doing)?.must&&!s.minds[n]?.tasks?.some(r=>r.must&&!r.manual&&ripe(r)),
    prepare:prepareMoment,capture:momentEyes,now:monotonic,publish:queueReview,
    perform:(n,row,start,channel,id)=>{
      const a=timedWork(n,id)
      if(a)return timedNow(n,a,row,start,channel,id)
      const prepared=prepareMoment(n,row,channel);return prepared.error||prepared.run(start)
    },
    failed:(n,id,why)=>{const q=timedWork(n,id)?.timed.find(q=>q.id===id);if(q)q.why=why},
    say:(n,words)=>momentLine(n,words,{})
  })
  let wasDemo=demo()
  const crew=()=>Object.keys(s.minds)
  s.requests??=[];s.credits??={};s.settings={auto:true,poll:0,approve:false,chatty:1,manner:'order',wishes:'free',...s.settings}
  const roomy=()=>(model()?.room||0)>=13000
  // A resident who moves in, or who is back after a restart.
  function welcome(n){
    const m=upgradeMind(s.minds[n]);m.residentId??=crypto.randomUUID();s.cast[n]??=member(n);epoch[n]??=0
    for(const k of ['tasks','book','asks','recent','pending'])m[k]??=[]
    m.orders??=[]
    m.longThoughts??=[];m.longThoughtSeq??=0
    m.focus??=null;m.working??=['','','','']
    // The body queue and its result counter are saved together. Agenda.next
    // needs sent to settle the outstanding job instead of dispatching it again.
    for(let a=m.doing;a;a=a.under)delete a.pending
    if(m.stoppedUntil>s.time)rest[n]=hold[n]=m.stoppedUntil
  }
  // A host hearing lives in the save from receipt until a decision consumes it.
  // Only the transient dispatch owns callbacks, scene observations and pictures.
  const hostOrder=q=>q?.kind==='hear'&&q.must&&q.source==='host'&&!streamRow(q)&&!!q.data?.text
  const ownerSource={sourceKind:'owner',sourceName:'You'}
  const streamSource=user=>({sourceKind:'stream',sourceName:user||'Viewer'})
  const residentSource=name=>({sourceKind:'resident',sourceName:name})
  const streamRow=q=>q?.sourceKind==='stream'||!!q?.viewer
  const ownerRow=q=>q?.sourceKind==='owner'&&!!q.must&&!streamRow(q)
  // The next decision can use an early failure preserved across an interruption.
  const runnable=q=>q.status==='active'||ripe(q)&&!q.manual&&(!q.block||q.block.tries<3)
  const residentControls=q=>q?.sourceKind==='resident'||streamRow(q)&&q.choice&&!q.must
  function ownerOutstanding(n,except){
    const m=s.minds[n]
    return m.orders.some(ownerRow)||m.pending.some(hostOrder)||
      m.tasks.some(q=>q.id!==except&&ownerRow(q)&&runnable(q))||
      (ownerPair(m)&&(!except||m.pair.goal.data.row&&m.pair.goal.data.row!==except))||behindMovement(n,-Infinity)
  }
  setContactOrderCheck(s,ownerOutstanding)
  const ownerPair=m=>m.pair?.goal.data.must&&
    (m.pair.goal.sourceKind==='owner'||!m.pair.goal.sourceKind&&(ownerRow(m.tasks.find(q=>q.id===m.pair.goal.data.row))||root(m.doing)?.sourceKind==='owner'))
  const orderSource=({sourceKind='unknown',sourceName=null})=>({sourceKind,sourceName})
  const hearingFrom=item=>({...orderSource(item),sharedOrder:item.sharedOrder,from:item.sourceKind==='stream'?'Viewer '+item.sourceName:item.sourceName})
  function restoreSource(row,fallback){
    if(['owner','stream','resident','ai','unknown'].includes(row.sourceKind)){
      row.sourceName??=null
      return
    }
    Object.assign(row,fallback)
  }
  const noPlan='Pending an executable plan',planDelay=15
  function restoreOrders(n){
    const m=s.minds[n],seen=new Set(),legacy=[]
    const orders=new Map(m.orders.map(item=>[item.id,item]))
    for(const item of orders.values()){
      item.given??=item.seq
      restoreSource(item,item.viewer?streamSource(item.viewer):item.must?ownerSource:orderSource({}))
    }
    s.orderSeq=Math.max(s.orderSeq||0,m.movementGiven||0)
    m.pending=m.pending.filter(q=>{
      const item=orders.get(q.item)
      if(streamRow(item)||streamRow(q)||q.source==='viewer'){
        Object.assign(q,streamSource(item?.sourceName||q.sourceName||q.viewer),{source:'viewer'})
      }
      if(!hostOrder(q))return true
      // A follow-up has the age of the original order, including after a
      // panel renewal. Only genuinely old records need a reconstructed age.
      if(item?.given!=null)q.given=item.given
      if(q.unsent){
        if(q.id!=null&&seen.has(q.id))return false
        seen.add(q.id)
        legacy.push(q)
      }
      q.id??=++s.serial
      if(Number.isSafeInteger(q.id))s.serial=Math.max(s.serial,q.id)
      if(q.given!=null)s.serial=Math.max(s.serial,q.given)
      q.due??=s.time
      return true
    })
    for(const q of legacy)delete q.unsent
    m.tasks=m.tasks.filter(row=>{
      const viewerLabel=typeof row.from==='string'&&row.from.startsWith('Viewer ')&&row.from.slice(7)
      const resident=Object.hasOwn(s.minds,row.from)
      if(!row.must&&!row.from&&!row.viewer&&(!row.sourceKind||row.sourceKind==='unknown'&&!row.sourceName))Object.assign(row,residentSource(n))
      restoreSource(row,row.viewer?streamSource(row.viewer):viewerLabel&&!resident?streamSource(viewerLabel):
        row.must&&row.from==='You'?ownerSource:!row.must&&resident&&!viewerLabel?residentSource(row.from):orderSource({sourceName:row.from}))
      if(row.sourceKind==='stream'){
        row.from='Viewer '+(row.sourceName||'Viewer')
        if(!row.must)row.choice=true
      }
      if(!row.must||row.sourceKind!=='owner')return true
      // Old saves lacked a retry marker. Leave deliberate pauses and work
      // with a saved plan alone. A null deadline means no automatic retry.
      if(row.status==='paused'&&row.manual&&row.result===noPlan&&!row.voluntary&&!row.state&&!row.plan&&!row.goal){
        if(row.planRetryAt===undefined&&row.text&&!hostStop(n,row.instruction||row.text))row.planRetryAt=s.time+planDelay
        return true
      }
      // Release wrote failed hearings as manual rows. Only an expired
      // picture warrants another attempt without a click. Earlier test
      // fixtures also used undated manual rows and explicit expiry flags.
      const retry=row.expired||row.given==null&&row.manual&&!row.voluntary&&!row.state&&
        (row.at==null||row.result==='No decision: Eye picture expired before inference.')
      delete row.expired
      if(!retry)return true
      if(row.status!=='paused'){
        delete row.manual
        if(row.result?.includes('picture expired'))delete row.result
        return true
      }
      const text=row.instruction||row.text,channel=row.secret?n:'Room'
      const match=legacy.findIndex(q=>q.channel===channel&&q.data.text===text)
      if(match>=0)legacy.splice(match,1)
      else m.pending.push({kind:'hear',id:++s.serial,given:row.given,at:row.at,due:s.time,
        channel,must:true,source:'host',...orderSource(row),data:{text}})
      return false
    })
    // Release rows use a separate j-number and rounded world time. A
    // deferred hearing has a more precise time. Order the two lists together,
    // using the host chat sequence to break ties where it still exists.
    const missing=[...m.tasks.filter(r=>r.must),...m.pending.filter(hostOrder)].filter(r=>r.given==null)
    const age=r=>{
      const text=r.data?.text||r.instruction||r.text
      const line=s.chat?.findLast(c=>c.from==='You'&&c.text===text&&
        c.channel===(r.channel||(r.secret?n:'Room'))&&Math.round(c.at)<=Math.round(r.at))
      const sequence=Number(String(line?.id).split('-').at(-1))
      return [Math.round(line?.at??r.at??0),sequence||Number(r.id)||0]
    }
    const dated=missing.map(r=>({r,age:age(r)}))
    dated.sort((a,b)=>a.age[0]-b.age[0]||a.age[1]-b.age[1])
    for(const {r} of dated)r.given=++s.serial
    // Older saves have an active body job but no order evidence. Start at
    // the saved result count, before the first tick can finish that job.
    let top=m.doing
    while(top?.under)top=top.under
    const active=m.tasks.find(row=>row.id===top?.row&&row.must&&row.status==='active')
    if(active){
      if(!active.parts?.length)active.parts=orderParts(s,n,active.instruction||active.text).parts
      if(!active.saw)witness(s,n,active)
    }
    // A released waiting plan has no starting pose. Ask for a fresh
    // walk when it comes up, without invalidating unrelated speech.
    for(const row of m.tasks){
      if(row.state)pauseProgress(s,n,row.state)
      const first=row.plan?.[0]
      if(first?.do==='walk')first.startPose??=null
    }
  }
  crew().forEach(n=>{
    welcome(n);restoreOrders(n)
    const m=s.minds[n]
    for(const r of [...m.pending,...m.tasks,...m.orders])s.orderSeq=Math.max(s.orderSeq||0,r.given||r.seq||0)
  })
  if(s.plot)delete s.plot.asking

  // The caption is the public voice of the room. Private channels never reach it.
  let voiceTime=0,lastTime=s.time,chatEdits=0
  // Lines that are being said, who began to speak lately, and what each voice was measured to need.
  const onAir=new Map(),begun=[],lastLine={},voiceNotes={},perLetter={},answerSeconds={},voiceSeconds={},invitedAt={},begunWords={},repeatTold={}
  const spoken=new Map(),delivered=new Set(),plain_=t=>typeof t==='string'?t.replace(/\s+/g,' ').trim().slice(0,320):''
  function caption(n,text,ask,by={},chat){
    const turn=by.turn||{},optional=ask==null&&!by.talk&&!by.action&&!by.task&&!by.must&&!turn.host&&!turn.order&&!turn.rest&&!turn.request
    const span=.9+text.length*.062,row={id:++s.serial,who:n,text,ask:ask||null,clock:clockStamp(s),optional,...(by.task?{task:by.task}: {})},rows=s.lines2??=[]
    const queued=rows.filter(q=>q.who===n)
    let excess=queued.length-1
    for(const q of queued)if(excess>0&&q.optional&&!q.task){
      rows.splice(rows.indexOf(q),1);excess--
      unspoken(q,'you chose newer words before it was its turn')
    }
    const mine={span,by,turn,chat,since:voiceTime,asked:turn.asked??voiceTime,demo:demo(),had:listeners(n)};spoken.set(row.id,mine)
    if(typeof by.phone==='string'&&s.people[by.phone])row.phone=by.phone
    if(by.talk){
      const room=roomFor(s,n)
      if(room?.id===by.talk.id)room.voiceId=row.id
    }
    const waiting=rows.findIndex(q=>q.optional),first=q=>{const t=spoken.get(q.id)?.turn;return !!(t?.rest||t?.host||t?.order)}
    // The rest of a begun line follows it at once. An answer to the host goes before all other talk.
    if(turn.rest)rows.unshift(row)
    else if(turn.host||turn.order){const at=rows.findIndex(q=>!first(q));rows.splice(at<0?rows.length:at,0,row)}
    else if(row.optional||waiting<0)rows.push(row)
    else rows.splice(waiting,0,row)
    // Prepare audio once. Only this clip can start its cues.
    const failed=()=>{
      if(!spoken.has(row.id)||row.silent)return
      mine.busy=false;row.silent=true;delete row.key
      voiceStatus('silent',row.id)
    }
    mine.failed=failed
    try{
      const made=speak?.(row,Array.isArray(by.tone)?by.tone:undefined)
      const ready=v=>{
        if(!spoken.has(row.id)||row.silent)return
        if(v?.ok===false||!(v?.timeline?.seconds>0)||!Number.isFinite(v.timeline.seconds))return failed()
        mine.timeline=v.timeline;mine.span=v.timeline.seconds+.2
        if(mine.busy)voiceSeconds[n]=mix(voiceSeconds[n],Math.min(3,voiceTime-mine.since))
        mine.busy=false
      }
      if(made?.then){mine.busy=true;voiceStatus('preparing',row.id);made.then(ready,failed)}
      else if(made!=null)ready(made)
    }catch{failed()}
    utter();changed()
  }
  function show(n,by,voice,owner=byHost(s,n)){
    const told=(s.minds[n].story||[]).slice(-14).join(' ')
    // What the body does not know is told once, with the words it does know.
    const odd=(by.unknown||[]).map(t=>'do “'+t.replace(/ \((.+)\)$/,'” ($1)')+(/ \(.+\)$/.test(t)?'':'”')).filter(t=>!told.includes(t)),words=voice?.text.split(/\s+/).filter(t=>/[\p{L}\p{N}]/u.test(t)).length||0
    const valid=(by.express||[]).filter(q=>{
      if(q.at==='start')return true
      if(Number.isInteger(q.at)&&q.at>0&&q.at<=words&&voice?.timeline)return true
      odd.push('time a movement at word '+q.at);return false
    })
    const r=resolve(s,n,valid,!!by.expressionErrors&&owner)
    if(by.expressionErrors){
      const protectedHands=new Set()
      if(!owner)for(const q of r.cues)for(const side of ['right','left'])if(q[side][0]?.independent&&heldHand(s.people[n],side)){
        protectedHands.add(side);q[side]=[]
      }
      expressionResult(s.people[n],[...by.expressionErrors,...r.missed.map(t=>'no such look target: '+t),
        ...r.busy.map(side=>side+' hand: holding an item; gesture skipped'),
        ...[...protectedHands].map(side=>side+' hand: fingers held by an owner pose; gesture skipped')])
      if(r.cues.some(q=>q.moves.length||q.lean||q.look.length||q.left.length||q.right.length))playCues(s,n,r.cues,voice)
      return
    }
    if(r.cues.length)playCues(s,n,r.cues,voice)
    odd.push(...r.missed.map(t=>'find “'+t+'”'))
    for(const side of r.busy){
      const held=itemName(s,side==='right'?s.people[n].held:s.people[n].heldLeft)
      live(s,n,'Your '+side+' hand is fine, it holds the '+held+'. Gestures with that hand are left out until you put the '+held+' down.')
    }
    if(odd.length)live(s,n,'Your body could not '+odd.join(', ')+'.'+(r.missed.length?' Brackets move only your own body. Things are moved with own steps.':''))
  }
  function cancelVoice(n){
    (s.voiceCut??={})[n]=s.serial
    for(const row of (s.lines2||[]).filter(row=>row.who===n))unspoken(row,'you were stopped')
    s.lines2=(s.lines2||[]).filter(row=>row.who!==n)
    removeCaption(n);heardLines()
  }
  const mix=(old,now)=>old===undefined?now:old*.7+now*.3
  const listeners=n=>others(s,n).filter(k=>hears(s,n,k)&&!connected(s,n,k))
  const onStage=function*(){for(let row=s.caption;row;row=row.other)if(s.time<=row.until&&s.people[row.who])yield row}
  // Real seconds until a line on air is over. The end of a recording that still arrives is estimated.
  function secondsLeft(row){
    const air=onAir.get(row.id),left=Math.max(0,(row.until-s.time)/pace(s))
    return air?.timeline?.next&&row.stop===undefined?Math.max(left,lineSeconds(row.text,perLetter[row.who])-(voiceTime-air.at)):left
  }
  const airSeconds=(row,air)=>row.key?row.elapsed||0:voiceTime-air.at
  const fullSeconds=(row,air)=>air.timeline&&!air.timeline.next?air.timeline.seconds:Math.max(air.timeline?.seconds||0,air.timeline?lineSeconds(row.text,perLetter[row.who]):air.span)
  // A line that was chosen and never said. Nobody heard it, and its speaker is told so.
  function unspoken(row,why){
    const v=spoken.get(row.id),n=row.who,m=s.minds[n]
    spoken.delete(row.id)
    // A request that was never said aloud reached nobody.
    const request=v?.turn.request,asks=request&&s.minds[request.who]?.asks,asked=asks?asks.indexOf(request.ask):-1
    if(asked>=0)asks.splice(asked,1)
    if(!m||!v||v.demo||!row.text)return
    const at=v.chat?s.chat.lastIndexOf(v.chat):-1
    if(at>=0){s.chat.splice(at,1);chatEdits++}
    for(let a=m.doing;a;a=a.under)if(a.log?.length){
      const i=a.log.lastIndexOf(request?'- asked '+request.who+': “'+row.text+'”':'- said: “'+row.text+'”')
      if(i>=0){a.log=a.log.with(i,'- not said, '+why+': “'+row.text+'”');if(!request&&a.voiced)a.voiced--;if(!a.voiced)delete a.voicedLast;break}
    }
    // In a conversation the turn comes back, because these words never reached it.
    if(v.by?.talk){const room=roomFor(s,n);if(room?.id===v.by.talk.id&&room.members.includes(n)&&!room.jumpIn)room.jumpIn=n}
    const told='You did not say “'+row.text+'”: '+why+'. Nobody heard it.'
    live(s,n,told);voiceNotes[n]=[...(voiceNotes[n]||[]),told].slice(-3)
    changed()
  }
  // Their own exact sentence again, while it waits, sounds or was begun a moment ago and nobody spoke to them since.
  // Only words they add to a free answer. Work for the host or a viewer, a say or ask step, the rest of a begun line
  // and an answer to somebody are always said.
  const mayRepeat=(n,by)=>{const turn=by.turn||{};return !!(demo()||!turn.free||by.again||by.must||turn.requested||turn.step||turn.rest||turn.answers||together.needsWords(n))}
  // A wish of the host or a viewer, also one that is no order.
  const askedWork=top=>['owner','stream'].includes(top?.sourceKind)
  function repeated(n,text,by={},opening=false){
    if(!text||mayRepeat(n,by))return ''
    // An opening ends where a sentence ends. Only the same whole sentences at the start of an old line make it a repeat.
    const same=t=>t===text||opening&&[...t.matchAll(/[.!?…]+["'”’»]*(?=\s)/g)].some(q=>t.slice(0,q.index+q[0].length)===text)
    if((s.lines2||[]).some(row=>row.who===n&&same(row.text)))return 'waiting'
    // A streamed line is begun in two parts. Together they are one sentence too.
    // A host line in the chat that they could read since then makes the words new again.
    const host=s.chat.findLast(q=>q.from==='You'&&(q.channel===n||q.channel==='Room'&&(!q.to||String(q.to).includes(n))))?.at??-Infinity
    const rows=(begunWords[n]||[]).filter(q=>voiceTime-q.at<=REPEAT&&q.time>=host)
    return rows.some((q,i)=>same(q.text)||rows[i+1]?.rest&&same(q.text+' '+rows[i+1].text))?'begun':''
  }
  // The words are left out. Gestures and the rest of the answer go on as they are.
  function leaveOut(n,text,by,why){
    const m=s.minds[n],told=repeatTold[n]??={}
    for(const k of Object.keys(told))if(voiceTime-told[k]>REPEAT)delete told[k]
    for(let a=m?.doing;a;a=a.under)if(a.log?.length){
      const i=a.log.lastIndexOf('- said: “'+text+'”')
      if(i>=0){a.log=a.log.with(i,'- not said twice: “'+text+'”');break}
    }
    // The other one has the floor now, after a short pause, as after a turn without words.
    if(by.talk){
      const room=roomFor(s,n)
      if(room?.id===by.talk.id&&room.members.length<3)room.quiet=room.pause=3
    }
    if(told[text]===undefined){
      told[text]=voiceTime
      const short=text.length>90?text.slice(0,88)+'…':text
      const fact=(why==='waiting'?'Your words “'+short+'” are already waiting for their turn.':'You already said “'+short+'” a moment ago.')+' It was not said twice.'
      live(s,n,fact);voiceNotes[n]=[...(voiceNotes[n]||[]),fact].slice(-3)
    }
    // No voice carries the gestures, so each comes when its word would have come.
    const words=[...text.matchAll(/\S+/g)].filter(w=>/[\p{L}\p{N}]/u.test(w[0]))
    show(n,{...by,express:by.express?.map(q=>words[q.at-1]?{...q,at:'start',after:(q.after||0)+words[q.at-1].index*.062}:q)},null)
    changed()
  }
  // Only free talk can lapse. Words that the host ordered or wrote are always said.
  function lapsed(row,v){
    if(!v.turn.free||v.demo)return ''
    const n=row.who
    if(s.people[n]?.asleep)return 'you fell asleep first'
    if(v.had.length&&!v.had.some(k=>hears(s,n,k)))return v.had.join(' and ')+' had left'
    if(row.overlap||v.turn.rest)return ''
    // Words for certain people stay right while only others talk. They wait for their turn.
    const other=begun.find(q=>q.at>v.asked&&q.who!==n&&(!v.turn.to||v.turn.to.includes(q.who))&&hears(s,q.who,n))
    return other?other.who+' began to speak before you':''
  }
  // The speaker finishes the sentence and stops there. The voice, the caption and everybody's memory end at the same word.
  function breakOff(row,why){
    const air=onAir.get(row.id)
    if(!air||row.stop!==undefined||!row.text)return false
    const elapsed=airSeconds(row,air),hit=breakPoint(row.text,elapsed,fullSeconds(row,air),air.timeline?.words)
    if(!hit)return false
    const person=s.people[row.who],old=row.until
    row.stop=hit.stop;air.stopAt=hit.at;air.why=why
    cutBegun(row.who,row.text,row.text.slice(0,hit.at).trim())
    row.until=s.time+(hit.stop-elapsed)*pace(s)
    if(person?.quiet===old)person.quiet=row.until
    // What was still to follow this line belongs to it.
    for(const q of (s.lines2||[]).filter(q=>q.who===row.who&&spoken.get(q.id)?.turn.rest)){s.lines2.splice(s.lines2.indexOf(q),1);unspoken(q,why)}
    changed();return true
  }
  // The host speaks to somebody: their own free talk gives way, and a line in the room ends with its sentence.
  function hostFirst(n,channel){
    const why='your host spoke'
    for(const row of (s.lines2||[]).filter(row=>row.who===n&&spoken.get(row.id)?.turn.free)){s.lines2.splice(s.lines2.indexOf(row),1);unspoken(row,why)}
    for(const row of onStage()){
      const turn=onAir.get(row.id)?.turn
      if(turn?.free&&(row.who===n||channel==='Room')||turn?.host&&row.who===n)breakOff(row,why)
    }
  }
  // Lines that are over: how long they really took and how much of them was heard.
  function heardLines(){
    if(!onAir.size)return
    const now=new Map([...onStage()].map(row=>[row.id,row]))
    for(const [id,air] of onAir){
      if(now.has(id))continue
      onAir.delete(id)
      const {row}=air,n=row.who,m=s.minds[n],took=Math.max(0,voiceTime-air.at),full=fullSeconds(row,air)
      if(!m||air.demo||!row.text)continue
      const early=s.time<row.until-.3*pace(s)
      const to=early?heardUntil(row.text,airSeconds(row,air),full,air.timeline?.words):air.stopAt??row.text.length
      const heard=row.text.slice(0,to).trim(),rest=row.text.slice(to).trim()
      if(!rest&&air.timeline&&!air.timeline.next&&row.text.length>20)perLetter[n]=mix(perLetter[n],Math.max(.02,(air.timeline.seconds-.4)/row.text.length))
      lastLine[n]={letters:heard.length,seconds:took,at:voiceTime}
      if(!rest)continue
      cutBegun(n,row.text,heard)
      cutWords(row.text,heard?heard+' …':'…',air.chat)
      const told='You were interrupted'+(air.why?', because '+air.why:'')+'. '+(heard?'They heard only “'+heard+'”. ':'')+'Not said: “'+rest+'”.'
      live(s,n,told);voiceNotes[n]=[...(voiceNotes[n]||[]),told].slice(-3)
      changed()
    }
  }
  // A line that was cut short may be said in full later.
  function cutBegun(n,text,heard){
    const row=begunWords[n]?.findLast(q=>q.text===text)
    if(row)row.text=heard
  }
  // Nobody remembers words that were never heard.
  function cutWords(text,heard,chat){
    const from='“'+text+'”',to='“'+heard+'”',fix=t=>typeof t==='string'?t.replace(from,()=>to):t
    if(chat&&s.chat.includes(chat)){chat.text=heard;chatEdits++}
    for(const m of Object.values(s.minds)){
      for(const key of ['story','today'])if(Array.isArray(m[key]))for(let i=Math.max(0,m[key].length-40);i<m[key].length;i++)m[key][i]=fix(m[key][i])
      for(const row of m.heard||[])row.what=fix(row.what)
      if(m.perception)m.perception.text=fix(m.perception.text)
      for(const row of [...m.dialogue||[],...m.talkNotes||[],...m.doing?.kind==='talk'&&m.doing.lines||[]])if(row.text===text)row.text=heard
      if(m.lastWords?.text===text.slice(0,150))m.lastWords.text=heard.slice(0,150)
    }
  }
  const leadSeconds=n=>Math.max(.5,Math.min(7,(answerSeconds[n]??3)+(voiceSeconds[n]||0)))
  // Words wait for words. Nobody is asked for a line while an earlier one is still unheard, and a listener
  // is asked so that the answer is ready about when the speaker ends.
  function talkWait(n,more=0){
    if(demo())return ''
    for(const row of s.lines2||[])if(row.text){
      if(row.who===n)return 'queued'
      if(hears(s,row.who,n))return 'next'
    }
    for(const row of onStage())if((row.who===n||hears(s,row.who,n))&&secondsLeft(row)>leadSeconds(n)+more)return row.who===n?'speaking':'listening'
    return ''
  }
  function speechFacts(n){
    const out=[...voiceNotes[n]||[]],short=t=>t.length>90?t.slice(0,88)+'…':t,left=row=>Math.max(1,Math.round(secondsLeft(row)))+' s left'
    for(const row of s.lines2||[])if(row.who===n&&row.text)out.push('Your words “'+short(row.text)+'” still wait for their turn. Nobody has heard them yet. They need not be said again.')
    for(const row of onStage()){
      if(row.who===n)out.push('You are saying “'+short(row.text)+'” now, about '+left(row)+'.')
      else if(hears(s,row.who,n))out.push(row.who+' is speaking now, about '+left(row)+'.')
    }
    const last=lastLine[n]
    if(last&&last.seconds>=6&&voiceTime-last.at<120)out.push('Your last line had '+last.letters+' letters and took '+Math.round(last.seconds)+' seconds to say. Everybody else waited that long.')
    return out.join(' ')
  }
  function removeCaption(n){
    let prev=null
    for(let row=s.caption;row;row=row.other){
      if(row.who!==n){prev=row;continue}
      if(prev)prev.other=row.other
      else s.caption=row.other||null
      if(s.people[n])s.people[n].speaking=false
    }
  }
  // The next line begins when the last one is over and its voice is ready.
  function utter(){
    if(s.caption?.other&&s.time>s.caption.until){
      if(s.people[s.caption.who])s.people[s.caption.who].speaking=false
      s.caption=s.caption.other
    }
    heardLines()
    for(const q of [...s.lines2||[]]){
      const v=spoken.get(q.id),why=v&&lapsed(q,v)
      if(why){s.lines2.splice(s.lines2.indexOf(q),1);unspoken(q,why)}
    }
    const row=s.lines2?.[0],v=row&&spoken.get(row.id)
    const busy=s.caption&&s.time<=s.caption.until&&s.people[s.caption.who]
    if(busy&&(!row?.overlap||s.caption.other||row.who===s.caption.who)){
      // A ready line does not wait for a whole monologue, only for the end of a sentence.
      if(v&&!v.busy&&row.who!==s.caption.who&&onAir.get(s.caption.id)?.turn.free&&(v.turn.host||v.turn.order||voiceTime-v.since>=PATIENCE))
        breakOff(s.caption,row.who+' wanted to speak')
      return
    }
    if(s.caption&&!busy)for(const n of crew())s.people[n].speaking=false
    // Only the line whose turn it is gives up on a slow voice. One still waiting behind a speaker keeps its chance.
    if(v?.busy&&voiceTime-v.since>=6)v.failed()
    if(!row||v?.busy)return
    s.lines2.shift();spoken.delete(row.id)
    if(!s.people[row.who])return
    const until=s.time+(v?.span||3)*pace(s)
    const line={...row,at:s.time,clock:clockStamp(s),until,elapsed:0}
    if(busy)s.caption.other=line
    else s.caption=line
    if(v)onAir.set(row.id,{...v,row:line,at:voiceTime})
    if(row.text){begun.push({who:row.who,at:voiceTime,since:v?.since??voiceTime,free:!!v?.turn.free&&!v.by.talk});if(begun.length>12)begun.shift()}
    s.people[row.who].speaking=true;s.people[row.who].quiet=Math.max(s.time,until)
    if(!demo())hearLine(row.who,row.text,v?.by?.talk,!v?.timeline?.words?.length,!!v?.turn.rest)
    if(v?.by)show(row.who,v.by,{id:row.id,key:row.key||null,at:s.time,until,text:row.text,timeline:v.timeline||null})
    changed()
  }
  function noteSleepWords(n,text){if(sleepWords(text))saidSleep[n]=s.time}
  // Their own words that are still waiting for their turn or are being said right now.
  function unsaid(n){
    if((s.lines2||[]).some(row=>row.who===n&&row.text))return true
    for(let row=s.caption;row;row=row.other)if(row.who===n&&s.time<=row.until)return true
    return false
  }
  function nearlySaid(n){
    if((s.lines2||[]).some(row=>row.who===n&&row.text))return false
    for(let row=s.caption;row;row=row.other)if(row.who===n&&row.until-s.time>6*pace(s))return false
    return true
  }
  function tell(n,text,ask,by={}){
    if(by.id!==undefined){
      const id=n+'#'+by.id
      if(delivered.has(id))return
      delivered.add(id)
      if(delivered.size>256)delivered.delete(delivered.keys().next().value)
    }
    text=discreet(s,plain_(text))
    if(!s.people[n])return
    if(!demo())noteSleepWords(n,text)
    if(!text&&by.tone?.some?.(t=>t.sound)&&s.settings.voice!==false){caption(n,'',ask,by);return}
    if(!text){if(!demo())show(n,by,null);return}
    const again=repeated(n,text,by)
    if(again){leaveOut(n,text,by,again);return}
    caption(n,text,ask,by,post(s,n,'Room',text))
    if(demo())hearLine(n,text)
  }
  // A line waiting for another speaker or for synthesis has not been heard.
  function hearLine(n,text,talk,recordWords=true,continued=false){
    if(text&&!demo())begunWords[n]=[...(begunWords[n]||[]).filter(q=>voiceTime-q.at<=REPEAT),{text,at:voiceTime,time:s.time,rest:continued}]
    if(recordWords)together.word(n,text)
    callLine(s,n,text)
    spoke(s,n,text)
    standing(n).spoken++
    if(!demo())s.minds[n].lastWords={text:text.slice(0,150),at:s.time,results:s.minds[n].results||0}
    if(talk){
      talk.clock=clockStamp(s)
      receive(s.minds[n],n,text,talk)
      const room=roomFor(s,n)
      if(room?.id===talk.id)room.lines=[...(room.lines||[]),{who:n,text,clock:talk.clock}].slice(-20)
    }
    live(s,n,'You said: “'+text+'”')
    restoreFocus(s,n,'talk',1)
    const p=s.people[n]
    for(const k of others(s,n)){
      const m=s.minds[k]
      if(connected(s,n,k)||!hears(s,n,k))continue
      const room=roomFor(s,k)
      if(room)heardName(room,k,text)
      if(talk&&room?.id===talk.id)receive(m,n,text,talk)
      // The named listener has actually heard this room line. A queued caption or private message cannot teach.
      const prefix=k+', to '
      if(mind&&text.toLowerCase().startsWith(prefix.toLowerCase())){
        const lesson=text.slice(prefix.length).match(/^([^:]{1,240}): (.+?)\.?$/u)
        if(lesson){
          keepRow(s.minds[n],{type:'teach',to:m.residentId,intent:lesson[1],said:lesson[2],at:Math.round(s.time)})
          void flushMind(n)
        }
      }
      const what=n+' said: “'+text+'”'
      if(!demo())recordHearing(m,{what,at:s.time,clock:clockStamp(s),from:{x:p.x,y:p.y,z:p.z}},12)
      else if((text.toLowerCase().includes(k.toLowerCase())||random()<.35*s.settings.chatty)&&(!m.doing||m.doing.kind==='rest')){if(m.doing)m.doing.seconds=1;rest[k]=0;hold[k]=Math.max(hold[k]||0,s.time+1+text.length*.05)}
      live(s,k,what);restoreFocus(s,k,'talk',.5)
    }
  }
  // An answer about the host's files. He reads it in his own window, and it is in no save and no later question.
  function deliverFile(n,text){
    if(!plain_(text))return
    Object.assign(post(s,n,n,plain_(text)),{hostFile:true})
    live(s,n,'You answered your host, private: about his files.',420,true);changed()
  }
  function deliver(n,channel,text,by={},viewer){
    if(channel==='Room')return tell(n,text,viewer,by)
    if(channel!==n||!plain_(text))return
    text=plain_(text);if(!demo())noteSleepWords(n,text);post(s,n,n,text);live(s,n,'You answered your host, private: “'+text+'”',420,true);changed()
  }
  function momentLine(n,text,by){
    text=discreet(s,plain_(text))
    if(!text){show(n,by,null);return}
    if(!demo())noteSleepWords(n,text)
    post(s,n,'Room',text)
    const at=s.time,span=.9+text.length*.062,row={id:++s.serial,who:n,text,at,clock:clockStamp(s),until:at+span*pace(s),elapsed:0,moment:true}
    // The text and gestures start now. Voice synthesis can finish later.
    removeCaption(n)
    if(s.caption?.until>=at)row.other=s.caption
    s.caption=row;s.people[n].speaking=true;s.people[n].quiet=row.until
    let audio
    const failed=()=>{row.silent=true;voiceStatus('silent',row.id)}
    try{audio=speak?.(row,by.tone)}catch{failed()}
    hearLine(n,text,null,!audio?.then)
    if(audio?.then)audio.then(v=>{if(!v?.timeline?.words?.length)together.word(n,text)},()=>{failed();together.word(n,text)})
    show(n,by,{id:row.id,at,until:row.until,text,timeline:null})
    changed()
  }
  function queueReview(n,moment){
    if(waiting[n])waiting[n]=waiting[n].filter(q=>q.kind!=='togetherReview')
    offer(n,'togetherReview',{moment},null,{source:'world'})
  }
  function prepareMoment(n,step,channel='Room'){
    if(step.do==='say')return {run:()=>channel==='Room'?momentLine(n,step.text,step):deliver(n,channel,step.text,step)}
    const p=s.people[n]
    if(p.action||p.queue.length||p.lower){
      const amount=Number(p.action?.t)||0
      return {error:'Body is occupied ('+p.queue.length+' queued, current step '+amount.toFixed(2)+' seconds in).'}
    }
    try{
      const j=compile(s,n,step)
      if(j.expression)return {run:start=>{show(n,j.expression,null);start?.(n);changed()}}
      if(j.bad||!j.ops?.length)return {error:j.result||'This step cannot begin as a timed body action.'}
      return {run:start=>{
        try{enqueue(s,n,j.ops);start?.(n);changed()}
        catch(e){return e.message}
      }}
    }catch(e){return {error:e.message}}
  }
  // The listed work that waits for this timed step, also while it is paused or something else is on top.
  function timedWork(n,id){
    if(!id)return
    const m=s.minds[n]
    for(let a of [m.doing,...m.tasks.map(row=>row.state)])for(;a;a=a.under)if(a.timed?.some(q=>q.id===id))return a
  }
  // The moment has come. The step runs as a step of its own work, so its measured result counts there.
  function timedNow(n,a,step,start,channel,id){
    const m=s.minds[n],p=s.people[n]
    a.timed=a.timed.filter(q=>q.id!==id)
    if(step.do==='say'){
      prepareMoment(n,step,channel).run()
      voicedAtWork(a,step.text,step);a.lines=(a.lines||0)+1
      return
    }
    if(m.doing===a&&!m.aside&&!a.job&&a.sent===undefined&&!p.action&&!p.queue.length&&!p.lower){
      const j=compile(s,n,step)
      if(j.expression){show(n,j.expression,null);start?.(n);changed();return}
      if(!j.bad&&j.ops?.length){
        const sent=m.results||0
        try{enqueue(s,n,j.ops)}catch(e){(a.due??=[]).push(step);return}
        a.job={...j,tool:step.do};a.sent=sent
        start?.(n);changed();return
      }
    }
    ;(a.due??=[]).push(step);changed()
  }
  // Something happened in the world that everybody notices.
  function happen(text,but){for(const k of crew())if(k!==but){live(s,k,text);const m=s.minds[k];m.news=[...(m.news||[]),{text,at:s.time}].slice(-6)}}
  // Conversation that needs no eyes or hands. The current activity continues.
  const canned=(n,kind,data)=>line(kind,n,data,random)
  function history(n,channel){
    return s.chat.filter(c=>!c.hostFile&&c.channel===channel&&(c.from==='You'||c.from===n)).slice(-8,-1)
      .map(c=>[c.clock,(c.from==='You'?'Host':n)+': '+c.text.slice(0,200)].filter(Boolean).join(' '))
  }
  function converse(n,channel,text,thread){
    if(demo())return deliver(n,channel,canned(n,'heard')||'I hear you.')
    if(!thread)events.noteHost(n)
    offer(n,'reply',{text,history:history(n,channel)},null,{source:'host',channel,thread})
  }
  function express(n,kind,data={},viewer,channel='Room'){
    if(demo())return deliver(n,channel,canned(n,kind,{...data,ask:data.ask||viewer}),{},viewer)
    if(!moments[kind])return
    const spot=moments[kind]({peer:peerOf(s,n),ask:viewer,...data})
    offer(n,'remark',{spot,optional:true},null,{channel,viewer,source:viewer?'viewer':'world'})
  }

  // Who thinks: their nature, their life so far and what they carry in themselves.
  function facts(n,kind){
    const m=s.minds[n],peer=peerOf(s,n)
    const self=selfFacts(s,model())
    if(eyesUnavailable(s))self.eyesUnavailable=true
    const story=(Array.isArray(m.story)?m.story:[]).map(row=>String(row||''))
    const rows=story.map((text,i)=>({text,at:m.rowTimes?.[i],private:m.rowPrivate?.[i]})).filter(row=>!row.private&&!/^\d{1,2}:\d{2}(?::\d{2})? (?:Your host told only you, private|You answered your host, private):/.test(row.text))
    const privateText=new Set(story.filter((row,i)=>m.rowPrivate?.[i]).map(rowText))
    const today=(Array.isArray(m.today)?m.today:[]).map(row=>String(row||'')).filter(row=>!privateText.has(rowText(row))&&!/^\d{1,2}:\d{2}(?::\d{2})? (?:Your host told only you, private|You answered your host, private):/.test(row))
    const uncertain=!!m.privateHistoryUncertain
    const recent=(m.recent||[]).filter(q=>Number.isFinite(q.at)&&s.time-q.at<=540&&!q.secret)
    const activityCounts=new Map()
    for(const q of recent){const key=[q.kind,q.title||''].join('|');activityCounts.set(key,(activityCounts.get(key)||0)+1)}
    const activityRepeat=[...activityCounts].filter(([,count])=>count>=2).map(([key,count])=>{
      const [kind,title]=key.split('|');return 'The same activity '+(named[kind]||kind)+(title?' “'+title+'”':'')+' was completed '+count+' times in the last 9 minutes.'
    })
    const failed=(m.practice||[]).filter(q=>q&&q.ok===false&&Number.isFinite(q.at)&&s.time-q.at<=540&&!privateRow(m,q))
    const failedCounts=new Map()
    for(const q of failed){const key=[q.op||'step',q.target||''].join('|');const old=failedCounts.get(key)||{count:0,result:''};failedCounts.set(key,{count:old.count+1,result:q.result||old.result})}
    const failedRepeat=[...failedCounts].filter(([,value])=>value.count>=2).map(([key,value])=>{
      const [op,target]=key.split('|');return 'The same step '+op+(target?' on '+target:'')+' failed '+value.count+' times in the last 9 minutes'+(value.result?'; latest result: '+value.result:'')+'.'
    })
    const repeat=[...(m.repeatFacts||[]).filter(q=>s.time-q.at<=540&&!q.private).map(q=>q.text),...activityRepeat,...failedRepeat]
    return {name:n,persona:s.cast[n]?.persona,cast:others(s,n),peer:peer||'nobody',language:s.settings.language||undefined,heat:(m.heat||1)*(s.settings.heat||1),guidance:m.guidance||'',self,where:whereText(s,n),powerFacts:powerFacts(s,n),roomy:roomy(),memoryDay:m.day||m.todayDay||undefined,
      past:uncertain?'':m.past||'',privacyUncertain:uncertain,crew:others(s,n).length+1,story:rows.map(row=>row.text),
      lastMinutes:rows.filter(row=>Number.isFinite(row.at)&&s.time-row.at<=900&&!/^— .+ —$/.test(row.text)).map(row=>row.text),
      today,long:uncertain?[]:m.long||[],pages:uncertain?{}:m.pages||{},archive:(m.archiveRecall||[]).filter(row=>!row.private&&!/^\d{1,2}:\d{2}(?::\d{2})? (?:Your host told only you, private|You answered your host, private):/.test(row.text||'')),
      repeat,memoryStatus:m.memoryBackpressure?'Memory archive is unavailable; new diary rows are paused until saved rows are written.':'',feeling:m.feeling||'',goal:m.goal||'',clock:clockStamp(s),
      // Only public activity names go into a free-time decision, never the titles or requests.
      ...(kind==='choose'&&!uncertain?{recentActivities:recent.filter(q=>Object.hasOwn(named,q.kind)).slice(-3).map(q=>named[q.kind])}:{}),
      contactFacts:contactFacts(s,n),contactHint:contactHint(s,n),deeds:deeds(s,n),
      expressionState:expressionState(s.people[n]),expressionResult:expressionResult(s.people[n]),expressionChoices,
      synchronization:together.status(n)}
  }
  // Internal summaries cannot write speech, move the body or edit attention.
  function think(n,kind,c,first,generation,eyeCapturedAt){
    const turn=thinking[n]
    return brain(kind,c,first,undefined,generation,eyeCapturedAt,sent=>{
      if(turn&&thinking[n]===turn){turn.sent=sent;turn.began=monotonic();changed()}
    })
  }
  const ask=async(n,kind,data)=>pcs.clean(n,await think(n,kind,{...facts(n),...data}))
  // Vast has one supervised request lane. Queue the work before reading
  // the clock, composing private context or taking a resident's picture.
  function reserveThought(n){
    if(placesOf(model())===Infinity)return
    const ticket=places.enter({n,rank:3,long:true,alive:()=>true})
    return {ready:ticket.ready,release:ticket.release}
  }
  function background(n,key,job,use,fallback,invitation,opts={}){
    if(thinking[n])return
    const stamp=epoch[n],own=thinking[n]={key,invitation,at:s.time,realAt:Date.now(),queued:true,item:opts.item?.id}
    const current=()=>stamp===epoch[n]&&thinking[n]===own&&s.minds[n]
    const ticket=places.enter({n,rank:opts.rank??3,seq:opts.seq,alive:()=>current()})
    changed()
    const run=async()=>{
      if(!current()){ticket.release();return}
      if(opts.still&&!opts.still()){if(thinking[n]===own)delete thinking[n];ticket.release();changed();return}
      own.queued=false;own.realAt=Date.now();own.began=monotonic()
      try{const r=await job();if(current()){s.minds[n].error='';delete s.minds[n].notice;use(r)}}
      catch(e){if(current()){const message=pcs.clean(n,e.message);if(!opts.item?.secret&&!opts.secretOrder)s.minds[n].error=key==='togetherReply'?'Joint invitation answer unavailable.':message;fallback(message===e.message?e:Error(message))}}
      finally{ticket.release();if(thinking[n]===own)delete thinking[n];changed()}
    }
    if(ticket.started)void run()
    else ticket.ready.then(run)
  }
  const thoughtNotices=new Map()
  function archiveThought(n,item){
    const m=s.minds[n],id=item.id,answer=String(item.answer||''),size=560,parts=Math.max(1,Math.ceil(answer.length/size))
    const rows=[{text:'Longer thought '+id+' question: '+item.question,at:item.at}]
    for(let i=0;i<parts;i++)rows.push({text:'Longer thought '+id+' answer '+(i+1)+'/'+parts+': '+answer.slice(i*size,(i+1)*size),at:item.at})
    queueArchive(m,rows);flushArchive(n)
  }
  const queueThought=(n,text)=>{
    if(!s.minds[n])return
    const q=thoughtNotices.get(n)||[]
    q.push(String(text).replace(/\s+/g,' ').trim().slice(0,1500))
    thoughtNotices.set(n,q.slice(-6))
  }
  async function thoughtPicture(n,source){
    const m=s.minds[n]
    if(!m||!model()?.sees||m.vision===false)throw Error('The loaded model cannot see pictures. No focus was spent.')
    if(source==='eyes'){
      const request=eyeRequest(s,n)||{view:'wide'}
      const image=await eyes?.(n,request.scope,request,true)
      return image?{image,capturedAt:Date.now()}:null
    }
    if(source==='board')return await picture?.(s.lines||[])||null
    if(source==='easel')return await picture?.((s.lines||[]).filter(line=>line[7]?.place==='easel'))||null
    if(source==='phone'){
      const context={phone:phoneContext(s,n)}
      phonePicture?.(n,context)
      return context.image||null
    }
    if(source==='screen')return (await workContext(s,n,true))?.image||null
    const [kind,...parts]=source.split(':'),name=parts.join(':').trim().toLocaleLowerCase()
    const named=(rows,key)=>rows.slice(-120).find(row=>String(row?.[key]||row?.name||'').trim().toLocaleLowerCase()===name)
    if(kind==='photo'){
      const rows=[...(s.deskPhotos||[]).slice(-120),...(s.photos||[]).slice(-120),...(s.camera?.photos||[]).slice(-120)]
      const row=named(rows,'title')
      return row?.src||row?.image||row?.data||null
    }
    if(kind==='drawing'||kind==='model'){
      const row=named([...(s.album||[]),...(s.gallery||[])],'title')
      if(row?.lines?.length)return await picture?.(row.lines)||null
      if(kind==='model'){
        const piece=named(s.modelLibrary||[],'name')
        return piece?modelImage?.(piece)||null:null
      }
      return null
    }
    return null
  }
  // The larger context of a deep session: the task, where it stands, its last results and the source at hand.
  async function deepContext(n){
    const m=s.minds[n],a=m.doing,task=root(a),row=task?.row&&m.tasks.find(q=>q.id===task.row)
    const out={mode:'deep',seconds:deepSettings(s).seconds}
    if(a){
      const record=row?taskCheckpoint(s,n,row,a,{dry:true}):null
      out.task=String(row?.text||task.idea||a.idea||'').slice(0,400)
      out.machine=record?.machine||(a.kind==='computer'?'workshop':'')
      out.standing=record?.summary||''
      out.log=(a.log||[]).slice(-16).map(l=>String(l).slice(0,300))
      if(a.kind==='computer'&&s.monitor?.by===n&&typeof s.monitor.program==='string')out.program=s.monitor.program.slice(0,12000)
    }
    if(mind&&Date.now()>=mindQuiet){
      const found=await patient(base().then(()=>mind('recall',{owner:m.residentId,words:(out.task||'')+' '+(m.goal||''),stations:out.machine?[out.machine]:[],near:out.machine||'',time:Math.round(s.time)})).catch(()=>null),1500).catch(()=>null)
      if(found?.skills?.length)out.skills=found.skills.slice(0,3)
    }
    return out
  }
  const deepThoughts=createDeepThoughts({s,model,ready,canSee:(n,current)=>!!current?.ready&&current.sees!==false&&s.minds[n]?.vision!==false,
    defer:(n,resumeThought)=>(waiting[n]??=[]).push({resumeThought}),
    capture:thoughtPicture,reserve:reserveThought,deep:{settings:()=>deepSettings(s),context:deepContext},
    send:(n,request,image,timeout,onRequest,signal,session)=>{
      const m=s.minds[n],base=facts(n)
      const view=request.picture==='eyes'?image:null
      return brain('deepthink',{name:n,persona:base.persona,cast:base.cast,language:base.language,where:base.where,powerFacts:base.powerFacts,private:true,timeout:Math.max(.001,timeout/1000),
        question:request.question,picture:request.picture,image:view?.image??image,canSee:!!model()?.sees&&m?.vision!==false,...session,
        mood:Object.fromEntries(Object.entries(m?.mood||{}).filter(([key,value])=>['energy','focus','fun','social','create'].includes(key)&&Number.isFinite(value)))},undefined,timeout,undefined,view?.capturedAt,onRequest,signal)
    },
    busy:()=>Object.values(thinking).map(q=>q.realAt).filter(Number.isFinite),spend,refund,
    done:(n,row)=>{
      const m=s.minds[n];if(!m)return
      m.longThoughtSeq=(m.longThoughtSeq||0)+1
      const item={id:m.longThoughtSeq,question:row.question,picture:row.picture,answer:thoughtSentence(row.answer,row.mode==='deep'?2600:1100),at:s.time}
      // What deep thinking found is kept as the resident's own lesson, for nobody else.
      if(row.mode==='deep'&&mind){keepRow(m,{type:'social',id:'d'+m.residentId.slice(0,8)+'-'+m.longThoughtSeq,kind:'lesson',private:true,text:('About “'+row.question+'”: '+item.answer).slice(0,300),source:'deep thinking',at:Math.round(s.time)});void flushMind(n)}
      if((m.longThoughts||[]).length>=6)archiveThought(n,m.longThoughts[0])
      m.longThoughts=[...(m.longThoughts||[]),item].slice(-6)
      const text='Your longer thought about "'+item.question+'": '+item.answer
      queueThought(n,text)
      if(s.settings.thoughts){m.thought=text;m.thoughtAt=Date.now();live(s,n,text,1500)}
    },
    failed:(n,request,error)=>queueThought(n,'Your longer thought'+(request.question?' about "'+request.question+'"':'')+' could not finish: '+error),changed})
  const thoughtRecall=n=>{
    const rows=(s.minds[n]?.longThoughts||[]).slice(-6),small=(model()?.room||0)<7000
    const cap=small?230:980
    return rows.map((row,i)=>(i+1)+'. About "'+String(row.question||'').slice(0,64)+'": '+thoughtSentence(row.answer,cap)).join('\n')
  }
  const archiving={},archiveRetry={}
  function flushArchive(n){
    const m=s.minds[n],rows=archiveBatch(m)
    if(!archive||!rows.length||archiving[n]||archiveNow()<(archiveRetry[n]||0))return
    archiving[n]=Promise.resolve(archive('store',{owner:m.residentId,rows})).then(result=>{
      if(result?.stored===rows.length&&s.minds[n]===m){archiveAck(m,rows);delete m.archiveError;changed()}
      else throw Error('Archive did not confirm every row.')
    }).catch(e=>{
      if(s.minds[n]===m){m.archiveError=String(e.message||e).slice(0,120);archiveRetry[n]=archiveNow()+5000}
    }).finally(()=>{delete archiving[n]})
  }
  // Task memory: rows wait in the save until the store has them, and one small recall precedes a turn.
  const minding={},mindRetry={},resuming={}
  const keepRow=(m,row)=>{if(mind)queueMind(m,row)}  // Without a store nothing is queued.
  // Once after the world is opened: what the store wrote after this save's time did not happen here.
  // Until that has worked nothing is written or recalled; a failure is tried again with the same time.
  // Rows are numbered. Every number above the one in the save was given after it and is given again now.
  let based=null,basedAt=null
  const taken=Object.fromEntries(Object.values(s.minds).filter(m=>m?.residentId).map(m=>[m.residentId,m.mindSeq||0]))
  const base=()=>based??=Promise.resolve().then(()=>mind('rebase',{time:basedAt??=s.time,taken})).catch(e=>{based=null;throw e})
  function flushMind(n){
    const m=s.minds[n],rows=mindBatch(m)
    if(!mind||!rows.length)return minding[n]||Promise.resolve()
    if(minding[n]||archiveNow()<(mindRetry[n]||0))return minding[n]||Promise.resolve()
    return minding[n]=base().then(()=>mind('event',{owner:m.residentId,rows})).then(result=>{
      if(result?.off){if(s.minds[n]===m){mindAck(m,rows.length);m.mindStatus=String(result.off).slice(0,120)}}
      else if(result?.stored===rows.length&&s.minds[n]===m){mindAck(m,rows.length);delete m.mindStatus;changed()}
      else throw Error('Task memory did not confirm every row.')
    }).catch(e=>{
      if(s.minds[n]===m){m.mindStatus=String(e.message||e).slice(0,120);mindRetry[n]=archiveNow()+5000}
    }).finally(()=>{delete minding[n];if(s.minds[n]&&mindBatch(s.minds[n]).length&&archiveNow()>=(mindRetry[n]||0))void flushMind(n)})
  }
  const late=Symbol('late')
  const bounded=(promise,ms)=>Promise.race([promise,new Promise(resolve=>setTimeout(()=>resolve(late),ms))])
  // A store that does not answer in time is left alone for a minute. Residents never wait for their notes twice.
  let mindQuiet=0
  const patient=async(promise,ms)=>{const got=await bounded(promise,ms);if(got===late){mindQuiet=Date.now()+60000;throw new Error('store is slow')}return got}
  async function recallFor(n,c,kind,work,visibleTargets,shown){
    if(!mind||Date.now()<mindQuiet||!['hear','act','asked','choose'].includes(kind))return null
    const m=s.minds[n],forgets=m.forgetRevision||0,row=work&&m.tasks.find(q=>q.id===root(work).row),back=resuming[n]&&row?.id===resuming[n].id?resuming[n]:null
    const words=[c.text,c.task,c.instruction,row?.text,m.goal].filter(Boolean).join(' ').slice(0,600)
    const said=kind==='hear'?c.source==='host'&&c.text:kind==='act'&&ownerRow(row)&&(row.instruction||row.text),order=said?orderWords(n,said):''
    try{
      await patient(base(),1500)
      await patient(flushMind(n),1500)
      const stations=(c.stations||[]).map(q=>q.id),near=(c.stations||[]).find(q=>q.near)?.id||''
      const found=await patient(Promise.resolve(mind('recall',{owner:m.residentId,words,stations,near,time:Math.round(s.time),private:!!c.private,...(order&&order.length<=240?{order,...visibleTargets}:{}),...(back?{task:back.id}:{})})),1500)
      if(s.minds[n]!==m||!found)return null
      // A word to forget that the store does not have yet, or that came while it answered.
      if((m.forgetRevision||0)!==forgets||m.mindPending?.some(r=>r.type==='forget'))return null
      if(back)shown(back)
      return recallView(found,found.resume,Object.fromEntries(crew().map(k=>[s.minds[k].residentId,k])))
    }catch{return null}
  }
  // What residents owe each other and what they agreed. Both sides can recall it, nobody else.
  const idOf=k=>s.minds[k]?.residentId
  function promised(n,row,to){
    const m=s.minds[n]
    if(!mind||!idOf(to)||row.secret)return
    row.promise='p'+m.residentId.slice(0,8)+'-'+row.id
    keepRow(m,{type:'social',id:row.promise,kind:'promise',text:String(row.text).slice(0,300),to:idOf(to),source:to+' asked at '+clockStamp(s),at:Math.round(s.time)})
    void flushMind(n)
  }
  function settled(n,row,status){
    if(!row.promise||!mind)return
    keepRow(s.minds[n],{type:'social',id:row.promise,status:status==='done'?'kept':status==='failed'?'broken':'dropped',at:Math.round(s.time)})
    delete row.promise
  }
  // An agreement or an idea that was said aloud between residents. Each one who heard it may recall it.
  function heardTogether(n){
    const m=s.minds[n]
    if(!mind||!m.talkNotes?.length)return
    m.socialKept??=[]
    for(const l of m.talkNotes){
      const key=String(l.id??l.part??l.text).slice(0,40)
      if(!['agreement','idea'].includes(l.keep)||m.socialKept.includes(key)||l.who===n||!idOf(l.who))continue
      m.socialKept=[...m.socialKept,key].slice(-12)
      // The speaker writes it, so that it is theirs; the hearers are named as present.
      const speaker=s.minds[l.who],present=crew().filter(k=>k!==l.who&&s.minds[k].talkNotes?.some(q=>(q.id??q.part??q.text)===(l.id??l.part??l.text))).map(idOf)
      keepRow(speaker,{type:'social',id:'c'+speaker.residentId.slice(0,8)+'-'+key.replace(/[^\w-]/g,'').slice(0,24)+'-'+Math.round(s.time),kind:l.keep==='idea'?'lesson':'conversation',
        status:'noted',text:String(l.text).slice(0,300),present,source:'said at '+(l.clock||clockStamp(s)),at:Math.round(s.time)})
      void flushMind(l.who)
    }
  }
  // Own projects. Only the engine's results move them. The save holds them; the store gets its copy again after a load.
  const copied=new WeakSet(),offered=new WeakMap()
  function projects(n){
    const m=s.minds[n],moved=measure(s,n)
    if(m.projects&&!copied.has(m)){for(const p of m.projects)keepRow(m,projectRow(s,p));if(mind)void flushMind(n)}
    copied.add(m)
    for(const {project:p,text,finished} of moved){
      if(finished){closeProject(m,p);live(s,n,'Your own project is finished. '+describe(p))}
      else live(s,n,'Your own project moved on: '+text+'. '+describe(p))
      keepRow(m,projectRow(s,p,finished?'kept':'open'))
    }
    if(moved.length){if(mind)void flushMind(n);changed()}
  }
  // Their own decision in free time: a new project from their own goal, or an end to one.
  function projectChoice(n,chosen,title,r){
    const m=s.minds[n]
    if(chosen){
      closeProject(m,chosen.project);keepRow(m,projectRow(s,chosen.project,'dropped'))
      live(s,n,'You dropped your own project “'+chosen.project.title+'”.')
    }else{
      const share=String(r.with||'').split(/\s*,\s*/).filter(k=>k!==n&&idOf(k)),made=openProject(s,n,title,r.idea,share.map(idOf))
      if(made.why)live(s,n,'Your project was not opened. '+made.why)
      else{keepRow(m,projectRow(s,made.project));live(s,n,'You opened an own project'+(share.length?' and shared it with '+share.join(', '):'')+'. '+describe(made.project))}
    }
    if(mind)void flushMind(n)
    hold[n]=s.time+1;changed()
  }
  // How many decisions, how large and how long: summed per kind and written once a minute.
  const tally={}
  function counted(n,kind,c,ms){
    const {image:_,...plain}=c,row=(tally[n]??={})[kind]??={calls:0,chars:0,modelMs:0}
    row.calls++;row.chars+=JSON.stringify(plain).length;row.modelMs+=Math.max(0,ms)
  }
  function writeTally(n,force){
    const m=s.minds[n],rows=tally[n]
    if(!mind||!rows||!force&&s.time-(m.tallyAt??-Infinity)<60)return
    m.tallyAt=s.time;delete tally[n]
    for(const [kind,row] of Object.entries(rows))keepRow(m,{type:'metric',kind,...row,at:Math.round(s.time)})
    void flushMind(n)
  }
  // The quiet check. It writes down what it saw and says one sentence; it never acts for anybody.
  const watched={}
  function watch(n,now){
    const m=s.minds[n]
    if(mind){cooked(s,n);gardened(s,n);assembled(s,n,a=>deliveredOrder(s,n,m.tasks.find(q=>q.id===a.under.row),a))}
    if(mind&&failedReuse(m,s.time))void flushMind(n)
    if(!now&&(watched[n]||-Infinity)>s.time-2)return
    watched[n]=s.time
    heardTogether(n);writeTally(n)
    const seen=observe(s,n)
    if(!seen)return
    const at=Math.round(s.time)
    if(seen.advice){keepRow(m,{type:'observer',cause:seen.advice.cause,evidence:seen.advice.evidence,advice:seen.advice.advice,at});changed()}
    // Each advice gets its outcome once: this one was not followed, and the trouble is still the same.
    const passed=seen.advice?.before||seen.ignored?.ignored===1?seen.advice||seen.ignored:null
    if(passed)keepRow(m,{type:'observer',cause:passed.cause,evidence:{},advice:'',outcome:'ignored',at})
    if(seen.closed)keepRow(m,{type:'observer',cause:seen.closed.cause,evidence:{},advice:seen.closed.text,outcome:'recovered',at})
    if(seen.ignored?.ignored>=2&&mayReflect(m,s.time)){
      // Said twice and it happened again. One longer thought about it, paid like any other, and then silence for ten minutes.
      m.observer.reflected=s.time
      const asked=deepThoughts.submit(n,{question:('Why does “'+seen.ignored.evidence.step+'” keep being refused, and what else could I do instead?').slice(0,240),picture:'none'})
      keepRow(m,{type:'observer',cause:seen.ignored.cause,evidence:seen.ignored.evidence,advice:'',outcome:asked?'reflection asked':'reflection not possible',at})
    }
    if(mind)void flushMind(n)
  }
  function forgetMemoryNow(n,word){
    const m=s.minds[n],removed=forgetMemory(m,word)
    forgetReuse(m,word,s.time)
    // A draft or a longer thought that waits for the next turn of some work is older than this word.
    for(const state of [m.doing,...m.tasks.map(row=>row.state)])for(let a=state;a;a=a.under)if(a.revisit){delete a.revisit.unfinished;delete a.revisit.thoughtRecall}
    m.forgetRevision=(m.forgetRevision||0)+1;m.archiveSearchRev=(m.archiveSearchRev||0)+1
    // The mark hides only what was written before it, so it follows a store that is on its way.
    const mark=()=>archive('forget',{owner:m.residentId,word})
    if(archive)(archiving[n]?archiving[n].then(mark):mark()).catch(e=>{if(s.minds[n]===m){m.archiveError=String(e.message||e).slice(0,120);changed()}})
    for(const p of forgetProjects(m,word))keepRow(m,projectRow(s,p,'dropped'))
    keepRow(m,{type:'forget',word:String(word).slice(0,120),at:Math.round(s.time)})
    void flushMind(n)
    if(removed)changed()
  }
  // One way into the mind, including narrow work turns. A delayed question
  // carries its own sender and authority. None of these come from the answer.
  function offer(n,kind,data,use,opts={}){
    const t={kind,data,use,source:'self',channel:'Room',...opts}
    if((!ready()||thinking[n])&&t.item){t.item.state='waiting';return}
    if(!ready()||thinking[n])return void (waiting[n]??=[]).push(t)
    dispatch(n,t)
  }
  // Only self-chosen solo tasks can produce incidental movement commentary.
  // A soft Ask also uses source=self, so negative flags alone are insufficient.
  const soloTasks=new WeakSet(),lastAside=new WeakMap()
  const orderFeedback=new WeakMap()
  const orderChangeSpent=new WeakSet()
  // How long each body has stood without a step. The world clock counts for what the resident reads,
  // the clock on the wall for what the watchdog releases. Nothing of this is saved.
  const stands=new WeakMap(),restAsked=new WeakMap()
  function standing(n){
    const m=s.minds[n]
    let row=stands.get(m)
    if(!row)stands.set(m,row={since:s.time,spoken:0,quiet:0,chosenAt:-1,results:m.results||0,wall:0,shared:0})
    return row
  }
  const bodyBusy=p=>!!(p.action||p.queue.length||p.air||p.lower||p.ride||p.asleep||p.away)
  // Who waits too long for something that does not come is let go, with the reason in the log and in
  // the next question. What to do then is the resident's own decision, like every other one.
  const patienceWall={thought:600,lost:120,stand:60,accepted:120,shared:240,computer:240}
  function release(n,reason){
    const m=s.minds[n]
    Object.assign(standing(n),{wall:0,shared:0})
    m.notice=reason;live(s,n,reason);released(n,reason);changed()
  }
  function watchStand(n,seconds){
    const m=s.minds[n],p=s.people[n],row=standing(n),a=m.doing,now=thinking[n]
    if(bodyBusy(p)||(m.results||0)!==row.results)Object.assign(row,{since:s.time,spoken:0,results:m.results||0})
    // A conversation or a turn at the desk is an activity too, although no limb moved for it.
    if(a&&a.kind!=='rest')row.worked=true
    // Shared work goes on as long as the other one thinks or moves for it.
    const mate=a?.with&&s.people[a.with]
    if(!a?.with&&a?.kind!=='talk'||now||bodyBusy(p)||mate&&(thinking[a.with]||bodyBusy(mate)))row.shared=0
    else row.shared+=Math.max(0,Math.min(1,seconds))
    if(now){
      row.wall=0
      // A thought has its own deadline at the model. This one is for a thought that was lost on the way there or back.
      const age=monotonic()-(now.began??monotonic())
      if(!now.queued&&age>(now.sent?patienceWall.thought:patienceWall.lost)){
        preempt(n);release(n,'A decision brought no answer for '+Math.round(age/60)+' minutes and was given up.')
      }
      return
    }
    const resting=a?.kind==='rest'&&a.since!==undefined
    if(bodyBusy(p)||resting||unsaid(n)||!m.initiative||!s.settings.auto||m.stoppedUntil>s.time||engaged?.(n)){row.wall=0;return}
    row.wall+=Math.max(0,Math.min(1,seconds))
    if(row.wall<patienceWall.stand)return
    if(p.offer){
      const item=itemName(s,p.held),who=p.offer==='You'?'Your host':p.offer
      p.offer=null
      return release(n,who+' did not take the '+item+'. The offer ended.')
    }
    if(m.pair&&!ownerPair(m)&&!thinkingOf(m.pair)&&row.wall>=(m.pair.accepted?patienceWall.accepted:patienceWall.stand)){
      const mate=m.pair.mate,accepted=m.pair.accepted
      retireInvitation(n,accepted?mate+' said yes, but is still busy. The invitation ended.':mate+' gave no answer. The invitation ended.')
      return release(n,accepted?mate+' is still busy. You are free again.':'You waited for '+mate+' long enough. You are free again.')
    }
    if(a?.pending&&row.wall>=(a.kind==='computer'?patienceWall.computer:patienceWall.stand)){
      // Its late result must not close a newer step.
      preempt(n)
      return release(n,'A step of your work brought no result and was given up.')
    }
    if((a?.with||a?.kind==='talk')&&row.shared>=patienceWall.shared&&!crew().some(k=>thinking[k])){
      a.failure='Nobody went on for '+Math.round(row.shared/60)+' minutes.'
      return release(n,a.failure)
    }
    const until=Math.max(rest[n]||0,hold[n]||0)
    // A wait somebody chose as a step lasts at most sixty seconds of the world.
    if(until>s.time+60*Math.max(1,pace(s))){rest[n]=hold[n]=0;return release(n,'A pause without a reason ended.')}
    if(!a&&m.pending.some(q=>q.kind==='choose'&&q.due>s.time+30*Math.max(1,pace(s)))){
      for(const q of m.pending)if(q.kind==='choose')q.due=s.time
      row.wall=0
    }
  }
  const thinkingOf=pair=>thinking[pair.mate]?.invitation?.pair===pair.id
  // A rest of their own choice lasts as long as they chose. Every few minutes they look up and read what is there.
  function lookUp(n,seconds){
    const m=s.minds[n],a=m.doing,top=a&&root(a)
    if(a?.kind!=='rest'||a.since===undefined||a.stay===false||top.must||top.host||thinking[n]||s.people[n].asleep||
      !m.initiative||!s.settings.auto||m.stoppedUntil>s.time||s.minds[n].pending.some(q=>q.data?.resting))return
    const waited=(restAsked.get(a)||0)+Math.max(0,Math.min(1,seconds))
    restAsked.set(a,waited)
    if(waited<240)return
    restAsked.set(a,0)
    notice(n,{spot:'You chose to do nothing and have rested for '+Math.max(1,Math.round((s.time-a.since)/60))+' minutes. '+facing(n).join(' '),resting:true,restAt:a.at})
  }
  function facing(n,options=[],tasks=s.minds[n].tasks.filter(q=>ripe(q)&&!q.secret&&!q.must&&!q.from).map(q=>q.text)){
    const row=standing(n)
    const near=eyesOpen(s,n)?surroundings(s,n).near.slice(0,6):[]
    return freshFacts(s,n,{since:row.since,spoken:row.spoken,quiet:row.quiet,options:shuffled(options),tasks,near})
  }
  // Only the next ordinary free choice becomes eligible. Never queue a
  // replacement turn, resume failed work or reuse a picture here.
  const decisionFailures=new WeakMap()
  // A bad answer is asked again soon, with what was wrong. Only failures in a row lengthen the pause,
  // and never beyond twenty seconds. The seconds are those of the clock on the wall: a fast world
  // must not hammer a model that is in trouble, and a slow one must not leave a body standing.
  const missedTurns=new WeakMap()
  function shortRest(n,kind,error){
    const m=s.minds[n],scale=Math.max(1,pace(s))
    if(!error)return (kind==='choose'?12:2)*scale
    const count=(missedTurns.get(m)||0)+1;missedTurns.set(m,count)
    return Math.min(20,2**Math.min(count,5))*scale
  }
  function decisionRest(n,kind,reason,error){
    const m=s.minds[n]
    if(kind==='choose'&&reason==='Eye picture expired before inference.'&&model()?.provider!=='vast')return 3
    if(!error||model()?.provider!=='vast'||!['choose','act'].includes(kind)||
      !['Incomplete model decision.','Invalid model decision.','Empty model decision.',
        'Eye picture expired before inference.'].includes(reason))return shortRest(n,kind,error)
    const now=monotonic(),prior=decisionFailures.get(m)
    const seconds=prior&&now-prior.at<90?Math.min(45,prior.seconds*2):8
    decisionFailures.set(m,{at:now,seconds,kind})
    return seconds
  }
  // Only failures in a row lengthen the pause. A good act ends any streak. A good choice
  // ends one of failed choices, but not one of acts that fail after every choice.
  function decisionMade(m,kind){
    if(kind==='act'||kind==='choose'&&decisionFailures.get(m)?.kind==='choose')decisionFailures.delete(m)
    missedTurns.delete(m)
  }
  function dispatch(n,t){
    const m=s.minds[n],{kind,data,source,work,thread}=t
    let {channel}=t
    const previousAside=lastAside.get(m)
    lastAside.delete(m)
    const hearing=kind==='hear'&&t.must&&!t.viewer&&t.item
    const contact=kind==='asked'&&t.original?.contact?t.original:null
    const valid=()=>s.minds[n]===m&&(!work||work===m.doing)&&(!t.valid||t.valid())&&(channel==='Room'||channel===n)
    if(!valid())return
    let c,started,opening='',part,complete=false,began,observationAt,observationKind,checkpointShown,askedAt,notesShown
    // The answer of this turn is used: what the turn was given is spent only now, not by a thought that was cut off.
    const answered=()=>{
      if(work)openThread.delete(work)
      const back=checkpointShown;checkpointShown=null
      if(back&&back===resuming[n]&&--back.turns<=0)delete resuming[n]
      if(notesShown){voiceNotes[n]=voiceNotes[n]?.filter(t=>!notesShown.includes(t));notesShown=null}
    }
    const postponed=Symbol(),top=root(work)
    // Their own talk, not an order and not an answer to the host or a viewer.
    const freeTalk=!t.must&&!t.viewer&&source!=='host'&&source!=='viewer'&&!top?.must&&!top?.host&&!top?.ask
    // The first answer to the other one, or to a question in the conversation since their own last words.
    const answersSomebody=()=>{
      if(kind!=='line')return kind==='asked'&&!thread?.considered
      const lines=roomFor(s,n)?.lines||[]
      return lines.slice(lines.findLastIndex(q=>q.who===n)+1).some(q=>/[?？؟]/.test(q.text))
    }
    const spokenTurns=new Set(['line','reply','answer','hear','asked']),spokenTurn=()=>({free:freeTalk,host:source==='host'&&['hear','reply','answer'].includes(kind),asked:askedAt,
      requested:askedWork(top),answers:answersSomebody(),to:kind==='line'?roomFor(s,n)?.members:kind==='asked'&&t.original?.from?[t.original.from]:undefined})
    const stream=work&&(kind==='stroke'||kind==='phrase')?workStream(s,n,work,kind,boardFor):null
    const generation=model()?.generation,stamp=epoch[n]
    let expiries=0,eyeLimit=2
    const job=async()=>{
      complete=false;observationAt=undefined
      if(t.quick){
        if(!ready())return postponed
        began=monotonic()
        const base=facts(n)
        c={name:n,persona:base.persona,cast:base.cast,language:base.language,guidance:base.guidance,heat:base.heat,agency:2,source:'host',channel,private:channel!=='Room',
          must:!!t.must,clock:clockStamp(s),muted:!!s.settings.muted,quick:quick.facts(n,t.quick)}
        return think(n,'quick',c,undefined,generation)
      }
      const vision=!!model()?.sees&&eyesOpen(s,n)
      const computer=kind==='code'?await screens?.context(n,{image:vision,screen:work?.deskScreen,
        valid:()=>stamp===epoch[n]&&valid()}):null
      const linux=computer?.linux?.input==='linux'
      if(stamp!==epoch[n]||!valid())throw Error('Superseded decision')
      if(!ready())return postponed
      if(kind==='code'&&screens){
        delete work?.deskScreen
        if(!linux)data.app=atDesk(n,()=>activeApp(s))
      }
      pcs.know(n,computer?.linux?.password)
      if(computer?.linux?.password)delete computer.linux.password
      const bench=kind==='code'&&!linux?await workContext(s,n,vision,undefined,desktop?deskPC(s,n):'leo'):{}
      if(bench.modelDraft){
        bench.modelDraft.printer=printStatus(s,n)
        bench.modelDraft.separation=await modelSeparation(s.modelDrafts?.[n]?.model)
      }
      if(stamp!==epoch[n]||!valid())throw Error('Superseded decision')
      if(!ready())return postponed
      // What they draw from is a look of its own. It is on its way, and the world runs meanwhile.
      if(data.reference?.then){
        data.reference=await data.reference||undefined
        if(stamp!==epoch[n]||!valid())throw Error('Superseded decision')
        if(!ready())return postponed
      }
      t.prepare?.()
      const att=attention(s,n,true),help=thread?.help,prior=previous.get(n)
      const before=events.since(n,prior),{mode}=motionSettings(s)
      started=events.mark(n)
      previous.set(n,started)
      c={...facts(n,kind),...(wide.has(kind)||help?scene(s,n,att,help):{}),...data,...bench,
        agency:2,attention:att,source,channel,private:channel!=='Room',must:!!t.must,
        help,plan:thread?.plan||work?.plan||'',feedback:thread?.feedback||work?.log?.at(-1)||m.error||m.notice||''}
      // He speaks to somebody at work. What belongs to the work waits for the work's own turn.
      if(kind==='hear'&&source==='host'&&m.doing&&!['rest','talk'].includes(m.doing.kind))c.atWork=true
      // Ground reusable object steps before the host's words add unseen names.
      const visibleTargets=!c.holding&&!c.full&&!c.riding&&c.foodNames?{foods:c.foodNames}:{}
      if(kind==='hear'||kind==='act'){
        const row=work&&m.tasks.find(q=>q.id===root(work).row)
        const words=kind==='hear'?source==='host'&&data.text:row?.from==='You'&&(row.instruction||row.text)
        if(words)for(const [key,more] of Object.entries(hostNamed(s,n,words))){
          const id=q=>q.id||q,has=new Set((c[key]||[]).map(id))
          const fresh=more.filter(q=>!has.has(id(q))&&has.add(id(q)))
          if(fresh.length)c[key]=[...(c[key]||[]),...fresh]
          if(key==='small'&&fresh.length)c.namedUnseen=fresh
        }
      }
      const privateOwner=c.private&&source==='host'
      if(privateOwner){
        if(Array.isArray(c.queue))c.queue=queued(n,true)
        if(c.doing&&streamRow(root(m.doing)))c.doing=catalog[m.doing.kind].label
        const fromStage=text=>/^\d{1,2}:\d{2}(?::\d{2})? On the public stage, for /.test(text)
        for(const key of ['story','lastMinutes','today'])c[key]=c[key]?.filter(text=>!fromStage(text))
        c.archive=c.archive?.filter(row=>!fromStage(row.text))
      }
      if(kind==='choose'||kind==='act'){
        c.orderChangesAllowed=!ownerOutstanding(n)||!orderChangeSpent.has(m)
        c.orderRows=[...m.orders.filter(row=>row.must),...m.tasks.filter(row=>row.status==='active'||ripe(row))]
          .filter(row=>(c.private||!row.secret)&&(!privateOwner||!streamRow(row))).slice(0,12)
          .map(row=>({id:String(row.id),text:row.wish||row.text,status:row.status||'waiting',...orderSource(row)}))
      }
      if(orderFeedback.has(m))c.orderFeedback=orderFeedback.get(m)
      if(!c.private){
        notesShown=[...voiceNotes[n]||[]]
        const now=speechFacts(n)
        if(now)c.speechFacts=now
        // The turn can act. Words come with a later one, when the room can hear them.
        if(freeTalk&&!spokenTurns.has(kind)&&talkWait(n,SOON))c.muted=true
      }
      if(kind==='hear'&&t.item)c.item=t.item.id
      if(t.must&&source==='viewer')c.streamOrder=true
      if(hostFiles&&model()?.provider!=='vast'&&(kind==='hear'?source==='host'&&!t.viewer&&!!t.item:['act','code'].includes(kind)&&mayRead(n,work))){
        const top=root(work),open=hostFiles.facts(n,top?.filed),page=top?.filed&&hostFiles.page(n,top)
        if(open)c.hostFiles=open
        if(page)c.hostText=page
      }
      if(t.blind){delete c.image;c.eyeLine='No current eye picture is available. Do not claim to see the scene or guess visual details.'}
      if(computer?.linux)c.linux=computer.linux
      if(linux){
        for(const key of ['app','typed','monitor','program','file','files','chips','image','done','feedback'])delete c[key]
        if(computer.image)c.image=computer.image
      }
      if(c.private&&m.privateHistoryUncertain){
        c.past=m.past||'';c.long=m.long||[];c.pages=m.pages||{};c.today=m.today||[];c.story=(Array.isArray(m.story)?m.story:[]).map(row=>String(row||''))
        c.lastMinutes=c.story.filter((row,i)=>Number.isFinite(m.rowTimes?.[i])&&s.time-m.rowTimes[i]<=900&&!/^— .+ —$/.test(row))
      }
      if(['hear','act','asked','choose','code'].includes(kind)){
        const {image:_,...plain}=c;noteLoad(m,JSON.stringify(plain).length)
        watch(n,true)  // A result may have landed since the last look.
        const advice=c.atWork?null:adviceFor(m);if(advice)c.advice=advice
        const deep=deepThoughts.progress(n);if(deep)c.deepState=deep
      }
      const recall=mind?await recallFor(n,c,kind,work,visibleTargets,back=>{checkpointShown=back}):null  // Without task memory the turn starts at once, as before.
      if(stamp!==epoch[n]||!valid())throw Error('Superseded decision')
      if(recall)c.recall=recall
      // An order of the host has its turns for itself, unless he speaks of a project.
      const plans=m.projects&&(kind==='choose'||kind==='act'&&work&&!root(work).must||kind==='hear'&&/project/i.test(c.text||''))&&projectLine(m)
      if(plans)c.ownProjects=plans
      const notice=thoughtNotices.get(n)?.shift()
      if(notice)c.longThought=notice
      if(!thoughtNotices.get(n)?.length)thoughtNotices.delete(n)
      if(m.longThoughts?.length)c.hasLongThoughts=true
      if(thread?.thoughtRecall)c.thoughtRecall=thread.thoughtRecall
      if(model()?.sees===false||m.vision===false)c.eyeLine=eyeText(s,n)
      if(m.archiveRecall?.length)delete m.archiveRecall
      if(c.private&&m.privateArchiveRecall?.length){c.archive=[...m.privateArchiveRecall,...(c.archive||[])].slice(0,5);delete m.privateArchiveRecall}
      if(kind==='togetherReview')c.vision=m.vision!==false
      if(thread?.considered)c.considered=true
      if(thread?.unfinished)c.unfinished=thread.unfinished
      if(['hear','act','choose'].includes(kind)){
        if(eyesOpen(s,n))c.phone=phoneContext(s,n)
        c.available=possible(s,n)
        c.targetsByActivity=targetsByActivity(s,n);c.activityNames=named;c.explicitPause=true;c.drawNote=drawSurfaceText(s,n)
      }
      if(kind==='choose'&&m.mood)c.needs=Object.entries(m.mood).map(([key,v])=>key+' '+Math.round(v)).join(', ')
      if(work&&!c.private){
        if(work.with)c.sharedProject=true
        c.nextStep=work.nextStep||m.nextStep||''
        if(work.barCount)c.barCount=work.barCount
        if(!c.book)c.book=m.book.filter(q=>!q.secret).map(q=>q.text)
      }
      if(['hear','act','choose','look','line','reply','asked'].includes(kind)){
        c.record=bodyRecord(s,n,c.private);c.nextStep=work?.nextStep??m.nextStep??''
        if(m.talkNotes?.length)c.talkNotes=reminders(m)
      }
      if(kind==='line'){
        // The last speaker's words are already in the transcript. Retain
        // earlier shared events instead of teaching the model to echo lines.
        c.story=c.story.filter(row=>!/^\d{1,2}:\d{2}(?::\d{2})? .{1,16} said: “/.test(row))
      }
      if(!c.private)c.story=c.story.filter(line=>!/^\d{1,2}:\d{2}(?::\d{2})? (?:Your host told only you, private|You answered your host, private):/.test(line))
      // Passive sound reports in the story must not bypass selective hearing.
      if(att.focus||m.hearing===false){
        const reports=(m.heard||[]).filter(q=>s.time-q.at<30).map(q=>q.what)
        c.story=c.story.filter(line=>!reports.some(text=>line.endsWith(text)))
      }
      const workImage=['stroke','sky','code','moves'].includes(kind)||kind==='look'&&work?.show||kind==='site'&&!!c.image
      const visible=expiries<eyeLimit&&eyesOpen(s,n)&&model()?.sees!==false
      const change=thread?.recheck||0
      const lines=mode==='both'||mode==='list'||change?before.lines.filter(row=>kind!=='hear'||!row.endsWith('Your host addressed you.')):[]
      // Focus suppresses peripheral detail. The explicit interruption list
      // and any failed precondition still reach the resident.
      const motion={lines:att.focus?[]:lines,during:!!prior,recheck:!!change}
      // A thing or a person in focus is the centre of the picture. Only a focus on a
      // sound, the body or a thought goes without one, and they are told so.
      const inward=!!att.focus&&!/^(thing|person):/.test(att.focus)
      let eyeCapturedAt
      const roomLook=!t.blind&&sampleEyes&&!linux&&mode!=='list'&&!inward&&(m.fixation?.requested||!workImage&&privateRoomView.has(kind)&&(kind!=='site'||data.turn))
      if(!visible||inward&&!workImage)delete c.image
      else if(roomLook){
        const request=eyeRequest(s,n),validLook=memory.guard(n)
        const current=()=>{
          if(stamp!==epoch[n]||!valid()||generation!==model()?.generation)throw Error('Superseded decision')
          return ready()
        }
        const canSee=()=>validLook()&&model()?.sees!==false
        const series=!expiries&&request?.view==='wide'&&!m.fixation?.requested&&mode!=='off'&&memory.has(n)
        const view=series?await memory.recent(n):null
        if(!current())return postponed
        let image=view?.image
        eyeCapturedAt=view?.capturedAt
        // Decoding may outlive the last sample. Retry once with the original
        // lens, only while the same resident, camera and route still own it.
        if(!image&&request&&canSee()){
          eyeCapturedAt=Date.now()
          try{
            image=eyes?.(n,request.scope,request,true)
            if(image?.then)image=await image
          }catch{image=undefined}
          if(!current())return postponed
        }
        if(!canSee())image=undefined
        if(image&&m.fixation?.requested){delete m.fixation.requested;m.fixation.view='wide'}
        if(image)motion.legend=view?.image?view.legend:legend(request.view)
        c.image=image||undefined
      }
      else if(!t.blind&&!sampleEyes&&!linux&&mode!=='list'&&(m.fixation?.requested||!workImage&&roomView.has(kind)&&(kind!=='site'||data.turn)&&
        (kind==='look'||crew().length<=4))){
        const request=eyeRequest(s,n),sheet=mode==='sheet'&&request?.view==='wide'&&!att.focus
        observationAt=Date.now()
        let image=request&&eyes?.(n,request.scope,sheet?undefined:request,true)||undefined
        if(image?.then){
          image=await image||undefined
          if(stamp!==epoch[n]||!valid())throw Error('Superseded decision')
          if(!ready())return postponed
          if(!eyesOpen(s,n)||!model()?.sees)image=undefined
        }
        if(m.fixation?.requested){delete m.fixation.requested;m.fixation.view='wide'}
        if(image&&!sheet)motion.legend=legend(request.view)
        if(!sheet)c.image=image
        else if(image&&memory.has(n)){
          const view=await memory.view(n,image,prior?.at)
          if(stamp!==epoch[n]||!valid())throw Error('Superseded decision')
          if(!ready())return postponed
          if(m.vision!==false&&model()?.sees!==false){
            c.image=view.image
            if(view.legend)motion.legend=view.legend
          }
        }else{memory.keep(n,image);c.image=image}
      }
      // A lost camera changes the facts even if the question was already being assembled.
      if(!!c.self.eyesUnavailable!==eyesUnavailable(s))return job()
      if(!eyesOpen(s,n)||expiries>=eyeLimit){delete c.image;delete c.phone}
      else if(model()?.sees===false)delete c.image
      if(kind==='stroke'){
        // A saved page has no camera deadline. A live study starts aging
        // when requested, including the time spent waiting for its pixels.
        delete c.referenceAt
        if(!c.image||c.image!==data.image)delete c.reference
        else if(c.reference&&Number.isSafeInteger(data.referenceAt)){
          c.liveReference=true
          eyeCapturedAt=data.referenceAt
        }
      }
      if((roomLook||expiries)&&!c.image&&model()?.sees&&m.vision!==false)
        c.eyeLine='No current eye picture is available. Do not claim to see the scene or guess visual details.'
      if(motion.lines.length||motion.legend||change)c.motion=motion
      // Recall from the resident's own book, using the selected focus and
      // project. No peripheral event changes the focus or the current plan.
      if(c.book?.length){
        const focus=att.targets.find(q=>q.id===att.focus)?.label
        if(!c.private)c.book=m.book.filter(r=>!r.secret).map(r=>r.text)
        c.book=recallNotes({...c,topic:[c.topic,focus,att.detail?.[0],c.nextStep].filter(Boolean).join(' ')},model()?.room||4096,!!focus||!!work)
      }
      if(kind==='choose'&&c.crew>4){
        const p=s.people[n],host=s.people.You
        c.distant=(!host||host.away||dist(host,p)>16)&&!others(s,n).some(k=>!s.people[k].away&&dist(s.people[k],p)<12)
        if(c.distant){
          c.book=c.book?.slice(-1);c.story=c.story.slice(-2);c.past=c.past.slice(-240)
          c.attention={...att,fringe:att.fringe.slice(0,1)}
        }
      }
      const first=raw=>{
        const packet=pcs.clean(n,raw)
        if(packet?.piece){
          if(!stream||complete||stamp!==epoch[n]||!valid()||!ready()||demo()||c.private)return
          const now=events.since(n,started)
          if(!now.important&&!now.stale({}))stream.take(packet)
          return
        }
        const words=typeof packet==='string'?packet:packet?.text
        if(complete||opening||stamp!==epoch[n]||!valid()||!ready()||demo()||c.private||c.muted||c.must||
          !['reply','line','answer','hear'].includes(kind)||typeof words!=='string'||!words)return
        const now=events.since(n,started)
        if(now.important||now.stale({}))return
        // This may become a sentence they already said. The whole answer decides.
        if(repeated(n,discreet(s,plain_(words)),{turn:spokenTurn()},true))return
        opening=words
        const room=kind==='line'&&roomFor(s,n)
        if(room)part={id:room.id,part:++s.serial}
        tell(n,words,t.viewer,{talk:part,express:packet.express,tone:packet.tone,unknown:packet.unknown,turn:spokenTurn()})
      }
      began=monotonic();askedAt=voiceTime
      try{
        if(generation!==model()?.generation)throw Error('The model changed during this decision.')
        observationAt=eyeCapturedAt||observationAt||Date.now();observationKind=c.image?'saw':'noticed'
        const answer=await think(n,kind,c,first,generation,eyeCapturedAt)
        counted(n,kind,c,(monotonic()-began)*1000)
        if(kind==='line'||kind==='asked')answerSeconds[n]=mix(answerSeconds[n],monotonic()-began)
        const linuxBatch=kind==='code'&&answer?.do==='linux'
        const result=pcs.clean(n,linuxBatch?{...answer,do:'pc'}:answer,kind==='code'&&!!computer?.linux)
        if(linuxBatch)result.do='linux'
        return result
      }catch(error){
        if(notice&&generation===model()?.generation&&stamp===epoch[n]){const q=thoughtNotices.get(n)||[];q.unshift(notice);thoughtNotices.set(n,q.slice(0,6))}
        if(kind==='stroke'&&c.liveReference&&error.message==='Eye picture expired before inference.'){
          // Keep the drawing, discard the expired view. The artist can ask for another.
          delete data.reference
          return await job()
        }
        if(hearing&&c.image&&expiries<eyeLimit&&error.message==='Eye picture expired before inference.'){
          const current=()=>stamp===epoch[n]&&valid()&&ready()&&generation===model()?.generation
          if(!current())return postponed
          // A fresh frame can itself age out in a busy queue. For a request about
          // the current view allow up to five captures, never five uses of one frame.
          // Immediate refusals and other orders keep the two-attempt fallback.
          expiries++
          if(expiries===2&&monotonic()-began>=1&&asksForView(data.text))eyeLimit=5
          if(expiries<eyeLimit){
            if(thinking[n])thinking[n].retrying=true
            t.item.interrupted=true
            await waitForSlot?.()
          }
          if(!current())return postponed
          return await job()
        }
        throw error
      }finally{complete=true}
    }
    const end=(reason,error)=>{
      if(error&&kind==='line'&&work&&roomFor(s,n)){
        work.pending=false
        ;(work.log??=[]).push('Turn interrupted. '+reason)
        passFloor(roomFor(s,n),n,{say:opening},s.time)
        return
      }
      if(error&&stream?.started){
        work.pending=false
        work.log.push('Stream stopped. Check what already reached the room. '+reason)
        return
      }
      if(work){if(abandon(n,work,reason,error,thread))return}
      else t.end?.(reason,error)
      if(work||kind==='choose'){
        const delay=decisionRest(n,kind,reason,error)
        rest[n]=Math.max(rest[n]||0,s.time+delay)
      }
    }
    background(n,kind,job,r=>{
      if(!valid())return
      if(r===postponed||!ready()||demo()||generation!==model()?.generation){
        if(work)work.pending=false
        else if(!t.item&&!t.original?.sharedOrder&&!contact)(waiting[n]??=[]).push(t)
        return
      }
      if(!r||typeof r!=='object'||Array.isArray(r))throw Error('Invalid decision')
      if(kind==='code'&&r.steps?.some?.(isHostStep)){
        if(mayRead(n,work)){sealFiles(n,work);channel=n;c.private=true}
        else r={do:'pc',steps:[{op:'error',why:'Only an order of your host can open his files.'}]}
      }
      const filed=!!root(work)?.filed
      if(filed)r=narrow(kind,r)
      if(kind==='hear'&&data.orderObstacle&&(r.kind!=='cannot'||!plain_(r.reply)||r.steps?.length||r.together||r.timed||r.mode))throw Error('Invalid decision')
      if((kind==='choose'||kind==='act')&&Object.hasOwn(r,'orderChange')){
        answered()
        if(work)work.pending=false
        if(ownerOutstanding(n)){
          if(orderChangeSpent.has(m)){orderFeedback.set(m,'Use the next decision for the owner’s work.');return}
          orderChangeSpent.add(m)
        }
        orderFeedback.set(m,residentOrderChange(n,r.orderChange,c.private))
        return
      }
      if(c.orderFeedback)orderFeedback.delete(m)
      if(typeof r.see==='string')rememberPerception(m,observationKind,r.see,observationAt)
      if(!r.problem){
        decisionMade(m,kind)
        if(work){const top=root(work),row=m.tasks.find(q=>q.id===top.row);top.lost=top.eye=top.bad=top.void=0;if(row)delete row.why}
      }
      const longRequest=r.deepThink||(r.think&&typeof r.think==='object'?r.think:null)
      delete r.deepThink
      if(r.think&&typeof r.think==='object')delete r.think
      if(longRequest)deepThoughts.submit(n,longRequest)
      if(kind==='togetherReply'){t.answer(r.mine,monotonic()-began);return}
      if(kind==='togetherReview')return
      if(r.together){
        answered()
        const issue=c.private?'An invitation requires the Room channel.':together.propose(n,r.together,monotonic()-began)
        if(issue)live(s,n,issue)
        if(work)work.pending=false
        if(kind==='choose')hold[n]=s.time+1
        return
      }
      if(r.timed){
        answered()
        const {words,...timing}=r.timed
        const issue=channel!=='Room'?'Timed speech requires the Room channel.':together.schedule(n,{do:'say',text:words,...r.timed},timing,{priority:source==='host'&&!!t.must})
        if(issue)live(s,n,issue)
        if(work)work.pending=false
        if(kind==='choose')hold[n]=s.time+1
        return
      }
      const mode=r.mode||(Object.keys(r).length?'':'pass')
      if(mode&&!['pass','decline','help','think','attend','later','pause','recall'].includes(mode))throw Error('Unknown choice')
      // No speech, cues, edits or work from a superseded observation. Rebuild
      // the original question from current facts, keeping its actual sender.
      const messageOnly=['remark','answer','reply'].includes(kind)||kind==='hear'&&['talk','no','cannot'].includes(r.kind)
      const acts=r.say||r.reply||r.express?.length||!mode&&!messageOnly&&r.kind!=='stop'
      if(acts&&!t.quick){
        const now=events.since(n,started)
        // Something new is worth one more look. After that the answer counts, as long as what it needs is
        // still there: in a lively room something always happens, and nobody may think for ever.
        let reason=now.stale(r)||(now.important&&!thread?.recheck?now.critical||'An important event occurred during this decision.':'')
        // The next order waits in the line. It does not make the answer to this one stale.
        if(kind==='hear'&&t.must&&t.item&&/host addressed you/i.test(reason))reason=''
        if(reason){
          // An audible sentence cannot be undone or replayed on a retry.
          if(opening||stream?.started)return end(reason,true)
          const recheck=(thread?.recheck||0)+1
          if(recheck>2)throw Error(reason+' Nothing was carried out.')
          const retry={kind,at:s.time,due:s.time,recheck,feedback:reason,plan:c.plan,help:c.help,considered:c.considered,item:t.item?.id}
          if(work){
            work.pending=false;work.revisit=retry
            if(s.plot?.asking===n)delete s.plot.asking
          }else if(contact)contact.revisit=retry
          else{
            const next={...retry,channel,source,must:!!t.must,viewer:t.viewer,data:t.original||data}
            if(hearing)m.pending.push({...next,id:thread?.id??++s.serial,given:t.item.given})
            else (waiting[n]??=[]).push({retry:next,valid})
          }
          return
        }
        // Plans can wait for another task or for the preceding step. Only
        // the first step depends on the original pose and hand contents.
        let repositioned=false,usedHands=false
        for(const step of r.steps||[]){
          guards.set(step,{started,repositioned,usedHands})
          if(!repositioned&&step.do==='walk')step.startPose=events.pose(started)??null
          if(!['say','ask','wait','look','write','remember'].includes(step.do))repositioned=true
          if(['take','give','throw','put on','put in chest','take from chest','drop','eat','start','use'].includes(step.do))usedHands=true
        }
      }
      answered()
      if(!mode&&kind==='stroke')checkMarks(r,n,s.minds[n].sketchbook?.brushes)
      if(!mode)stream?.finish(r)
      const unkept=[]
      const issues=applyAttention(s,n,r.edits||[],c.attention,enqueue,told=>unkept.push(told))
      // A timing without a person or a clock time has nothing to wait for. They hear what became of it.
      const loose=(r.steps||[]).filter(q=>q.untimed).map(q=>{const t=q.untimed;delete q.untimed;return t})
      if(loose.length){
        const told='The timing “'+plain_(loose[0]).slice(0,60)+'” names no person and no clock time, so your steps go in order without waiting.'
        if(work)(work.log??=[]).push(told);else issues.push(told)
      }
      if(r.cut){
        const receipt='Received '+r.cut.count+' complete '+r.cut.field+'. The rest was cut.'+
          (r.problem?' Nothing submitted. '+r.problem:' Check the results before continuing.')
        live(s,n,receipt)
        if(work)(work.log??=[]).push(receipt)
        if(work?.make)s.grid.makes.find(q=>q.id===work.make)?.log.push(receipt)
        if(work?.kind==='build'&&s.plot?.log)s.plot.log.push(receipt)
        c.feedback=receipt
      }
      if(r.problem&&!r.cut){
        if(mode==='pass')throw Error(r.problem)
        issues.push(r.problem)
        if(work)(work.log??=[]).push(r.problem)
      }
      if(issues.length)m.error=issues.join(' ')
      // A full note page is no problem of the Egg. Only its owner hears that the note was not kept.
      if(unkept.length){if(work)(work.log??=[]).push(...unkept);else m.notice=unkept.join(' ')}
      if(!c.private&&typeof r.nextStep==='string'){
        m.nextStep=r.nextStep.slice(0,160)
        if(work)work.nextStep=m.nextStep
      }
      if(!c.private&&work&&r.lesson)remember(n,r.lesson)
      const top=work&&root(work),active=top&&m.tasks.find(q=>q.id===top.row)
      if((mode==='pause'||mode==='later')&&(active||top)?.must&&(ownerRow(active||top)||streamRow(active||top))){
        work.pending=false
        delete work.revisit
        orderFeedback.set(m,protectedOrder(active||top)+' Use the next decision to work on it.')
        return
      }
      if(mode==='pause'&&work&&!work.with&&!c.private){
        work.pending=false
        if(active&&!residentControls(active)){
          orderFeedback.set(m,protectedOrder(active))
          return
        }
        suspend(n)
        const row=m.tasks.find(q=>q.state===work)
        if(row){row.manual=true;row.result='Paused by '+n;row.voluntary=true}
      }else if(mode&&t.original?.sharedOrder)end(mode)
      else if(mode&&mode!=='pass'&&mode!=='decline'&&mode!=='pause'){
        // Later about a conversation can be long. A body that stands by for its own next step is asked again sooner.
        const most=work||kind==='choose'?Math.min(1800,120*Math.max(1,pace(s))):1800
        const delay=mode==='later'?Math.max(0,Math.min(most,Number(r.seconds)||0)):0
        const revisit={kind,at:s.time,due:s.time+delay,plan:mode==='think'?plain_(r.text):c.plan,
          help:mode==='help'?plain_(r.text):undefined,feedback:r.cut?c.feedback:m.error||m.notice||c.feedback,unfinished:r.unfinished}
        if(mode==='recall')revisit.thoughtRecall=thoughtRecall(n)||'You have no longer thoughts saved.'
        // A note about a picture is not the picture. They hear what that turn did and did not do.
        if(work&&mode==='attend'&&!r.cut&&!m.error&&unmade[kind]){
          const noteOnly=!unkept.length&&!r.say&&!r.express?.length&&r.edits?.some(e=>e.note)
          revisit.feedback=[...unkept,(noteOnly?'Only your private words were saved in that turn. ':'')+unmade[kind]].join(' ')
        }
        if(work){
          revisit.considered=true
          const room=kind==='line'&&roomFor(s,n)
          if(room&&(r.say||room.members.length>2&&mode==='later')){
            revisit.yielded=true
            passFloor(room,n,r,s.time)
            r.talk={id:room.id,to:room.to,keep:r.keep}
          }
          work.pending=false;work.revisit=revisit;work.plan=revisit.plan
          if(s.plot?.asking===n)delete s.plot.asking
        }else if(contact){
          // liveContactAsk needs the same object. Keep the next turn on the
          // invitation so both expire together when the movement ends.
          if(r.say)contact.said=r.say.slice(0,200)
          contact.revisit={...revisit,considered:true,due:Math.max(revisit.due,s.time+1)}
        }else{
          if(m.pending.length>=4&&!t.item?.must)throw Error('Four questions are already pending.')
          const {image,motion,...original}=t.original||data
          // Speech is never read as a yes or a no. They hear that the invitation is still
          // open. After three remarks without an answer it closes and binds nobody.
          if(kind==='asked'&&r.say){original.said=r.say.slice(0,200);original.spoken=(original.spoken||0)+1}
          if(original.spoken>2)end('words')
          else{
            if(t.item&&delay>1)t.item.why='they chose to come back to it later'
            m.pending.push({...revisit,considered:true,id:thread?.id||++s.serial,source,from:original.from||t.viewer||(source==='host'?'You':n),item:t.item?.id,
              ...(t.item?orderSource(t.item):{}),
              channel,must:!!t.must,viewer:t.viewer,data:original})
          }
        }
      }else if(kind==='line'&&mode==='pass')t.use?.(r,c)
      else if(mode)end(mode)
      else{
        const ordered=t.use?.(r,c)
        if(mind&&(kind==='hear'||kind==='act'))trackReuse(m,kind==='hear'&&ordered||active||top||ordered,c.recall?.skills?.[0]?.uses===0&&!c.recall.skills[0].told?null:c.recall?.skills?.[0],r.steps)
        if(r.forget)forgetReuse(m,r.forget,s.time)  // This turn was offered the sequence before it was told to forget.
        if(work&&source==='host'&&!r.problem)orderChangeSpent.delete(m)
      }
      let words=kind==='hear'&&!mode?r.reply:r.say
      const aside=kind==='act'&&soloTasks.has(work)&&work===m.doing&&!work.row&&!work.under&&
        !work.host&&!work.secret&&!work.ask&&!work.with&&!work.from&&!work.must&&
        channel==='Room'&&source==='self'&&!t.viewer&&!thread&&!mode&&!opening&&!demo()&&
        !roomFor(s,n)&&!s.plot?.asking&&!together.needsWords(n)&&!r.talk&&!r.tone?.length&&
        !r.express?.some(q=>q.at!=='start')&&!others(s,n).some(k=>connected(s,n,k))&&
        r.steps?.length&&r.steps.every(step=>!step.timing&&['turn','walk'].includes(step.do))&&
        typeof words==='string'&&words===plain_(words)&&words.length>=40
      // Consume only the identical, adjacent aside. Preserve the checked steps
      // and expression cues. Record speech only when it actually goes to chat.
      if(aside&&previousAside?.work===work&&previousAside.row===s.chat.at(-1)&&
         previousAside.row.text===words&&previousAside.epoch===epoch[n]&&previousAside.generation===generation)
        words=''
      if(work)voicedAtWork(work,filed&&words?'an answer for your host alone':words,r)
      if(opening){
        if(!words?.startsWith(opening)){m.error='The final speech differed from the opening. Only the opening was sent.';return}
        words=words.slice(opening.length).trimStart()
        if(part)address(s,part,r.talk?.to,words?undefined:r.talk?.keep)
        if(!words)return
        if(r.continuation){
          r={...r,express:r.continuation.express,tone:r.continuation.tone,unknown:r.continuation.unknown}
        }else{
          const count=opening.split(/\s+/).filter(t=>/[\p{L}\p{N}]/u.test(t)).length
          const offset=q=>Number.isInteger(q.at)?{...q,at:Math.max(1,q.at-count)}:q
          if(r.express)r.express=r.express.map(offset)
          if(Array.isArray(r.tone))r.tone=r.tone.map(offset)
        }
      }
      if(filed)deliverFile(n,words)
      else deliver(n,channel,words,{...r,turn:{...spokenTurn(),rest:!!opening}},t.viewer)
      if(aside){
        const row=s.chat.at(-1)
        if(row?.channel==='Room'&&row.from===n&&row.text===r.say)
          lastAside.set(m,{work,row,epoch:epoch[n],generation})
      }
    },e=>{if(valid()){if(kind==='togetherReply')t.answer(undefined,monotonic()-began);else end(e.message,true)}},kind==='asked'?t.original:undefined,
      {rank:hearing?0:t.source==='host'?1:2,seq:t.item?.seq,item:t.item,private:channel!=='Room',secretOrder:!!root(work)?.must&&!!root(work)?.secret,still:valid})
  }
  // Words spoken during work are a result of the order they belong to, like any step.
  // Its next question lists them. Nobody answers twice for lack of that line, and no
  // order closes unanswered without its owner having seen that nothing was said.
  function voicedAtWork(a,words,by){
    const task=root(a),text=plain_(words)
    if(text){
      task.voiced=(task.voiced||0)+1;task.voicedLast=text
      if(task.kind==='task')task.log=[...task.log||[],'- said: “'+text+'”'].slice(-40)
    }else if(by?.express?.length&&task.kind==='task'){
      task.log=[...task.log||[],'- answered with face or hands, without words'].slice(-40)
    }
  }
  // Re-open a question once, with a fresh scene. A choice to keep thinking
  // is not a completed work turn. The saved state contains only plain data.
  function resumeQuestion(n,t){
    const d=t.data
    if(t.kind==='hear'){
      let item=s.minds[n].orders.find(q=>q.id===t.item)
      // An open question of an older save has no entry in the list yet.
      if(!item&&!t.item)item=entry(n,{text:d.text,to:d.to,channel:t.channel,must:t.must,wish:d.wish,viewer:t.viewer,state:'asked',
        ...(t.viewer?streamSource(t.viewer):t.sourceKind?orderSource(t):t.must?ownerSource:orderSource({})),...(t.given!=null?{given:t.given}:{})})
      if(!item)return
      if(!eligibleHearing(n,item)){item.state='waiting';item.due=s.time;return}
      if(ownerRow(item)&&hostStop(n,d.text)){
        settle(n,item)
        if(!newer(s.minds[n],item.given))return stop(n)
        const m=s.minds[n]
        if(m.tasks.some(row=>row.status==='active'&&row.given<item.given))cancel(n)
        for(const row of m.tasks)if(ripe(row)&&row.given<item.given)closeRow(n,row.id,'stopped','Stopped')
        m.orders=m.orders.filter(q=>q.given>item.given)
        m.pending=m.pending.filter(q=>!hostOrder(q)||orderAge(m,q)>item.given)
        return
      }
      return hear(n,t.channel,d.text,d.to,{...t,item})
    }
    if(t.kind==='asked')return asked(n,d,t)
    if(t.kind==='choose')return choose(n,t)
    if(t.kind==='look'&&d.resting)return notice(n,d,t)
    offer(n,t.kind,d,null,{channel:t.channel,source:t.source,viewer:t.viewer,thread:t})
  }

  // Requests from the host or the audience wait here in priority order.
  function audienceEffect(r){
    if(r.kind==='weather'){
      const w=weatherFor(r.idea||'')
      s.sky.weather=w;s.sky.until=s.time+240
      record(s,null,'weather',(r.user||'Chat')+' changed the weather: '+w)
    }else if(r.lines)for(const [key,target,count] of r.lines)crowd(s,key,r.cmd+' '+target,count)
    else crowd(s,r.user,r.idea)
  }
  // Held cheers and game votes share one row each. They never take the place of a real request.
  function holdCrowd(r){
    const {cmd,target}=crowdLine(s,r.idea)||{},user=String(r.user||'').slice(0,56)
    if(!cmd||!user)return null
    let row=s.requests.find(q=>q.lines&&q.cmd===cmd)
    if(!row)s.requests.push(row={id:++s.serial,kind:'arena',cmd,user:user.slice(0,40),who:null,weight:0,at:s.time,status:'held',lines:[]})
    else if(row.user!==user.slice(0,40))row.user=null
    // A cheer counts for its name. A vote counts once for each viewer, the latest one.
    const key=cmd==='!cheer'?target:user,line=row.lines.find(q=>q[0]===key)
    if(line){line[1]=target;if(cmd==='!cheer')line[2]=Math.min(cheerLimit,line[2]+1)}
    else if(row.lines.length<256)row.lines.push([key,target,1])
    describeCrowd(row)
    changed()
    return row
  }
  const immediate=r=>r.kind==='weather'||r.kind==='arena'
  const ownFirst=(a,b)=>Number(!!b.own)-Number(!!a.own)
  const priority=(a,b)=>ownFirst(a,b)||b.weight-a.weight||a.at-b.at
  const retained=r=>r.status==='held'&&(r.retained||!s.settings.approve)
  function request(r){
    const held=s.settings.approve&&!r.host
    if(immediate(r)&&!held){audienceEffect(r);changed();return null}
    if(held&&r.kind==='arena')return holdCrowd(r)
    const kind=r.kind,row={id:++s.serial,kind,idea:String(r.idea||'').slice(0,120),user:String(r.user||'').slice(0,40)||null,
      who:s.minds[r.who]?r.who:null,weight:Math.max(0,Math.min(100,Number(r.weight)||0)),at:s.time,status:held?'held':'waiting'}
    // Marks for work that was promised before: whose it is, how often it failed, and the build it belongs to.
    for(const k of ['own','secret','tries','credited','plot'])if(r.host&&r[k])row[k]=r[k]
    if(kind!=='ask'&&!catalog[kind]&&!immediate(row))throw Error('Unknown request')
    s.requests.push(row)
    // A rush of new requests must not discard ones already held for the owner. His own rows and the shared crowd rows are not counted.
    const counted=q=>!q.own&&!q.lines
    if(s.requests.filter(counted).length>40){
      let room=40
      s.requests=s.requests.sort((a,b)=>ownFirst(a,b)||Number(!!retained(b))-Number(!!retained(a))||priority(a,b)).filter(q=>!counted(q)||room-->0)
    }
    changed()
    return row
  }
  const queue=()=>s.requests.filter(r=>r.status==='waiting').sort(priority)
  const drop=id=>{s.requests=s.requests.filter(r=>r.id!==id);changed()}
  function keepHeld(){for(const r of s.requests)if(r.status==='held')r.retained=true}
  function approve(id){
    const row=s.requests.find(r=>r.id===id)
    if(!row)return
    if(immediate(row)){audienceEffect(row);drop(id)}
    else{row.status='waiting';delete row.retained;changed()}
  }
  // One station holds one resident, and one building goes up at a time.
  const users=(n,kind)=>others(s,n).filter(k=>s.minds[k].doing?.kind===kind)
  const joining=n=>!!s.plot||users(n,'build').some(k=>!s.minds[k].doing.cheered)
  const clash=(n,kind,idea)=>kind==='build'?!!idea&&joining(n):kind==='draw'?users(n,'draw').length>1:['hoops','stargaze'].includes(kind)?users(n,kind).length>0:kind==='garden'&&users(n,kind).length>1
  // The first request this resident could start right now.
  function upcoming(n){
    if(!s.requests.length)return null
    if(s.requests.some(r=>r.plot&&r.plot!==s.plot?.at))s.requests=s.requests.filter(r=>!r.plot||r.plot===s.plot?.at)
    const can=possible(s,n)
    return queue().find(r=>r.kind!=='ask'&&(!r.who||r.who===n)&&!clash(n,r.kind,r.idea)
      &&(can.includes(r.kind)||['emote','snack','stargaze','gallery','stretch','lights','nap','write','garden','task','site','invent','football'].includes(r.kind))&&(r.kind!=='build'||!s.plot||r.plot))||null
  }
  function take(n){
    // Orders come first, then promises to others, then the audience.
    // Between two spoken sentences larger work does not pull the body away again. It goes on when he is silent.
    const list=s.minds[n].tasks.filter(r=>!(r.state&&!r.quick&&quick.holds(n,r))),available=r=>ripe(r)&&runnable(r)&&can(n,r)
    const job=list.find(r=>ownerRow(r)&&available(r))||(!ownerOutstanding(n)&&
      (list.find(r=>r.must&&available(r))||list.find(r=>r.from&&available(r))))
    if(job&&!demo())return {row:job}
    if(!demo())return null
    const row=upcoming(n)
    if(row){
      drop(row.id)
      return demoGoal(row.kind,row.idea,{ask:row.user,request:row.id,host:row.own,secret:row.secret,tries:row.tries,credited:row.credited,
        ...(row.own?ownerSource:streamSource(row.user))})
    }
    // A new building is wanted, so somebody has to finish the one on the rug.
    if(demo()&&s.plot&&!users(n,'build').length&&(queue().some(r=>r.kind==='build'&&(!r.who||r.who===n))||s.minds[n].tasks.some(r=>ripe(r)&&r.goal?.kind==='build')))return goalFor('build')
    return null
  }
  // What viewers wish for. The resident reads it and decides.
  const wishEmote=r=>r?.kind==='emote'&&emotes.includes(r.idea)
  const wishes=n=>demo()?[]:queue().filter(r=>r.kind!=='ask'&&!r.own&&(!r.who||r.who===n)&&!r.no?.includes(n)&&
    (r.kind!=='emote'||wishEmote(r))&&!clash(n,r.kind,r.idea)).slice(0,3)
  // Promised work goes back in line instead of being forgotten.
  function again(n,a,failed){
    if(!a||a.under||a.row||a.guest||!a.host&&!a.ask||a.finished||a.cheered||a.left||a.kind==='music'&&(a.step||a.then))return
    const tries=(a.tries||0)+(failed?1:0)
    if(tries>2)return void express(n,'gaveUp',{what:a.secret?'':a.idea,why:s.minds[n].lastFail},a.ask)
    const plot=a.kind==='build'&&a.on&&a.on===s.plot?.at?a.on:null
    request({kind:a.kind,idea:plot?'':a.idea,user:a.ask,who:n,weight:a.host?100:60,host:true,own:!!a.host,secret:a.secret,tries,credited:true,plot})
  }
  function answer(){
    if(s.time<(hold.ask||0)||!demo()&&!ready())return
    const available=n=>s.people[n]&&!s.people[n].away&&!s.people[n].asleep&&!thinking[n]&&!engaged(n)&&!ownerOutstanding(n)
    // A question for somebody who is busy with the owner's order waits. It does not hold up the questions behind it.
    let row,n
    for(const r of queue()){
      if(r.kind!=='ask')continue
      n=r.who?(available(r.who)?r.who:null):crew().find(available)
      if(n){row=r;break}
    }
    if(!row)return
    drop(row.id);hold.ask=s.time+4
    const known=viewerFacts(s,row.user);meetViewer(s,row.user,'asked',row.idea)
    record(s,n,'ask',row.user+' asks: '+row.idea)
    if(demo())tell(n,canned(n,'unsure',{ask:row.user}),row.user)
    else offer(n,'answer',{viewer:row.user,question:row.idea,...(known?{known}:{})},null,{source:'viewer',viewer:row.user})
  }
  function thank(user,what){
    const n=demo()?pick(crew(),random):null
    s.credits[user]=(s.credits[user]||0)+1
    meetViewer(s,user,'gave',what)
    record(s,n,'thanks',user+(what?' · '+what:''),{ask:user})
    if(n)express(n,'thanks',{what},user)
    else happen(moments.thanks({ask:user,what}))
  }
  // Plain chat is news for whoever is awake. Only the newest page is kept, and nobody has to answer.
  function overhear(rows){
    const text=!s.settings.approve&&chatNews(rows)
    if(!text)return false
    for(const n of crew()){
      if(s.people[n]?.asleep||s.people[n]?.away)continue
      const m=s.minds[n];m.news=[...(m.news||[]).filter(q=>!q.chat),{text,at:s.time,chat:true}].slice(-6)
    }
    return true
  }

  // Audience votes. One vote per person, and the winner joins the queue.
  function openPoll(seconds=60){
    const pool=[['build','Build something big'],['draw','Draw a picture'],['music','Play the piano'],['game','Tic-tac-toe match'],['hoops','Hoops contest'],['dance','Dance party'],['garden','Work in the garden']]
    const options=[]
    while(options.length<3){const o=pool.splice(Math.floor(random()*pool.length),1)[0];options.push({kind:o[0],label:o[1],votes:0})}
    s.poll={id:++s.serial,options,ends:s.time+seconds,voters:{}}
    record(s,null,'poll','Vote for what happens next');changed()
  }
  function vote(user,choice){
    const p=s.poll,i=Number(choice)-1
    if(!p||p.done||!p.options[i]||!user)return false
    const old=p.voters[user]
    if(old!==undefined)p.options[old].votes--
    else if(Object.keys(p.voters).length>5000)return false
    p.voters[user]=i;p.options[i].votes++;changed()
    return true
  }
  function pollStep(){
    const p=s.poll
    if(p&&!p.done&&s.time>=p.ends){
      const top=Math.max(...p.options.map(o=>o.votes)),best=pick(p.options.filter(o=>o.votes===top),random)
      p.done=s.time;p.winner=best.label;p.voters={}
      if(top>0){request({kind:best.kind,user:'chat',weight:20});record(s,null,'poll','Chat chose: '+best.label)}
      changed()
    }else if(p?.done&&s.time-p.done>8){s.poll=null;changed()}
    if(!s.poll&&s.settings.poll>0&&s.time-(hold.poll??(hold.poll=s.time))>s.settings.poll*60){hold.poll=s.time;openPoll()}
  }

  function autopilot(n){
    const m=s.minds[n],o=s.minds[peerOf(s,n)]?.doing,can=possible(s,n),recent=m.recent.slice(-6).map(r=>r.kind)
    const base={draw:3,build:3.4,music:2,dance:1.2,hoops:2,game:2,garden:1.6,talk:2.2,highfive:.7,stargaze:1,gallery:.9,write:.7,snack:.7,nap:.5,lights:.6,weather:.5,stretch:.4,wander:.6}
    const scored=can.filter(k=>base[k]).map(kind=>{
      const need=100-m.mood[catalog[kind].need];let w=base[kind]*(.5+need/70)
      const ago=[...recent].reverse().indexOf(kind)
      if(ago>=0)w*=[.02,.12,.3,.55,.75,.9][ago]
      if(kind==='build'&&(o?.kind==='build'||s.plot))w*=2.2
      if(kind==='dance'&&o?.kind==='music')w*=7
      if(kind==='garden'&&s.garden.some(b=>b?.grown>=1))w*=1.8
      if(kind==='stargaze'&&isNight(s))w*=2
      if((n<peerOf(s,n))===(['build','garden','hoops','game'].includes(kind)))w*=1.2
      return [kind,w]
    })
    let r=random()*scored.reduce((t,[,w])=>t+w,0)
    const kind=(scored.find(([,w])=>(r-=w)<=0)||scored[0])[0]
    return demoGoal(kind)
  }
  function start(n,goal){
    if(goal.row)return perform(n,goal.row)
    supersedeBlocked(s.minds[n])
    const mine=!demo(),a=begin(s,n,{...goal,mine})
    if(!a)return
    if(shared.has(a.kind)&&a.with){a.mate=a.with;delete a.with}
    a.by=mine?'mind':'demo';a.roomy=roomy()
    Object.assign(a,goal.sourceKind?orderSource(goal):goal.host?ownerSource:residentSource(n))
    for(const k of ['host','secret','tries'])if(goal[k])a[k]=goal[k]
    if(goal.ask){
      if(!goal.credited){s.credits[goal.ask]=(s.credits[goal.ask]||0)+1;meetViewer(s,goal.ask,'wished',named[goal.kind]+(goal.idea?', '+goal.idea:''))}
      record(s,n,'request',goal.ask+' asked for '+(goal.idea||catalog[goal.kind].label.toLowerCase()),{ask:goal.ask})
      if(!mine)express(n,'request',{kind:goal.kind,ask:goal.ask==='chat'?'Chat':goal.ask,idea:goal.idea?goal.idea+(goal.kind==='lights'&&!/light/i.test(goal.idea)?' lights':''):catalog[goal.kind].label.toLowerCase()},goal.ask)
    }else if(!mine&&!['build','gallery','talk'].includes(goal.kind)&&random()<(catalog[goal.kind].light?.45:.8)*s.settings.chatty)tell(n,canned(n,goal.kind))
    if(!goal.idea&&a.idea==='')delete a.idea
    changed()
    return a
  }
  function selection(n,kind,r){
    const available=others(s,n).filter(k=>!s.people[k]?.away)
    const mate=r.with&&r.with!==n&&s.minds[r.with]?r.with:
      r.with===undefined&&catalog[kind]?.duo&&available.length===1?available[0]:null
    const posture=['sit','stand'].includes(r.posture)?r.posture:'keep',data={posture}
    if(kind==='computer'&&['linux','egg'].includes(r.screen))data.deskScreen=r.screen
    if(posture==='keep')data.keep=true
    if(posture==='sit')data.sit=true
    if(r.target){
      if(!targetsByActivity(s,n)[kind]?.includes(r.target))throw Error('The selected target is no longer available.')
      data.pick=r.target
    }
    if(kind==='nap'){
      if(Number.isInteger(r.minutes)&&r.minutes>=1&&r.minutes<=30)data.seconds=r.minutes*60
    }
    if(kind==='rest'){
      if(!Number.isInteger(r.minutes)||r.minutes<0||r.minutes>30)throw Error('Choose 1–30 minutes or explicitly 0 to pause indefinitely.')
      data.seconds=r.minutes*60
    }
    if(kind==='watch')data.who=mate||data.pick
    if(mate&&(catalog[kind].duo||shared.has(kind)))data.with=mate
    if(kind==='draw'&&mate&&['table','floor','tablet'].includes(data.pick))throw Error('Two can share the whiteboard, the easel or the garden wall, not the '+data.pick+'.')
    if(kind==='draw'&&mate)data.side='left'
    return data
  }
  // The seeded random numbers of the world itself, so that a saved world repeats.
  function shuffled(list){
    const out=[...list]
    for(let i=out.length-1;i>0;i--){
      s.rng=(Math.imul(s.rng||20261,1664525)+1013904223)>>>0
      const j=Math.floor(s.rng/4294967296*(i+1));[out[i],out[j]]=[out[j],out[i]]
    }
    return out
  }
  // Three interrupted drawings are one “go on with” drawing, the latest. What the host ordered always shows.
  function latestPerKind(rows){
    const last=new Map(),kind=q=>root(q.state)?.kind||q.goal?.kind||'task'
    for(const q of rows)if(!ownerRow(q)&&!((last.get(kind(q))?.left??-1)>(q.left??0)))last.set(kind(q),q)
    return rows.filter(q=>ownerRow(q)||last.get(kind(q))===q)
  }
  function choose(n,thread){
    if(!demo()&&!ready())return
    const goal=take(n)
    if(goal)return start(n,goal)
    if(!thread&&(s.time<(rest[n]||0)||!s.settings.auto||!s.minds[n].initiative))return
    // Simulation time can advance faster than the provider's pause.
    const failure=decisionFailures.get(s.minds[n])
    if(!thread&&failure&&!demo()&&model()?.provider==='vast'&&monotonic()-failure.at<failure.seconds)return
    if(demo())return start(n,autopilot(n))
    const m=s.minds[n],data={}
    let can,old,open_,putDown,options,list,plans,opening
    function prepare(){
      can=possible(s,n).filter(k=>named[k])
      old=latestPerKind(m.tasks.filter(q=>ripe(q)&&!q.secret&&(!q.from||q.voluntary&&q.state)&&(!ownerOutstanding(n)||ownerRow(q)&&runnable(q)))).slice(-3)
      open_=s.grid.makes.filter(q=>q.open&&!q.printed&&(q.name||q.idea)).slice(-3)
      // Full hands stop some work. Putting the thing down is a choice like any other.
      const p=s.people[n],full=[p.held,p.heldLeft].filter(Boolean)
      putDown=full.length?'put down '+full.map(id=>itemName(s,id)).join(' and '):''
      // Orders of the host go first: meanwhile no own project is offered. A new goal is offered as a project once.
      const busy=ownerOutstanding(n),asked=offered.get(m)
      plans=busy?new Map():projectOptions(m,can)
      opening=!busy&&mayOpen(m)&&!(asked?.goal===m.goal&&asked.times>1)?m.goal:''
      // No activity stands first by habit: the order of the list is new in every question.
      options=shuffled([...can.map(k=>named[k]),...(putDown?[putDown]:[]),...old.map(q=>'go on with: '+q.text),...open_.filter(q=>can.includes('site')&&!old.some(o=>o.state?.make===q.id)).map(q=>'go on building “'+(q.name||q.idea)+'”'),...plans.keys(),...(opening?[OPEN]:[])])
      const taken=['music','draw','hoops','computer','cook','stargaze'].filter(k=>!can.includes(k)&&users(n,k).length).map(k=>named[k]+' ('+users(n,k).join(', ')+')')
      data.sharedActivities=can.filter(k=>shared.has(k)).map(k=>named[k])
      // What is within a few steps, what of their own lies open and who waits for an answer stands first in the question.
      data.closeBy={...closeBy(s,n,can,k=>named[k]),own:[...old.map(q=>'go on with: '+q.text),...plans.keys()].filter(k=>options.includes(k)),asks:openAsks(s,n)}
      list=wishes(n)
      // After a while without a step, or a choice that came to nothing, the question says what there is.
      const row=standing(n)
      // A second look at the same question is not a second decision.
      if(!thread&&row.chosenAt!==s.time){
        row.quiet=row.chosenAt>=0&&!row.worked&&(m.results||0)===row.before?row.quiet+1:0
        row.chosenAt=s.time;row.before=m.results||0;row.worked=false
      }
      if(row.quiet||s.time-row.since>=45)data.freshFacts=facing(n,can.filter(k=>!['rest','nap','task'].includes(k)).map(k=>({kind:k,name:named[k]})),busy?[]:old.filter(q=>!q.must).map(q=>q.text))
      else delete data.freshFacts
      Object.assign(data,{options,taken:taken.join(', ')+(s.locked?(taken.length?'; ':'')+'the door of the Egg is locked, nobody can go '+(zone(s.people[n])==='in'?'out':'in'):''),wishes:list.map((r,i)=>(i+1)+'. '+(r.user||'A viewer')+' wishes: '+named[r.kind]+(r.idea?', '+r.idea:'')+viewerBrief(s,r.user)),wishIds:list.map((r,i)=>i+1),wishKinds:list.map(r=>r.kind)})
    }
    offer(n,'choose',data,r=>{
      const wish=r.wish&&list[r.wish-1]
      if(wish&&(!s.requests.includes(wish)||wish.status!=='waiting'))throw Error('The wish is no longer available.')
      if(wish&&r.accept===false){
        wish.no=[...(wish.no||[]),n]
        live(s,n,'You turned down a wish of '+(wish.user||'a viewer')+': '+named[wish.kind]+' '+wish.idea)
        if(wish.who===n||crew().every(k=>wish.no.includes(k)))drop(wish.id)
      }
      const accepted=wish&&r.accept===true,kind=accepted?wish.kind:can.find(k=>named[k]===r.do)||plans.get(r.do)?.step?.kind,own=!accepted&&plans.get(r.do)
      const row=old.find(q=>'go on with: '+q.text===r.do),make=open_.find(q=>'go on building “'+(q.name||q.idea)+'”'===r.do)
      if(opening)offered.set(m,{goal:opening,times:r.do===OPEN?(offered.get(m)?.goal===opening?offered.get(m).times:0)+1:2})
      inner(n,r)
      if(!accepted&&opening&&r.do===OPEN)return projectChoice(n,null,opening,r)
      if(own&&!m.projects?.includes(own.project)){rest[n]=s.time+1;return}
      if(own?.drop)return projectChoice(n,own)
      if(own)own.project.worked=Math.round(s.time)
      if(!accepted&&row&&m.tasks.includes(row)&&ripe(row))return perform(n,row)
      if(!accepted&&putDown&&r.do===putDown)return start(n,goalFor('task',putDown,{data:{jobs:[{do:'drop'}],fin:true}}))
      if(!accepted&&make&&options.includes(r.do))return start(n,goalFor('site',make.name||make.idea,{data:{join:make.id}}))
      // An offered wish was already checked: a gesture wish names a gesture the game knows. Their yes starts it, no word in it does.
      const gesture=accepted&&wish.kind==='emote'
      if(!kind||!gesture&&!possible(s,n).includes(kind)){
        m.notice='Your choice “'+plain_(r.do).slice(0,80)+'” is no longer possible. Nothing was started.'
        rest[n]=s.time+2*Math.max(1,pace(s));return
      }
      const args=selection(n,kind,gesture?{...r,target:wish.idea}:r),idea=accepted?wish.idea:r.idea||own?.step?.text||''
      const goal=goalFor(kind,idea,{data:args,...(accepted?{ask:wish.user,request:wish.id,...streamSource(wish.user)}:{})})
      if(accepted)drop(wish.id)
      if(catalog[kind].duo)return pair(n,goal)
      const started=start(n,goal)
      if(started&&kind==='task'&&!accepted&&!args.with)soloTasks.add(started)
      if(args.with&&m.doing&&shared.has(kind))invite(n,args.with,kind,idea)
    },{thread,prepare,original:{},valid:()=>!m.doing&&!m.pair&&!m.tasks.some(q=>q.must&&!q.manual&&ripe(q)&&(!q.goal||q.state||!clash(n,q.goal.kind,q.goal.idea)))})
  }
  // What goes on inside stays with them. The words are theirs.
  function inner(n,r){
    const m=s.minds[n]
    if(typeof r.thought==='string'){
      if(r.thought)m.thoughtAt=Date.now()
      if(r.thought!==m.thought){m.thought=r.thought;if(r.thought)live(s,n,'You thought: '+r.thought)}
    }
    if(typeof r.feeling==='string'&&r.feeling!==m.feeling){m.feeling=r.feeling;delete m.hostFeeling;if(r.feeling)live(s,n,'You felt '+r.feeling+'.')}
    if(r.goal!==undefined&&r.goal!==m.goal){if(r.goal)live(s,n,(m.goal?'Your new goal: ':'You set yourself a goal: ')+r.goal);m.goal=r.goal}
  }
  const recentTitles=list=>[...s.gallery.map(g=>g.title),...s.world.map(w=>w.name),...list]
  function fromLibrary(n,kind){
    const a=s.minds[n].doing,used=recentTitles([])
    if(!a)return
    a.pending=false
    // Say so when the shelves do not hold what somebody asked for.
    const shelf={drawing:drawings,blueprint:builds}[kind],promised=a.idea&&(a.ask||a.host)
    const piece=shelf&&a.idea&&find(shelf,a.idea),named=kind==='tune'&&styleNames.some(k=>(a.idea||'').toLowerCase().includes(k))
    const missed=promised&&(shelf?!piece:kind==='tune'&&!named&&beyond(null,a.idea).length)?a.idea:''
    if(kind==='drawing'){
      const d=a.idea&&find(drawings,a.idea)||pick(drawings.filter(t=>!used.includes(t.title)),random)||pick(drawings,random)
      a.strokes=strokes(d.parts);a.title=a.secret?'Untitled':d.title;a.source='library'
    }else if(kind==='blueprint'){
      const b=a.idea&&find(builds,a.idea)||pick(builds.filter(t=>!used.includes(t.name)),random)||pick(builds,random)
      a.cells=expand(b);a.title=a.secret?'Something new':b.name;a.source='library'
      if(!missed)(a.secret?post(s,n,n,canned(n,'build',{title:b.name})):tell(n,canned(n,'build',{title:b.name})))
    }else if(kind==='tune'){
      const style=styleNames.find(k=>(a.idea||'').toLowerCase().includes(k))||(isNight(s)?pick(['calm','dreamy','sad'],random):pick(styleNames,random))
      const t=compose(style,random);a.notes=t.notes;a.title=t.title;a.source='composer'
    }else if(kind==='note'){a.text=page(random);a.source='library'}
    if(missed){
      const words=canned(n,'instead',{idea:missed,title:a.title,ask:a.ask||'our host'})
      a.secret?post(s,n,n,words):tell(n,words,a.ask)
    }else if(promised&&piece&&beyond(piece,a.idea).length)(a.secret?post(s,n,n,canned(n,'closest',{title:a.title})):tell(n,canned(n,'closest',{title:a.title}),a.ask))
    changed()
  }
  // One decision for the work in hand. `use` turns the answer into movement and keeps
  // a plain record, because that is all they can remember of it.
  const sheet=a=>a.board&&a.board!=='wall'?s.boards[a.board].lines:s.lines
  const cut=list=>Array.from({length:Math.ceil(list.length/200)},(_,i)=>({op:'blocks',list:list.slice(i*200,i*200+200),force:true}))
  const conflictOf=(n,row)=>row?.must&&conflictFact(n,row.check||row.instruction||row.text)||undefined
  const needsWords=(n,row)=>row?.must&&orderNeedsWords(s,n,row.check||row.instruction||row.text)
  // The sheet that worked before, ahead of what this session at the desk brought.
  const withSheet=(n,a)=>{const known=sheetLine(s.minds[n].tasks.find(q=>q.id===root(a).row));return known?{done:[known,...(a.log||[])]}:{}}
  const turns={
    act:(n,a)=>[{linuxDone:typedSoFar({did:linuxDone.get(root(a))},true),task:a.idea,from:a.from||undefined,must:!!a.must,queue:queued(n),stepSucceeded:!a.lastFailed&&!!(a.good||a.recorded||a.timed?.length),
      noWords:!root(a).voiced,onlyLooked:!root(a).acted&&!a.timed?.length,
      wordsRequired:needsWords(n,s.minds[n].tasks.find(q=>q.id===root(a).row)),orderConflict:conflictOf(n,s.minds[n].tasks.find(q=>q.id===root(a).row))},r=>{
      if(!Array.isArray(r.steps))throw Error('No checked steps')
      if(r.say&&a.row){
        const row=s.minds[n].tasks.find(q=>q.id===a.row)
        if(otherOrderWord(s,n,row,a,r.say)){row.skippedWord=true;r.say='';delete r.express;delete r.tone}
      }
      if(!r.keepSteps)a.jobs=r.steps
      if(r.closeFromRecord){
        a.log.push('Two closing answers were invalid. Previous results stand. You can finish with empty steps, continue or stop.')
      }else if(r.then==='cannot'){a.reason=r.think||r.say;a.jobs=[]}
      else if(r.then==='finished'){
        a.fin=true
        if(r.unmeasured)a.told='closed without a measured result'
        else if(!r.steps.length&&r.verified)a.told='You cited: '+plain_(r.verified)
        else if(!r.keepSteps&&!r.steps.length&&!a.log.length)a.told='No steps recorded.'
      }
    }],
    site:(n,a)=>{
      const q=s.grid.makes.find(m=>m.id===a.make),mates=others(s,n).filter(k=>s.minds[k].doing?.make===a.make&&s.minds[k].doing.kind==='site')
      return [{...siteKit(s,n,q,model()?.sees&&s.minds[n].vision!==false&&eyesOpen(s,n)),blockForms,
        kinds:siteKinds.all,plain:siteKinds.plain,subject:a.idea||q.idea,must:!!a.must,view:siteView(s,q),shapes:shapesText(s,q),w:q.w,d:q.d,power:powerText(s,q),done:q.log.slice(),turn:q.turn,limit:a.must?26:18,
        with:mates.length?'You build this together with '+mates.join(', ')+'. '+mates.map(k=>k+' works on: '+(s.minds[k].doing.see||'nothing yet')).join('. '):''},r=>{
        const jobs=[]
        a.mark=a.lines||0
        prepareTurn(s,n,q,r,jobs,!!a.secret)
        const planned=planCells(s,q,r,jobs,cut,a)
        // Free shapes, given in the blocks of this site. y is the bottom of the shape.
        if(r.unshape?.length)jobs.push({text:'took away '+r.unshape.join(', '),ops:[{op:'unform',ids:r.unshape}],keep:true})
        const whole=(f,i=0)=>({shape:f.shape,x:(q.x+f.at[0])*B,y:(f.at[1]+Math.max(.1,f.size[1])/2)*B,z:(q.z+f.at[2])*B,w:f.size[0]*B,h:f.size[1]*B,d:f.size[2]*B,turn:f.turn,tilt:f.tilt,roll:f.roll,color:f.color,mat:f.material})
        for(const f of r.shapes||[])jobs.push({text:(f.part||f.shape)+': '+f.shape+' at ['+f.at+'] size ['+f.size+']'+(f.turn||f.tilt||f.roll?' turned '+[f.turn,f.tilt,f.roll]:''),ops:[{op:'forms',list:[whole(f)],make:q.id}],keep:true})
        if(r.program?.trim()){
          const res=runProgram(s,n,r.program,{files:s.files||{}}),cells=[...res.design.cells.values()].filter(c=>c[0]<q.w&&c[2]<q.d).map(([x,y,z,k,dir,num])=>[q.x+x,y,q.z+z,k,dir,num]).filter(([x,y,z,k])=>planned(x,y,z)!==k),forms=res.design.forms.map(f=>({...f,x:f.x+q.x*B,z:f.z+q.z*B})),out=res.out?' It printed: '+res.out.slice(0,200):''
          if(!res.error&&res.design.unforms.length)jobs.push({text:'your program took away '+res.design.unforms.slice(0,12).join(', ')+(res.design.unforms.length>12?' …':''),ops:[{op:'unform',ids:res.design.unforms}],keep:true})
          if(res.error){q.log.push(refused(a,'site',/^\s*(?:inspect|place|save|list|open|show)\s+[\w-]+\s*$/i.test(r.program)?'program takes Python, so “'+r.program.trim()+'” ran nothing. A saved plan is read with editor, e.g. {"op":"inspect","name":"'+r.program.trim().split(/\s+/)[1]+'"}.':'Your program stopped, ERROR '+res.error+out+'. Nothing of it was placed.'));r.then='keep going'}
          else if(!cells.length&&!forms.length&&!res.design.unforms.length&&!res.design.presses.length)q.log.push('- your program placed nothing new.'+(res.design.cells.size&&[...res.design.cells.values()].every(c=>c[0]<q.w&&c[2]<q.d)?' All its blocks already stand there.':'')+out)
          else if(cells.length+forms.length*6>500&&!cells.some(c=>s.grid.types?.[c[3]])){const p=startPrint(s,{name:q.name||(a.secret?'Something new':a.idea)||'the building',by:n,site:q,cells,forms});a.print=p.id;q.log.push('- your program: the flying printer lays '+cells.length+' blocks and '+forms.length+' shapes.'+out)}
          else{const low=cells.sort((x,y)=>x[1]-y[1]);if(low.length)jobs.push({text:'your program: '+low.length+' blocks'+out,ops:cut(low),keep:true});for(let i=0;i<forms.length;i+=40)jobs.push({text:'your program: '+Math.min(40,forms.length-i)+' shapes',ops:[{op:'forms',list:forms.slice(i,i+40),make:q.id}],keep:true})}
          if(!res.error)for(const [x,y,z] of res.design.presses)jobs.push({text:'pressed '+JSON.stringify([x,y,z]),ops:[{op:'press',at:[q.x+x,y,q.z+z]}],keep:true},{wait:1.4})
          a.mark=-1
        }
        if(r.press.length===3)jobs.push({text:'pressed '+JSON.stringify(r.press),ops:[{op:'press',at:[q.x+r.press[0],r.press[1],q.z+r.press[2]]}],keep:true},{wait:1.4})
        finishTurn(s,jobs);q.turn++;a.jobs=jobs;if(r.title&&!a.secret)a.name=r.title
        s.heavy++
      }]
    },
    code:(n,a)=>[atDesk(n,()=>({app:activeApp(s),typed:typedSoFar(a),linuxDone:typedSoFar({did:linuxDone.get(root(a))},true),told:root(a).voicedLast||undefined,monitor:programInfo(s),program:a.program||'',file:a.name||'',files:Object.keys(s.files||{}).slice(-24).join(', '),chips:chipsOf(s).map(c=>c.name),...withSheet(n,a)})),r=>{
      if(['pc','linux','egg'].includes(r.do)){
        if(!screens)throw Error('Linux computers are unavailable.')
        // Finished beside steps is a promise about their result. It counts once they succeeded.
        const stamp=epoch[n],closes=r.then==='finished'&&!!r.steps?.length,decision={do:r.do,steps:r.steps,linuxApp:r.linuxApp}
        const valid=()=>stamp===epoch[n]&&s.minds[n]?.doing===a
        // Finished with no new steps closes on what was done before. It is the same as leaving.
        const leaves=r.then==='finished'&&Array.isArray(r.steps)&&!r.steps.length
        delete r.steps;delete r.then
        if(leaves){a.next={do:'leave'};return}
        a.pending=true
        Promise.resolve().then(async()=>{
          if(!valid())return
          if(!root(a).filed)return screens.run(n,decision,valid)
          const pc=deskPC(s,n),done=await hostFiles?.run(n,pc,pc!==n.toLowerCase(),root(a),decision.steps?.[0],valid)
          if(done)(a.log??=[]).push('- '+done.told)
          return done
        }).then(done=>{
          if(!valid()||!done)return
          noteSteps(linuxDone,root(a),pcs.clean(n,done.rows||[]))
          // Only the number is kept. What was typed there stays outside the save.
          if(done.rows?.length)a.linuxSteps=(a.linuxSteps||0)+done.rows.length
          if(closes&&done.ok)a.then='finished'
        }).catch(()=>{
          if(valid())s.minds[n].error='Computer steps interrupted.'
        }).finally(()=>{
          if(valid()){a.pending=false;changed()}
        })
        return
      }
      if(r.do==='take picture')r.photoResult=atDesk(n,()=>takePhoto(s,n,r.name,eyes))
      if(mind)sheetChosen(s.minds[n],s.minds[n].tasks.find(q=>q.id===root(a).row),a,r)
      a.next=r
    }],
    cook:(n,a)=>{
      const m=s.minds[n],row=m.tasks.find(q=>q.id===root(a).row),known=recipeLine(row)
      const pantry=Object.entries(s.pantry||{}).filter(([,c])=>c>0).map(([k])=>k),fruit=['apple','orange'].filter(k=>!s.items[k].hidden&&!pantry.includes(k))
      return [{must:!!a.must,pantry:[...pantry,...fruit,'water','salt','sugar','pepper'],stock:[pantryText(s),...fruit.map(k=>'1 '+k)].filter(Boolean).join(', ')+(pantry.length||fruit.length?', ':'')+'water, salt, sugar, pepper',done:[...(s.kitchen||[]),...(known?[known]:[])]},r=>{a.next=r;a.see=r.think;if(mind)recipeChosen(m,row,a,r)}]
    },
    sky:(n,a)=>{
      const up=skyTargets(s),land=surroundings(s,n).places.filter(k=>!['table','bench','big board','piano','garden','game','lamp','telescope','hoop','gallery','rug','computer','machine','kitchen','chest','door','game table','terrace','fabricator'].includes(k))
      // What the telescope showed before belongs to the question, or the same look is chosen again and again.
      return [{must:!!a.must,done:inARow(a.log).slice(-6),sky:skyText(s),up:up.map(t=>t.name),where_up:up.map(t=>t.name+' ('+compass(t.az)+', '+Math.round(t.alt)+'° high)'),land,image:a.turn&&s.minds[n].vision!==false?eyes?.(n,s.scope)||undefined:undefined},r=>{
        a.see=r.think;if(r.then==='leave'){a.then='finished';return}
        // After each look they see the picture and decide again.
        const t=up.find(t=>t.name===r.look);a.aim=t?{az:t.az,alt:t.alt,fov:r.fov,name:t.name}:land.includes(r.look)?{to:r.look,fov:r.fov,name:r.look}:{az:r.az,alt:r.alt,fov:r.fov,name:'direction '+r.az+'°, '+r.alt+'° high'}
      }]
    },
    invent:(n,a)=>[{must:!!a.must,exists:s.things.map(t=>t.name)},r=>{
      const {name,what,size,does,speed,parts}=r
      a.title=a.secret?'Something new':name;a.jobs=[{text:'put “'+name+'” together',ops:[{op:'make',thing:{name:a.secret?'Something new':name,what:a.secret?'':what,size,does,speed,parts,tone:r.gadgetTone??r.tone}}]}]
    }],
    play:(n,a)=>[playText(s,n),r=>{a.jobs=[playJob(s,n,r.move)]}],
    stroke:(n,a)=>{const known=drawingLine(s.minds[n].tasks.find(q=>q.id===root(a).row));return [{...seeDrawing(s,n,a,picture,eyes),...(a.surface?{surface:a.surface,surfacePlace:a.place}:{}),marks:a.ops?.length||0,...(known?{done:[...a.log,known]}:{})},r=>{
      if(!r.strokes.length||r.strokes[0].d!==undefined){
        if(a.surface)r.place=a.place
        drawTurn(s,n,a,r,boardFor)
        if(r.skipped?.length){
          a.told=refused(a,'draw','Left out '+leftOut(r.skipped).replace(/\.$/,'')+'. '+(a.ops?.length?'The other '+a.ops.length+' marks of this picture are accepted.':'No marks are accepted yet.'))
          a.log.push(a.told)
          if(r.then==='finished')r.then='keep going'
        }
        // Which named parts were refused and never drawn since. Said once at the
        // end, because a note about them is easily taken for the drawing.
        const lost=(r.skipped||[]).map(t=>t.match(/^stroke \d+ \(([^)]*)\)/)?.[1]).filter(Boolean)
        a.leftOut=[...new Set([...(a.leftOut||[]),...lost])].filter(p=>!r.strokes.some(t=>t.d!=='save brush'&&t.part===p))
        if(r.then==='finished'&&a.ops?.length&&a.leftOut.length&&!a.leftOutTold){
          a.leftOutTold=true;r.then='keep going'
          a.log.push('Not on the sheet: '+a.leftOut.join(', ')+'. '+(a.leftOut.length>1?'They were':'It was')+' left out earlier and not drawn since. If the picture is complete without '+(a.leftOut.length>1?'them':'it')+', finish again.')
        }
        if(r.then==='finished'&&!a.ops?.length){
          a.log.push(refused(a,'draw','No drawing was submitted. A title, plan or note makes no marks.'))
          r.then='keep going'
        }
        return
      }
      if(a.keepSheet&&a.place&&a.place!=='board'){
        r.then='keep going';a.log.push('Use named drawing paths to add marks on the '+a.place+'.');return
      }
      const page=a.board==='garden'?s.boards.garden:s
      const room=a.keepSheet?freeDrawingRoom(drawingBase(s,a,page),'board',a.side,a.direction||a.below):null
      if(a.keepSheet&&!room&&!freshSheet(s,a,page)){r.then='keep going';a.log.push('There is no free drawing room '+(a.below?'below':'beside')+' the existing marks.');return}
      const fresh=[]
      for(const t of r.strokes){const text=strokeText(t);if(!a.log.includes(text)){a.log.push(text);fresh.push(...strokeOps(t,a.side).map(o=>({...o,board:a.board||'wall'})))}}
      a.ops=[...(a.ops||[]),...(room?fitDrawingOps(fresh,room,a.side):fresh)].slice(0,160);if(r.title)a.name=r.title
      if(!fresh.length&&r.strokes.length)a.log.push('- No new strokes were drawn.')
    }]},
    blocks:(n,a)=>{
      const q=s.plot&&s.plot.at===a.on?s.plot:null
      if(q){q.asking=n;q.askedAt=s.time}
      const log=q?q.log||[]:a.log,mate=q&&q.lastBy&&q.lastBy!==n?'You build this together with '+q.lastBy+', who placed the last blocks.':''
      return [{subject:a.secret&&a.idea||(q?q.idea||q.name:a.idea||''),done:log,turn:q?q.turn||0:a.turn,views:q?views(q.cells):'',with:mate},r=>{
        const now=q&&s.plot===q?q:null
        if(q&&!now)return
        const {added,log:said}=place(now?now.cells:a.cells||[],r.blocks)
        if(!added.length&&r.blocks.length){
          const reason=said.at(-1)||'No new blocks were placed.'
          said.push(refused(a,'blocks',reason))
        }
        if(now){
          now.cells=[...now.cells,...added];now.log=[...log,...said].slice(-40);now.turn=(now.turn||0)+1;now.lastBy=n;delete now.asking;delete now.restAt
          // Leaving is individual. Only a decision to finish belongs to the shared plot.
          if(r.then==='finished')now.then=r.then
          if(now.then==='finished'&&r.title&&!a.secret)now.name=r.title
          s.heavy++
        }else{a.cells=[...(a.cells||[]),...added];a.log.push(...said);if(r.title&&!a.secret)a.name=r.title}
      }]
    },
    phrase:(n,a)=>[musicContext(s,n,a.secret),r=>{if(r.barCount)a.barCount=r.barCount;if(!r.streamingScore)musicTurn(s,n,a,r)}],
    moves:(n,a)=>{
      const {image,...movement}=moveTurn(s,n,!!model()?.sees&&eyesOpen(s,n))
      movement.muscles=muscleInfo(s.people[n])
      movement.peers=Object.keys(s.minds).filter(k=>k!==n&&!s.people[k]?.away)
      movement.grounded=!!s.people[n].ground
      const last=s.minds[n].result
      if(a.turn&&last&&['move','posture','getup','muscle'].includes(last.op))a.log.push('- '+last.result)
      return [{image,movement,music:s.tune&&!s.tune.over?s.tune.title:''},r=>{a.next=r.then!=='give up'&&r.moves?.length?r.moves:null}]
    },
    shot:(n,a)=>[{done:s.hoops[n].log||[],distance:Math.hypot(s.people[n].x-hoop.x,s.people[n].z-hoop.z).toFixed(1)},r=>{a.next={power:r.power,arc:r.arc,aim:r.aim}}],
    step:(n,a)=>{
      const options=a.options,leave='finished here',m=s.minds[n],row=a.kind==='garden'&&m.tasks.find(q=>q.id===root(a).row),known=row&&bedLine(s,row,options)
      return [{spot:a.where+(known?' '+known:''),options:[...options.map(o=>o.label),leave]},r=>{
        const o=options.find(o=>o.label===r.next)
        if(!o&&r.next!==leave)throw Error('That option is no longer available.')
        if(mind&&row&&o?.act)bedChosen(s,m,row,a,o.act)
        if(!o)r.then='finished'
        else{a.log.push('- '+o.label);if(o.act)a.next={...o.act,ask:a.ask};else{a.pick=o.pick;a.open=false}}
      }]
    },
    look:(n,a)=>[{spot:a.where,image:a.show&&s.minds[n].vision!==false?picture?.(s.gallery.find(g=>g.id===a.show)?.lines||[])||undefined:undefined},r=>{a.looks=(a.looks||0)+1;a.stay=r.stay;a.lookedAt=s.time}]
  }
  // What an open work turn was given besides the work itself. A thought that is cut off gives it back. Never saved.
  const openThread=new WeakMap()
  function workTurn(n,a,kind,data,use){
    if(a.pending||thinking[n]||!ready())return
    heardDuringWork.delete(a)
    const task=root(a),must=!!task.must,secret=!!task.secret
    const thread=a.revisit;delete a.revisit
    if(thread)openThread.set(a,thread);else openThread.delete(a)
    a.pending=true
    if(task!==a&&task.idea)data.task=task.idea
    const row=s.minds[n].tasks.find(r=>r.id===task.row),provenance=row||task
    const original=must&&row?.instruction
    if(original)data.instruction=original
    offer(n,kind,data,r=>{
      a.pending=false
      use(r)
    },{work:a,thread,must,source:streamRow(provenance)?'viewer':ownerRow(provenance)?'host':'self',
      viewer:streamRow(provenance)?provenance.sourceName:a.ask,channel:secret?n:'Room',blind:!!(must&&task.eye>=2)})
  }
  function decide(n,kind,fresh){
    const a=s.minds[n].doing
    if(!a||a.pending||thinking[n]||!ready())return
    a.log??=[]
    if(kind==='code')atDesk(n,()=>computerReceipt(a,s.monitor?.by===n?s.monitor:null))
    const [context,use]=turns[kind](n,a)
    workTurn(n,a,kind,{subject:a.idea||'',viewer:a.ask||undefined,done:a.log.slice(),turn:a.turn||0,limit:a.must?30:limits[a.kind],...context},r=>{
      if(fresh){
        delete a.priorityDecision
        // An empty finish does not replace the remaining steps of an interrupted plan.
        if(r.then==='finished'&&!r.steps?.length&&(a.job||a.jobs?.length))r.keepSteps=true
        else{a.job=null;a.jobs=[]}
        a.fin=false;a.then=null
      }
      if(kind==='code'){
        a.lastCommand=r.do
        a.lastApp=r.do==='open app'?r.name:context.app
      }
      use(r);a.turn=(a.turn||0)+1
      a.see=a.secret?'':r.see||''
      if(!a.idea&&r.title&&!a.secret&&a.kind!=='music')a.idea=r.title
      if(r.think)a.plan=plain_(r.think)
      if(r.then&&!['keep going','keep playing','keep looking','look'].includes(r.then)&&!(kind==='act'&&a.fin))a.then=r.then
    })
  }
  // A skipped or unusable turn never becomes a successful job. Preserve an
  // unfinished order for explicit resumption without asking again on a loop.
  function abandon(n,a,why,error,thread){
    const m=s.minds[n],top=root(a),row=m.tasks.find(r=>r.id===top.row)
    // The turn was lost, not the order. A busy or lost model never puts an order aside,
    // the same turn is asked again. Own work gets three more tries, then it rests as before.
    const kind=error&&!a.with?retryKind(why):''
    if(kind&&(top.must?(top[kind]||0)<patience[kind]:kind==='eye'&&model()?.provider!=='vast'&&(top.eye||0)<3)){
      if(s.plot?.asking===n)delete s.plot.asking
      a.pending=false;top.lost=(top.lost||0)+1
      if(kind!=='wait')top[kind]=(top[kind]||0)+1
      if(row)row.why=waitingWords(why)
      hold[n]=s.time+(kind==='wait'?Math.min(30,2**Math.min(top.lost,5)):kind==='eye'&&top.must?.2:1)
      if(thread)a.revisit={...thread,due:s.time}
      changed();return true
    }
    if(s.plot?.asking===n)delete s.plot.asking
    a.pending=false
    const reason=error?'Decision failed: '+(kind==='void'?'the model gave no usable answer':why):why==='decline'?'Declined':'Stopped for now'
    // A turn left open inside an activity that an order started ends that activity only. The order
    // goes on: its owner reads what happened and says what comes next, or that it is over. After
    // the third time the order itself rests.
    if(row&&top.must&&!row.block&&!row.sharedOrder&&!a.with&&!a.priorityDecision&&a!==top&&m.doing===a&&(top.openTurns=(top.openTurns||0)+1)<3){
      const label=catalog[a.kind].label.toLowerCase()+(a.title||a.idea?' “'+(a.title||a.idea)+'”':'')
      a.why=label+' ended without a result: '+(error?'the decision failed ('+(kind==='void'?'the model gave no usable answer':String(why).replace(/[.\s]+$/,''))+')':why==='decline'?'you declined to go on with it':'you gave no decision for it')
      a.left=true
      finishDoing(s,n,false)
      live(s,n,a.why[0].toUpperCase()+a.why.slice(1)+'. “'+row.text.slice(0,80)+'” is still open.',420,!!row.secret)
      hold[n]=s.time+.2;changed();return true
    }
    if(row?.block){delete a.priorityDecision;pauseBlocked(n,row)}
    else if(row&&top.must&&!a.with){
      suspend(n,false,!!a.priorityDecision);row.manual=true;row.result=reason
      if(error&&kind)schedulePlan(n,row,reason)
    }else{
      while(m.doing)finishDoing(s,n,false)
      if(nested(m.pair))retireInvitation(n,'The task that sent the invitation ended.')
      if(row)closeRow(n,row.id,error?'failed':'stopped',reason)
    }
    live(s,n,reason+'.')
    return false
  }
  function reflexMove(n){
    // Win, then block, then something human. It is beatable on purpose.
    const g=s.game,free=g.cells.map((c,i)=>c?0:i+1).filter(Boolean),peer=peerOf(s,n)
    for(const who of [n,peer])for(const l of wins){
      const mine=l.filter(i=>g.cells[i]===who).length,open=l.find(i=>!g.cells[i])
      if(mine===2&&open!==undefined&&random()<.85)return open+1
    }
    if(free.includes(5)&&random()<.6)return 5
    return pick(free,random)
  }
  function need(n,what){
    const a=s.minds[n].doing
    if(a.mine&&what==='line'){
      if(talkWait(n))return
      // Words that opened the conversation or came with a yes were a turn of it. The other one is next.
      const room=roomFor(s,n),last=room&&begun.findLast(q=>room.members.includes(q.who))
      if(last?.free&&last.who===n&&last.since>=(invitedAt[room.members[0]]??Infinity)-10&&room.jumpIn!==n){last.free=false;room.last=n;return}
    }
    if(a.mine&&what==='note')return workTurn(n,a,what,{subject:a.idea||''},r=>{
      if(!r.text)throw Error('No note written')
      if(root(a).secret){remember(n,r.text,true);a.step=1}
      else a.text=r.text
    })
    if(a.mine&&what!=='move'&&what!=='line')return decide(n,what)
    if(what==='move'){
      if(demo()){a.move=reflexMove(n);return}
      if(!ready())return
      const free=s.game.cells.map((c,i)=>c?0:i+1).filter(Boolean)
      const grid=[0,3,6].map(r=>s.game.cells.slice(r,r+3).map((c,i)=>c?(c===n?'X':'O'):String(r+i+1)).join(' ')).join(' / ')
      workTurn(n,a,'move',{grid,free},r=>{
        if(!free.includes(r.cell)||s.game.cells[r.cell-1])throw Error('That square is unavailable.')
        a.move=r.cell
      })
      return
    }
    if(what==='line'){
      const host=a.guest?s.minds[a.with].doing:a
      if(a.mine){
        if(!ready())return
        const original=roomFor(s,n)
        if(!original)return
        const context=talkContext(s,n,original)
        workTurn(n,a,'line',context,r=>{
          const room=roomFor(s,n)
          if(!room||room.id!==original.id)return
          passFloor(room,n,r,s.time)
          r.talk={id:room.id,to:room.to,keep:r.keep}
          if(r.invite&&context.invitees.includes(r.invite)&&s.minds[r.invite]&&!room.then&&!room.leaving){
            const asks=s.minds[r.invite].asks
            if(!asks.some(q=>q.talk===room.id))asks.push({from:n,at:s.time,talk:room.id,
              text:'Join the conversation with '+room.members.join(', ')+(room.idea?' about '+room.idea:'')+'?'})
          }
        })
        return
      }
      const add=text=>{
        if(!host||host.lines.length>=(host.max||4))return
        host.lines.push({who:n,text});host.spoke=s.time;host.pause=1+Math.min(5,text.length*.055)
        tell(n,text)
        if(random()<.45)enqueue(s,n,[{op:'emote',target:pick(['think','laugh','clap'],random)}])
      }
      host.script??=chatter(random)
      // A script begins with whoever opened the conversation.
      const row=host.script[host.lines.length];host.max=host.script.length
      return add(row?row[1]:'Hm.')
    }
    if(demo()&&!a.pending)fromLibrary(n,what)
  }

  const drawnParts=ops=>{
    const names=[...new Set(ops.map(o=>o.strokes?.part).filter(Boolean))]
    return names.length?'Drawn on it: '+names.slice(0,14).join(', ')+(names.length>14?' and '+(names.length-14)+' more':'')+'.':''
  }
  // One line of life for everything they did, with what really came of it.
  function remembered(n,a,ok){
    if(['rest','talk'].includes(a.kind))return
    const what=(named[a.kind]||catalog[a.kind].label)+(a.title||a.idea?' “'+String(a.title||a.idea).slice(0,120)+'”':'')
    const kept=a.kind==='draw'&&keptPicture(s,n,a)
    const drawFeedback=kept.album||kept.gallery?'The finished picture is in the album'+(kept.gallery?' and the gallery':'')+'. It stays on the board until a new separate picture starts there.':''
    const how=a.kind==='draw'?[a.told,drawFeedback,!a.told&&a.ops?.length?drawnParts(a.ops):''].filter(Boolean).join(' '):a.told||(['task','site','computer','stargaze'].includes(a.kind)?(a.log||[]).slice(-4).map(l=>l.replace(/^- /,'').split('\n')[0]).join('; '):'')
    if(a.secret)return live(s,n,ok?'You closed private task '+what+'.'+(how?' '+how:''):'Private task '+what+' did not finish.'+(a.why?' '+a.why:''),420,true)
    live(s,n,ok?(['task','computer'].includes(a.kind)?'You closed: ':'You finished: ')+what+'.'+(how?' '+how:''):'It did not work: '+what+'. '+(a.why||''),520)
  }
  // The oldest pages are rewritten by their owner when the story gets longer than the model can carry.
  function tidyStory(n){
    const m=s.minds[n],limit=budget(s,model());if(thinking[n]||s.time<(m.turned||0)||size(m)<=limit)return
    const count=oldPages(m,limit);m.turned=s.time+90;if(count<4)return
    const rows=m.story.slice(0,count).filter((_,i)=>!m.rowPrivate?.[i])
    if(rows.length<4){turnPage(m,count,m.past||'');return}
    background(n,'chapter',()=>ask(n,'chapter',{until:rows.at(-1).slice(0,150),rows}),r=>turnPage(m,count,r.past),()=>{})
  }
  // Changes in the world that nobody has to look for.
  const known={}
  function world(){
    const now={weather:s.sky.weather,locked:!!s.locked,host:!s.people.You?.away,sun:s.sky.sun?s.sky.sun.alt>-.8:null}
    if(known.weather!==undefined){
      if(now.weather!==known.weather)happen({clear:'The sky cleared up.',rain:'It started to rain.',snow:'It started to snow.',fireflies:'Fireflies came out.',aurora:'Northern lights appeared in the sky.'}[now.weather]||'The weather changed to '+now.weather+'.')
      if(now.locked!==known.locked)happen(now.locked?'Your host locked the door of the Egg. Nobody can go in or out now.':'Your host unlocked the door of the Egg.')
      if(now.host!==known.host)happen(now.host?'Your host came into the world in person.':'Your host left the world and watches from outside.')
      if(now.sun!==null&&known.sun!==null&&now.sun!==known.sun)happen(now.sun?'The sun rose.':'The sun went down.')
    }
    Object.assign(known,now)
    while(s.printed?.length){const q=s.printed.shift();happen('The flying printer finished “'+q.name+'”'+(q.by?' by '+q.by:'')+' outside'+(q.bad?', but '+q.bad+' pieces found no place'+(q.why?' ('+q.why+')':''):'')+'.');record(s,q.by,'site','“'+q.name+'” now stands outside',{ask:q.ask||null})}
  }
  // What stays after a conversation is up to them.
  function keepTalk(n,mate,lines){
    if(lines.length<4)return
    ;(waiting[n]??=[]).push({job:()=>ask(n,'memo',{from:mate,lines:lines.map(l=>l.who+': '+l.text)}),use:r=>remember(n,r.keep),fallback(){}})
  }
  function notice(n,data,thread){
    const a=s.minds[n].doing
    if(a?.kind!=='rest'||a.at!==data.restAt)return
    offer(n,'look',data,r=>{
      if(r.stay===false){a.stay=false;a.seconds=0;hold[n]=0}
    },{thread,source:'world',valid:()=>s.minds[n].doing===a})
  }
  const trayOpen=(from,id)=>s.people[from]?.action?.penAccess?.wait?.id===id
  function step(elapsed,workSeconds){
    for(const n of crew()){potBack(s,n);watch(n);projects(n)}
    stepBand(s)
    // The worker passes real, unpaused seconds. Offline simulations supply only world time.
    const realSeconds=elapsed??Math.max(0,s.time-lastTime)/pace(s)
    voiceTime+=realSeconds
    lastTime=s.time
    if(!demo())for(const n of crew()){
      const m=s.minds[n]
      if(m.doing?.secret)m.privateThrough=m.results||0
      if(m.doing&&!m.doing.mine){
        halt(s,n);m.doing=null
        m.asks=m.asks.filter(q=>!q.kind&&!q.offer)
      }
      if(wasDemo){cancelVoice(n);hold[n]=rest[n]=0}
    }
    wasDemo=demo()
    const residents=crew()
    // Skip private camera scheduling when the model cannot see.
    if(sampleEyes&&model()?.sees)memory.tick(residents)
    if(ready()&&!demo()){
      for(const n of residents){stepFocus(s,n,elapsed??1/60);events.sample(n)}
    }else if(demo()||!model()?.ready){
      if(!sampleEyes)memory.clear()
      events.reset();previous.clear()
    }
    world();pollStep();answer();utter()
    if(pruneDrawingOrders(s))changed()
    if(!demo()&&!ready()){for(const n of residents)pauseSession(n);return}
    // Only time in which the minds could work counts as work.
    for(const n of residents)if(!s.people[n].away)advanceWorkSession(s.minds[n].doing,workSeconds??realSeconds)
    if(!demo())for(const n of residents){watchStand(n,workSeconds??realSeconds);lookUp(n,workSeconds??realSeconds)}
    let day
    for(const n of crew()){
      quick.watch(n);track(s,n)
      const m=s.minds[n],p=s.people[n]
      if(!p.action&&!p.queue.length)delete m.movementGiven
      // The rest of a broken sentence never came: the full turn gets what there is.
      for(const q of m.orders||[])if(q.half&&q.state==='waiting'&&q.due<=s.time){delete q.half;delete q.why;q.full=true}
      places.pump();orphanOrders(n)
      if(!demo()&&!thinking[n]&&!p.action&&!p.queue.length)retryPlan(n)
      const activeOrder=m.tasks.find(row=>row.id===root(m.doing)?.row)
      for(const row of m.tasks)if(row.trayWait&&(ripe(row)||row===activeOrder)&&!trayOpen(row.trayFrom,row.trayWait)){
        if(row===activeOrder){halt(s,n);m.doing=null}
        closeRow(n,row.id,'stopped','The request for space at the pen tray expired.')
      }
      if(activeOrder?.must&&activeOrder.status==='active')witness(s,n,activeOrder)
      if(!demo()&&!thinking[n]&&!listening(n)&&reviewDue(m,day??=dateText(s),Date.now(),!!p.asleep)){
        const rows=m.today.slice(-12)
        background(n,'review',()=>ask(n,'review',{rows}),r=>{finishReview(m,day,r);changed()},()=>failReview(m))
      }
      flushArchive(n)
      if(!demo()&&!engaged(n)){
        if(!thinking[n]){
          const a=m.doing
          // One older hearing may run between work turns. A repeated
          // attend decision must yield the next planning slot.
          const planning=planningTurn(m)
          // What the host said goes first: an open question about it, then the next order in the line.
          const ripeQ=q=>ripeQuestion(n,q,planning)
          const due=m.pending.findIndex(q=>q.must&&ripeQ(q)),again=orderRetry(n)
          const later=listening(n)?-1:m.pending.findIndex(ripeQ)
          const ready_=q=>eligibleHearing(n,q.retry||q)&&!(q.kind==='remark'&&q.data?.spot&&!q.viewer&&talkWait(n))
          if(due>=0){if(a&&m.pending[due].must)heardDuringWork.add(a);resumeQuestion(n,m.pending.splice(due,1)[0])}
          else if(again>=0){
            const w=waiting[n].splice(again,1)[0]
            if(w.valid())resumeQuestion(n,w.retry)
          }else if(nextOrder(n,planning));
          else if(later>=0)resumeQuestion(n,m.pending.splice(later,1)[0])
          else if(!listening(n)&&waiting[n]?.some(ready_)){
            const [w]=waiting[n].splice(waiting[n].findIndex(ready_),1)
            if(w.retry){if(w.valid())resumeQuestion(n,w.retry)}
            else if(w.resumeThought)void w.resumeThought()
            else if(w.job)background(n,'memo',w.job,w.use,w.fallback)
            else dispatch(n,w)
          }
        }
        if(!listening(n))asked(n)
        // A pending invitation can wait on the very conversation that needs this turn.
        // So can one that waits under a game its two tasks are already sharing.
        const sharing=m.doing?.under&&m.doing.with===m.pair?.mate&&nested(m.pair)
        if(m.pair){
          const joining=(ownerPair(m)||!ownerOutstanding(n))&&!sharing&&!roomFor(s,n)?.members.includes(m.pair.mate)
          join(n,joining);if(joining&&m.pair)continue
        }
        if(m.doing?.kind==='rest'&&!thinking[n]&&!m.pending.some(q=>q.data?.resting)){
          const reports=interrupts(s,n,m.doing.at),event=reports.find(q=>q.at>=m.doing.at&&!heard[n]?.includes(q.id))
          if(event){
            heard[n]=[...(heard[n]||[]),...reports.map(q=>q.id)].slice(-16)
            notice(n,{spot:event.text,resting:true,restAt:m.doing.at})
          }
        }
        if(!listening(n)){tidyBook(n);tidyStory(n)}
        const active=m.doing?.priorityDecision?activeOrder:m.doing?.must&&m.tasks.find(row=>row.id===m.doing.row)
        if(ready()&&(pressing(n,active)||m.pending.some(q=>q.must&&eligibleHearing(n,q)&&q.due<=s.time&&!(active?.given>orderAge(m,q)))||thinking[n]?.key==='hear'&&thinking[n].must)&&!quick.runs(n))continue
      }
      // Something came in between, a handshake for example. The interrupted step is done again.
      if(m.aside&&!p.action&&!p.queue.length){m.aside=false;if(m.doing?.sent!==undefined)m.doing.sent=m.results||0}
      if(pauseSession(n))continue
      if(ownerRow(activeOrder)&&m.doing?.revisit?.due>s.time)m.doing.revisit.due=s.time
      const receiving=m.doing?.kind==='draw'&&m.doing.ops?.length||m.doing?.kind==='music'&&m.doing.musicJob
      if(m.doing?.pending&&!receiving||m.doing?.revisit?.due>s.time||demo()&&m.doing?.mine)continue
      // An order that pauses before its next try holds back free work, never work for the host.
      const pausing=!demo()&&listening(n)
      if(pausing&&m.doing&&!root(m.doing).must&&!m.doing.priorityDecision)continue
      if(engaged(n)||p.action||p.queue.length||p.air||p.lower||s.time<(hold[n]||0))continue
      if(p.offer)continue
      if(!thinking[n]){
        // Awake although the host asked for sleep, or although it said it goes to sleep: it hears the fact once and chooses again.
        const plans=names=>l=>(l||[]).some(j=>j.do==='start'&&names.includes(j.activity)),toSleep=plans(['sleep','nap']),toRest=plans(['rest','rest awake','nothing'])
        const chain=[];for(let t=m.doing;t;t=t.under)chain.push(t)
        const top=chain.at(-1),row=top?.row&&m.tasks.find(q=>q.id===top.row),ordered=!!top?.must
        const resting=m.doing?.kind==='rest'&&m.doing.since!==undefined,claimed=saidSleep[n]!==undefined
        // A model's zero-minute rest can otherwise outlive the wake order forever,
        // including after a reload. Only release it when waking was the whole order.
        if(resting&&m.doing.seconds===0&&m.doing.under===top&&top.kind==='task'&&ordered&&
           row?.must&&row.status==='active'&&!row.goal&&row.fin!==false&&!sleeping(p)){
          const result=judge(s,n,row)
          if(result.sure&&result.parts.length===1&&result.parts[0].kind==='wake'){
            m.doing.stay=false
            if(!top.jobs?.length)top.fin=true
          }
        }
        const wanted=resting&&ordered&&!top.sleepTold&&!!m.doing.under&&!!row&&!(m.slept?.since>=row.at-1)&&sleepAsked(row.instruction||row.text,n,crew())
        if(claimed||wanted){
          const planned=has=>chain.some(t=>has(t.jobs))||m.tasks.some(q=>['active','waiting'].includes(q.status)&&has(q.plan))
          if(sleeping(p)||chain.some(t=>t.kind==='nap')||planned(toSleep))delete saidSleep[n]
          // A rest that is still to come is judged when it has begun: only then the fact is true and can end it.
          else if(!resting&&(m.doing?.kind==='rest'||planned(toRest)))saidSleep[n]=s.time
          else if(!wanted&&s.time-saidSleep[n]>30)delete saidSleep[n]
          else{
            delete saidSleep[n]
            if(ordered?!top.sleepTold:s.time-(toldSleep[n]??-Infinity)>=180){
              if(ordered)top.sleepTold=true
              else toldSleep[n]=s.time
              const fact=(claimed?'You said you would sleep. ':'Your host asked you to sleep. ')+(resting?'You are resting awake, not sleeping.':'You are not sleeping.')+' Real sleep is the activity sleep.'
              live(s,n,fact,420,!!top?.secret)
              // The fact ends its own rest and a rest in place of the sleep the host asked for. A rest the host ordered or clicked goes on.
              if(resting&&(wanted||!ordered&&(m.doing.under||!m.doing.row))){m.doing.failure=fact;if(!m.doing.under){m.notice=fact;rest[n]=0}}
              else if(m.doing)((resting?top:m.doing).log??=[]).push('- '+fact)
              else m.notice=fact
            }
          }
        }
      }
      if(!m.doing){
        if(!thinking[n]&&!m.pending.some(q=>q.kind==='choose')&&!crew().some(k=>s.minds[k].pair?.mate===n&&s.minds[k].pair.accepted)){
          hold[n]=s.time+.5
          if(pausing){const goal=take(n);if(goal?.row?.must)start(n,goal)}
          else choose(n)
        }
        continue
      }
      // Somebody with nothing to do steps aside when they stand in the way.
      const way=m.result?.ok===false&&/Blocked by ([^.;,]+)/.exec(m.result.result)?.[1]
      if(demo()&&s.minds[way]&&way!==n&&(!s.minds[way].doing||['rest','watch'].includes(s.minds[way].doing.kind))&&!s.people[way].seated&&!thinking[way]&&!engaged(way)&&!s.people[way].action&&!s.people[way].queue.length&&s.time>=(rest[way]||0)){if(s.minds[way].doing)finishDoing(s,way);start(way,goalFor('wander','stage'))}
      // An order that had to wait for a free place goes on as soon as it can.
      const late=!demo()&&m.tasks.find(q=>q.soon&&ripe(q)&&can(n,q)&&
        (ownerRow(q)?root(m.doing).sourceKind!=='owner':!root(m.doing).must&&!ownerOutstanding(n)))
      if(late){suspend(n);perform(n,late);continue}
      endOpenRest(n)
      if(demo()&&!m.doing.ask&&!m.doing.host&&!m.doing.guest){
        const row=upcoming(n)
        if(row&&(row.own||row.weight>0&&catalog[m.doing.kind].light)){finishDoing(s,n);continue}
      }
      if(m.doing.priorityDecision){
        if(!thinking[n])decidePriority(n,m.doing)
        continue
      }
      if(m.doing.revisit&&!m.doing.revisit.yielded){need(n,m.doing.revisit.kind);continue}
      const laps=countedOrder(activeOrder,m.doing)
      if(laps?.left===0&&m.doing.sent===undefined){
        m.doing.job=null
        m.doing.jobs=[];m.doing.fin=true;m.doing.then=null
      }
      const a=m.doing,job=a.jobs?.[0],guard=job&&guards.get(job)
      // One mouth says one line at a time. The next spoken step, and the next question about what
      // to do, wait until the words of this work have been said. Hands and feet do not wait.
      if(a.voicing!==undefined){
        if(!unsaid(n)||s.time>=a.voicing)delete a.voicing
        // The next step is thought about while the last words still sound, so nobody stands there afterwards.
        else if(!a.job&&a.sent===undefined&&(!job?a.fin||!nearlySaid(n):['say','ask'].includes(job.do)&&!job.timing))continue
      }
      // A plain wake is physically complete. Do not let a contradictory
      // model step (or the rest of that plan) put this resident back to sleep.
      if(job?.do==='start'&&['sleep','nap'].includes(job.activity)&&!a.job&&a.sent===undefined&&
         a.kind==='task'&&!a.under&&!sleeping(p)&&sleepIntent(n,activeOrder)==='wake'){
        a.jobs=[];a.fin=true;continue
      }
      if(job?.do==='say'&&!job.timing&&!a.job&&a.sent===undefined&&otherOrderWord(s,n,activeOrder,a,job.text)){
        a.jobs.shift();activeOrder.skippedWord=true;continue
      }
      const kept=job&&!a.job&&a.sent===undefined&&remainingTrip(s,n,activeOrder,a)
      if(kept){
        a.jobs=kept
        // A finished plan still faces the ordinary evidence check.
        // An open one can ask for a fresh decision once.
        if(!kept.length&&!deliveredOrder(s,n,activeOrder,a)){
          if(!a.fin){
            const reason='Steps for another request were skipped.'
            if(a.tripRejected||activeOrder.again){markBlocked(activeOrder,reason,'plan');pauseBlocked(n,activeOrder);continue}
            ;(a.log??=[]).push('- '+reason);a.lines=(a.lines||0)+1
          }
          a.tripRejected=true
        }
        continue
      }
      if((guard||job?.startPose!==undefined)&&!a.job&&a.sent===undefined){
        const reason=guard?events.since(n,guard.started).stale({steps:[job]},guard):events.checkPose(n,job.startPose)
        if(reason){
          a.jobs=[];a.fin=false;a.then=null
          ;(a.log??=[]).push('- '+reason+' Remaining steps were not carried out.')
          a.revisit={kind:'act',at:s.time,due:s.time,feedback:reason,recheck:1}
          continue
        }
      }
      let r
      try{r=a.failure?{fail:a.failure}:next(s,n)}catch(e){m.error=e.message;r={fail:e.message}}
      const stepResult=a.stepResult
      if(noteStep(activeOrder,a)>=3){if(mind&&a.kind==='draw')undrawn(s,n,a,activeOrder.block?.reason);pauseBlocked(n,activeOrder);continue}
      // End the parent task before another open-ended turn can repeat the
      // result. Let the activity finish its own cleanup and machine readback.
      if(r.need==='act'&&deliveredOrder(s,n,activeOrder,m.doing)){
        activeOrder.received=true;r={done:true}
      }else if((r.done&&m.doing.kind==='draw'||r.wait&&m.doing.fabricated)&&deliveredOrder(s,n,activeOrder,m.doing)){
        activeOrder.received=true;m.doing.under.fin=true
        if(mind&&m.doing.kind==='draw')drawn(s,n,m.doing,drawingStands(s,m.doing))
        if(m.doing.kind==='computer')m.doing.then='finished'
      }
      if(m.doing?.looked){const at=m.doing.looked;delete m.doing.looked;settleEyes(n,at)}
      if(r.pause){
        if(activeOrder?.block){pauseBlocked(n,activeOrder);continue}
        const a=m.doing;suspend(n)
        const row=m.tasks.find(q=>q.state===a)
        if(row){row.manual=true;row.result=r.pause}
        live(s,n,r.pause);continue
      }
      if(r.done){
        const a=m.doing,row=m.tasks.find(q=>q.id===a.row)
        // Finished says the mind. The list says done only when what happened fits the words of the
        // host. If not, the mind hears once what really happened and decides again.
        let missed='',receipt,confirmed=row?.received
        if(row?.must&&!row.goal&&!a.under){
          witness(s,n,row)
          let found=judge(s,n,row.check?{...row,instruction:row.check}:row)
          if(!found.miss&&!a.voiced&&needsWords(n,row))found={miss:true,why:String(msg('The order needed a spoken answer.')),fact:'Your host has heard no words from you in this task.'}
          confirmed=confirmed||found.sure
          if(row.block&&!confirmed){pauseBlocked(n,row);continue}
          if(found.miss&&!row.again){
            row.again=true;row.why=found.why
            a.fin=false;a.then=null;a.jobs=[];delete a.told;a.windowStart=a.turn||0
            if(found.fact){(a.log??=[]).push('- '+found.fact+(row.check?' If he took that back himself, it is finished.':''));a.lines=(a.lines||0)+1}
            hold[n]=s.time+.2;changed();continue
          }
          missed=found.miss?found.why:''
          // A thing to hand over that is still in the hand keeps the order open. The resident reads the
          // fact and chooses the step itself. After two reminders the order rests with the true reason.
          const kept=!missed&&!row.received&&!row.retriedBlock&&ownerRow(row)&&notHanded(s,n,row)
          if(kept){
            a.fin=false;a.then=null;a.jobs=[];delete a.told;a.windowStart=a.turn||0
            ;(a.log??=[]).push('- The host’s order is not done yet. '+kept.fact);a.lines=(a.lines||0)+1
            if((row.handTold=(row.handTold||0)+1)>2){
              delete row.handTold;markBlocked(row,kept.why,'give');pauseBlocked(n,row);continue
            }
            row.why=kept.why
            hold[n]=s.time+.2;changed();continue
          }
          if(found.sure)receipt=found.receipt
          if(!missed&&!found.sure&&!row.received)row.word=true
        }
        if(row?.block&&!confirmed&&!a.under){pauseBlocked(n,row);continue}
        if(row?.retriedBlock&&!confirmed&&!a.under)missed='No progress after Play.'
        const room=roomFor(s,n),members=room?.members
        if(a.later&&!a.mine)tell(n,canned(n,a.later,{title:a.title}))
        if(a.mine&&a.kind==='music'&&(a.playing||a.begun)&&s.tune)record(s,n,'music','finished playing'+(a.title?' “'+a.title+'”':''))
        if(a.kind==='draw'&&!a.secret&&a.ops?.length)a.told=[drawnParts(a.ops),a.leftOut?.length?'Not on it: '+a.leftOut.join(', ')+'.':''].filter(Boolean).join(' ')
        if(missed)a.why=missed
        remembered(n,a,!missed)
        finishDoing(s,n);hold[n]=s.time+(m.doing?.1:demo()?.6+random()*1.6:.6)
        if(a.under)clearBlock(activeOrder)
        if(!m.doing&&row){
          if(missed)closeRow(n,row.id,'failed',missed)
          else{
            if(a.stepReceipts&&!a.unkept&&!a.cooking&&!a.building&&!a.gardening&&!a.sketching)row.stepReceipts=a.stepReceipts
            closeRow(n,row.id,'done',receipt||a.told||a.log?.at(-1)?.replace(/^- /,'')||'Done')
          }
          if(row.small&&!keptOrder(s.people[n],row.id))m.tasks=m.tasks.filter(q=>q!==row)
        }
        if(room&&!demo())for(const k of members.length>2?[n]:members){
          if(s.minds[k])keepTalk(k,members.filter(v=>v!==k).join(', '),
            (s.minds[k].dialogue||[]).filter(l=>l.id===room.id))
        }
        changed();continue
      }
      if(r.declined&&activeOrder){
        const a=m.doing
        if(!a.secret)m.lastFail=r.declined
        a.why=r.declined;remembered(n,a,false);finishDoing(s,n,false);m.doing=null
        closeRow(n,activeOrder.id,'failed',r.declined);continue
      }
      if(r.fail){
        if(mind&&a.kind==='draw')undrawn(s,n,a,r.fail)
        if(activeOrder&&!(a===root(a)&&a.kind==='task'&&a.then==='cannot')){
          const tries=stepResult?.ok===false&&activeOrder.block?.reason===r.fail?
            activeOrder.block.tries:markBlocked(activeOrder,r.fail,'activity:'+a.kind)
          // Trying the same again at once cannot help here. The order rests and the resident knows why.
          const stuck=r.stuck&&!a.under
          if(stuck){if(!a.secret)m.lastFail=r.fail;live(s,n,catalog[a.kind].label+' did not work out. '+r.fail,420,!!a.secret)}
          if(stuck||tries>=3){pauseBlocked(n,activeOrder);continue}
          if(!a.under){delete a.failure;hold[n]=s.time+1;continue}
        }
        const row=m.tasks.find(q=>q.id===a.row);a.why=r.fail;if(!a.secret)m.lastFail=r.fail;remembered(n,a,false);finishDoing(s,n,false);hold[n]=s.time+(m.doing?.2:1)
        if(row&&!m.doing)closeRow(n,row.id,'failed',r.fail)
        else if(demo())again(n,a,true)
        changed();continue
      }
      const secret=!!root(m.doing).secret
      if(r.expression){
        show(n,r.expression,null)
      }else if(r.ask){
        if(secret){m.error='Cannot send a private instruction to a peer.';m.doing.log?.push('- '+m.error)}
        else{
          const ask={from:n,text:r.ask,at:s.time}
          if(s.minds[r.who])s.minds[r.who].asks.push(ask)
          tell(n,r.ask,null,{...r.show,turn:{free:!root(a).must&&!root(a).host,order:!!root(a).must,step:true,request:{who:r.who,ask}}})
          if(!demo())a.voicing=s.time+45+(.9+r.ask.length*.062)*pace(s)
        }
      }else if(r.tell||r.show){
        deliver(n,secret?n:'Room',r.tell,r.tell?{...r.show,turn:{free:!root(a).must&&!root(a).host&&!root(a).ask,order:!!root(a).must,step:true}}:r.show)
        // Saying a line takes time. The cap only keeps a lost voice from holding the work for ever.
        if(r.tell&&!secret&&!demo())a.voicing=s.time+45+(.9+r.tell.length*.062)*pace(s)
      }
      if(r.write)remember(n,r.write,secret)
      if(r.tell&&job?.do==='say'||r.write)clearBlock(activeOrder)
      if(r.begin){nest(n,{...r.begin,screen:job?.screen});hold[n]=s.time+.1;changed();continue}
      if(r.say&&demo())tell(n,canned(n,r.say,{title:m.doing.title||m.doing.idea||'it'}))
      else if(r.say&&moments[r.say])live(s,n,moments[r.say]({title:m.doing.title||'it',peer:peerOf(s,n)}))
      if(r.later)m.doing.later=r.later
      if(r.need){need(n,r.need);hold[n]=s.time+.3;if(!m.doing?.mine&&m.doing?.pending&&s.time-(m.doing.mused||0)>7){m.doing.mused=s.time;enqueue(s,n,[{op:'emote',target:'think'}])}continue}
      if(r.wait){hold[n]=s.time+r.wait;continue}
      if(laps?.left>0&&r.act?.length){
        r.act=limitLaps(s,n,laps,r.act)
        if(!r.act){
          settleJob(a,{ok:false,result:'The order requests '+(laps.run?'running':'walking')+' around '+laps.place+'.'},s)
          a.sent=undefined
          continue
        }
      }
      if(r.act?.length){try{enqueue(s,n,r.act)}catch(e){m.error=e.message;if(activeOrder)m.doing.failure=e.message;else finishDoing(s,n,false)}}
      r.after?.()
      if(r.ahead&&m.doing)need(n,r.ahead)
    }
  }
  // A look step has turned body and head to a thing. The eyes settle on that same thing, as
  // after an eye command, and the next question shows it. Hidden behind something, it does
  // not become the focus: the picture then shows what stands in the way.
  function settleEyes(n,{name,to}){
    if(!eyesOpen(s,n))return
    restEyes(s,n)
    const seen=candidates(s,n),key=String(typeof to==='string'?to:name).toLowerCase(),word=String(name).toLowerCase()
    const same=seen.filter(t=>['person:','thing:','thing:place:','thing:board:'].some(k=>t.id.toLowerCase()===k+key))
    const named=same.length?same:seen.filter(t=>t.label.toLowerCase()===word)
    if(named.length!==1)return
    const plan=planLook(s,n,'look '+named[0].id,seen)
    if(!plan.error)plan.apply()
  }
  // ---------- The list of things to do ----------
  // Every resident has one. Orders of the host stand first and cannot be refused. Wishes of
  // others are there because the resident said yes. Own work that was interrupted waits as well.
  const ripe=r=>(r.status==='waiting'||r.status==='paused')
  const root=a=>{while(a?.under)a=a.under;return a}
  function blockDetails(n,row){
    if(!row?.block)return null
    const a=s.minds[n]?.doing,paused=row.status==='paused'
    const retry=row.status==='active'&&root(a)?.row===row.id&&!!(a.pending||a.priorityDecision||a.job||a.jobs?.length||a.sent!==undefined)
    return {reason:row.block.reason,paused,retry}
  }
  const blockedText=(row,n)=>{
    const block=blockDetails(n,row)
    return block?(block.paused?'paused: ':'')+'blocked: '+block.reason+(block.retry?', trying another way':''):''
  }
  function currentBlock(n){
    const m=s.minds[n],p=s.people[n],a=root(m.doing)
    if(thinking[n]?.key==='hear'||m.pair)return
    if(a)return m.tasks.find(r=>r.id===a.row)
    const last=m.blockedOrder
    if(!last||last.superseded||last.results!==(m.results||0)||thinking[n]||p.action||p.queue.length)return
    return m.tasks.find(row=>row.id===last.id&&row.status==='paused')
  }
  function supersedeBlocked(m){if(m.blockedOrder)m.blockedOrder.superseded=true}
  function markBlocked(row,reason,tool,to){
    const counts=row.block?.counts||[],entry=counts.find(q=>q.reason===reason)
    const tries=entry?++entry.tries:1
    if(!entry)counts.push({reason,tries})
    row.block={reason,tool,to,tries,counts};changed()
    return tries
  }
  function noteStep(row,a){
    const step=a.stepResult;delete a.stepResult
    if(!row||!step)return 0
    if(!step.ok)return markBlocked(row,step.result||'The step did not work.',step.tool,step.to)
    clearBlock(row)
    return 0
  }
  function clearBlock(row){
    if(row?.block||row?.retriedBlock){delete row.block;delete row.retriedBlock;changed()}
  }
  function schedulePlan(n,row,reason){
    if(!ownerRow(row)||row.voluntary||row.status!=='paused'||hostStop(n,row.instruction||row.text))return
    if((row.planRetries||0)>=planRetries){
      delete row.manual
      closeRow(n,row.id,'failed',reason)
    }else row.planRetryAt=s.time+planDelay*(1+(row.planRetries||0))
  }
  function pauseBlocked(n,row){
    suspend(n,false,true)
    row.manual=true
    if(row.state)delete row.state.failure
    schedulePlan(n,row,row.block.reason)
    if(row.status==='failed')return
    const m=s.minds[n];m.blockedOrder={id:row.id,results:m.results||0}
    changed()
  }
  const queued=(n,privateOwner=false)=>s.minds[n].tasks.filter(r=>ripe(r)&&!r.secret&&(!privateOwner||!streamRow(r))).slice(0,6).map(r=>(r.from==='You'?(r.must?'order from your host: ':'your host asked you and you said yes: '):r.from?r.from+' asked you: ':'')+r.text)
  const can=(n,r)=>!r.goal||r.state||!clash(n,r.goal.kind,r.goal.idea)
  function addRow(n,r){
    const m=s.minds[n],row={id:'j'+(s.jobId=(s.jobId||0)+1),text:String(r.text||'').replace(/\s+/g,' ').trim().slice(0,300),from:r.from||null,...orderSource(r),must:!!r.must,status:r.status||'waiting',at:Math.round(s.time)}
    for(const k of ['plan','fin','secret','goal','state','left','ask','instruction','said','given','woke','check','choice','sharedOrder','trayWait','trayFrom'])if(r[k])row[k]=r[k]
    if(row.must)row.given=r.given??(s.orderSeq=(s.orderSeq||0)+1)
    const i=m.tasks.findIndex(q=>ripe(q)&&(ownerRow(row)?!ownerRow(q):!q.must))
    if(row.must&&i>=0)m.tasks.splice(i,0,row);else m.tasks.push(row)
    const over=m.tasks.filter(q=>!ripe(q)&&q.status!=='active');for(const q of over.slice(0,-12))if(!keptOrder(s.people[n],q.id))m.tasks.splice(m.tasks.indexOf(q),1)
    // Three pieces of interrupted free-time work are enough.
    const own=m.tasks.filter(q=>ripe(q)&&!q.from&&!q.must);for(const q of own.slice(0,-3))m.tasks.splice(m.tasks.indexOf(q),1)
    changed()
    return row
  }
  const orderAge=(m,q)=>m.orders.find(o=>o.id===q.item)?.given??q.given
  const behindMovement=(n,given)=>s.minds[n].movementGiven>given&&
    !!(s.people[n].action||s.people[n].queue.length)
  const newer=(m,given)=>m.tasks.some(r=>ownerRow(r)&&r.given>given&&runnable(r))||
    m.pending.some(q=>hostOrder(q)&&orderAge(m,q)>given)||m.orders.some(q=>ownerRow(q)&&q.given>given)
  function pause(){
    clearEyes()
    deepThoughts.cancelAll('Paused.')
    for(const n of crew())if(thinking[n]?.key==='hear'&&thinking[n].must){
      const q=s.minds[n].orders.find(q=>q.id===thinking[n].item)
      if(q)q.interrupted=true
      preempt(n)
    }
  }
  function closeRow(n,id,status,result){
    const row=s.minds[n]?.tasks.find(r=>r.id===id)
    if(!row)return null
    if(row.sharedOrder)closeSharedConsent(n,row.sharedOrder)
    row.status=status;row.result=String(result||'').slice(0,200);row.ended=Math.round(s.time);
    if(mind){settled(n,row,status);if(status==='done')taskSkill(s,n,row,ownerRow(row)&&(!row.word||dishMade(n,row)||gardenMade(s,n,row))&&!needsWords(n,row));taskClose(s,n,row,status);if(resuming[n]?.id===row.id)delete resuming[n];void flushMind(n)}
    delete row.state;delete row.plan;delete row.stepReceipts;delete row.saw;delete row.parts;delete row.why;delete row.planRetryAt;delete row.skippedWord;delete row.hand;delete row.handTold;clearBlock(row)
    if(row.sharedOrder)pruneDrawingOrders(s)
    changed();return row
  }
  // The worker calls this before publishing a new isolated route. Invalidate
  // even unsent work, including a readback waiting for the old camera.
  function modelLost(){
    places.reset()
    memory.clear();events.reset();previous.clear()
    deepThoughts.cancelAll('The model changed during this decision.')
    const connected=model()?.ready
    if(connected)together.reset(undefined,true)
    for(const n of crew()){
      const active=thinking[n]
      if(connected)cancelVoice(n)
      epoch[n]=(epoch[n]||0)+1
      delete thinking[n]
      waiting[n]=[]
      s.minds[n].pending=s.minds[n].pending.filter(q=>q.item||hostOrder(q)).map(q=>({...q,due:s.time}))
      thoughtNotices.delete(n)
      for(let a=s.minds[n].doing;a;a=a.under){
        if(active)a.pending=false
        delete a.revisit
      }
      if(s.plot?.asking===n)delete s.plot.asking
    }
    cancelBrain?.()
  }
  // The current thought is dropped. The body and the activity stay.
  function preempt(n){
    desktop?.cancel(n);screens?.forget(n);hostFiles?.forget(n)
    clearEyes(n)
    epoch[n]++;delete thinking[n];deepThoughts.cancel(n);cancelBrain?.(n)
    if(s.plot?.asking===n)delete s.plot.asking
    for(let a=s.minds[n].doing;a;a=a.under){
      const thread=a.pending&&openThread.get(a)
      if(thread)a.revisit={...thread,due:s.time}
      openThread.delete(a);a.pending=false
    }
  }
  const longer=['draw','build','site','computer','invent','music','hoops','garden','football','task']
  function pauseSession(n){
    // Stop at a motor boundary so an accepted stroke or a completed step stays accepted.
    if(s.people[n].action||s.people[n].queue.length||!sessionLimit(s.minds[n]))return false
    const row=suspend(n)
    if(row){row.manual=true;row.result='session limit'}
    changed();return true
  }
  // Put the current work aside. Long work is kept and can go on later.
  function suspend(n,forget,keepOrder){
    const m=s.minds[n],a=m.doing
    if(!forget)interruptedLaps(s,n)
    pauseProgress(s,n,a)
    preempt(n);halt(s,n);m.aside=false
    if(m.pair){
      const invited=keepOrder&&m.tasks.find(r=>r.id===m.pair.goal.data.row)
      if(invited){delete m.pair;invited.status='paused';invited.left=s.time}
      else leavePair(n,'An interruption ended the invitation.')
    }
    if(!a)return
    const top=root(a),row=m.tasks.find(r=>r.id===top.row)
    if(!forget&&row)noteStep(row,a)
    // A body result may have landed since the last life step.
    if(!forget&&row?.must&&row.status==='active')witness(s,n,row)
    const keep=!forget&&!!(row||a.under||longer.includes(a.kind)||a.mine&&!a.guest)
    if(a.with||!keep){while(m.doing){const b=m.doing;finishDoing(s,n,false);if(b.with&&m.doing&&keep)break}}
    // A paired order needs a new invitation before using its saved progress again.
    const state=m.doing||keepOrder&&row?.goal&&a.with&&!a.under&&a;m.doing=null
    if(!state){if(row)closeRow(n,row.id,'stopped','Something newer came first');return}
    for(let b=state;b;b=b.under){b.sent=undefined;b.fails=0;delete b.failed;delete b.tried;if(b.kind==='draw'){b.owned=false;b.wish=b.board||b.wish}}
    // The step may belong to the task under an activity it started.
    for(let b=state;b;b=b.under)if(b.nextStep&&b.nextStep===m.nextStep)m.nextStep=''
    if(row){row.status='paused';row.state=state;row.left=s.time}
    else if(a.ask&&demo())again(n,a)
    else{
      const made=addRow(n,{text:catalog[state.kind].label.toLowerCase()+(state.title||state.idea?' “'+(state.title||state.idea)+'”':''),status:'paused',state,left:s.time,secret:root(state).secret,...orderSource(root(state))})
      setAside(n,made,state);return made
    }
    setAside(n,row,state)
    return row
  }
  // The checkpoint goes to the store. From here on the prompt carries nothing of this work until it returns.
  function setAside(n,row,state){
    if(!row||!mind)return
    taskCheckpoint(s,n,row,state,{station:machineOf(s.minds[n],row,state)==='printer'?printerStatus(s):''})
    row.ctx=true;if(resuming[n]?.id===row.id)delete resuming[n]
    void flushMind(n)
  }
  // Two model stops earn one fresh action plan, never another hearing loop.
  // Reuse the panel path without renewing the host's original priority.
  function retryPlan(n){
    const m=s.minds[n]
    let row
    for(const q of m.tasks)if(Number.isFinite(q.planRetryAt)&&ownerRow(q)&&q.manual&&q.status==='paused'&&
      (!row||q.given>row.given))row=q
    if(!row||row.planRetryAt>s.time||m.stoppedUntil>s.time||m.pair||engaged(n)||behindMovement(n,row.given)||overtaken(n,row))return
    if(m.pending.some(q=>hostOrder(q)&&orderAge(m,q)>row.given)||m.orders.some(q=>ownerRow(q)&&q.given>row.given&&!parked(n,q)))return
    if(wake(n))row.woke=true
    row.planRetries=(row.planRetries||0)+1
    together.reset(n);playTask(n,row,false)
  }
  // The full plan and a verified short acknowledgement both settle a wake.
  // A manual row with a live deadline will replan itself, unlike a panel hold.
  function retireSleeps(n,row){
    if(sleepIntent(n,row)!=='wake')return
    const m=s.minds[n]
    for(const old of m.tasks){
      if(!(old.given<row.given)||old.manual&&!Number.isFinite(old.planRetryAt)||sleepIntent(n,old)!=='sleep')continue
      // A short acknowledgement can arrive during the walk to the bench.
      // Leave a witnessed nap to finish its own cleanup and receipt.
      if(old.status==='active'&&root(m.doing)?.row===old.id){
        if(m.doing.woken&&old.saw?.slept)continue
        suspend(n);rest[n]=hold[n]=0
      }
      if(ripe(old)&&!(old.state?.woken&&old.saw?.slept))closeRow(n,old.id,'stopped','A newer order came first.')
    }
  }
  function perform(n,row){
    const m=s.minds[n]
    supersedeBlocked(m)
    delete row.planRetryAt
    if(!row.state){delete row.received;delete row.saw;delete row.again;delete row.handTold;delete row.word;delete row.why;delete row.result}
    if(row.must){
      const said=row.check||row.instruction||row.text
      row.parts=orderParts(s,n,said).parts
      if(ownerRow(row)&&handOver(s,n,said))row.hand=true;else delete row.hand
    }
    retireSleeps(n,row)
    row.status='active';delete row.soon;delete row.manual;delete row.voluntary
    if(row.state&&row.ctx&&mind){
      keepRow(m,{type:'task',id:row.id,status:'open',at:Math.round(s.time)})
      resuming[n]={id:row.id,turns:2};void flushMind(n)
    }
    if(row.state){
      if(row.goal&&row.state.with&&catalog[row.state.kind].duo){
        const goal=row.goal
        return pair(n,{...goal,...orderSource(row),host:row.must,ask:row.ask,data:{...goal.data,must:row.must,row:row.id}})
      }
      // Keep the order's own evidence, skipping actions of whoever interrupted it.
      if(row.saw){row.saw.seen=m.results||0;delete row.saw.last}
      const a=row.state;delete row.state
      if(row.result==='session limit'){renewWorkSession(a);delete row.result}
      for(let b=a;b;b=b.under){
        const elapsed=s.time-(row.left??s.time)
        b.at+=elapsed;if(b.since!=null)b.since+=elapsed;delete b.here
      }
      m.doing=a;Object.assign(root(a),orderSource(row),{row:row.id})
    }else if(row.goal){
      const goal={...row.goal,...orderSource(row),host:row.must,secret:row.secret,ask:row.ask,data:{...row.goal.data,must:row.must,row:row.id}}
      if(catalog[goal.kind].duo&&!goal.data.authorizedPeer){
        if(!goal.data.with||goal.secret)return closeRow(n,row.id,'failed','A partner must agree to start together.')
        return pair(n,goal)
      }
      start(n,goal)
      if(!m.doing)return closeRow(n,row.id,'failed','Activity unavailable')
      m.doing.row=row.id
    }else start(n,{kind:'task',idea:row.text,...orderSource(row),host:row.must,tries:1,secret:row.secret,data:{must:row.must,from:row.from&&row.from!=='You'?row.from:null,row:row.id,jobs:row.plan||[],fin:!!row.fin,
      log:row.said?['- said: “'+row.said+'”']:[],...(row.said?{voiced:1,voicedLast:row.said}:{})}})
    delete row.plan;delete row.said;changed()
  }
  // Ask again from the restored work. A concrete activity keeps its own
  // controls and progress, so its decision is whether to resume it.
  function decidePriority(n,a){
    const row=s.minds[n].tasks.find(r=>r.id===root(a).row)
    if(!row||demo()){delete a.priorityDecision;return}
    if(a.kind==='task')decide(n,'act',true)
    else{
      const resume='resume '+catalog[a.kind].label.toLowerCase(),pause='leave paused'
      const options=residentControls(row)?[resume,pause]:[resume]
      workTurn(n,a,'step',{spot:'The host moved this work to the front: '+row.text,options},r=>{
        if(!options.includes(r.next))return
        delete a.priorityDecision
        if(r.next===pause){suspend(n,false,true);row.manual=true;row.result='Paused by '+n;row.voluntary=true;changed()}
      })
    }
  }
  // The host took his last open order back in his own words. It ends here and never comes up again.
  function replaceOlder(n,row){
    const m=s.minds[n],open=[...m.tasks.filter(q=>ownerRow(q)&&(ripe(q)||q.status==='active')),...m.orders.filter(ownerRow)]
    const old=open.filter(q=>q!==row&&q.given<row.given).sort((a,b)=>b.given-a.given)[0]
    if(!old)return false
    // “No, …” right after a later order ended is about that one. Older work behind it stays open.
    if(m.tasks.some(q=>ownerRow(q)&&q.given>old.given&&q.given<row.given&&s.time-q.ended<15))return false
    return replaceRow(n,old)
  }
  // An interrupted trip or seat that this newer order contradicts does not resume. Orders that were only
  // lined up and never begun (their body did nothing yet) are a list of errands and are all still done.
  function replaceContradicted(n,row){
    const words=q=>q.check||q.instruction||q.wish||q.text,m=s.minds[n]
    for(const old of m.tasks.filter(q=>q!==row&&ownerRow(q)&&(q.saw?.last||q.saw?.did?.length)&&!q.goal&&!q.sharedOrder&&q.given<row.given&&(ripe(q)||q.status==='active')))
      if(contradictsOrder(s,n,words(old),words(row)))replaceRow(n,old)
  }
  function replaceRow(n,old){
    const m=s.minds[n]
    let gone=old
    if(m.orders.includes(old)){
      m.pending=m.pending.filter(q=>q.item!==old.id);waiting[n]=(waiting[n]||[]).filter(q=>q.retry?.item!==old.id)
      settle(n,old)
      gone=addRow(n,{text:old.wish||old.text,...hearingFrom(old),must:true,secret:old.secret,given:old.given})
    }else if(old.status==='active')suspend(n)
    closeRow(n,gone.id,'stopped','Replaced by your newer order')
    return true
  }
  // The host's word. It goes first, unless the host wants it afterwards.
  function order(n,{text,steps,fin,when='now',secret,goal,soft,from='You',sourceKind='owner',sourceName='You',instruction,said,given,check,woke:wasWoken,choice,sharedOrder,promoted,replaces}){
    if(!soft)given??=s.orderSeq=(s.orderSeq||0)+1
    const m=s.minds[n],row=addRow(n,{text,from,sourceKind,sourceName,must:!soft,plan:steps,fin,secret,goal,instruction,said,given,check,choice,sharedOrder})
    // A hand-authored open session still needs its next turn after the
    // first result. Keep explicit false distinct from an omitted flag.
    if(fin===false&&!instruction)row.fin=false
    if(!ownerRow(row)&&ownerOutstanding(n)&&(!promoted||when==='after'))return row
    if(ownerRow(row))supersedeBlocked(m)
    if(replaces&&ownerRow(row)&&replaceOlder(n,row)&&!overtaken(n,row))when='now'
    if(when!=='after'&&ownerRow(row)&&!goal)replaceContradicted(n,row)
    // An older hearing can return after the wake order has already finished.
    if(sleepIntent(n,row)==='sleep'&&m.tasks.some(q=>q.given>given&&
       ['active','done'].includes(q.status)&&sleepIntent(n,q)==='wake')){
      return closeRow(n,row.id,'stopped','A newer order came first.')
    }
    if(wasWoken||when!=='after'&&ownerRow(row)&&wake(n))row.woke=true
    delete m.stoppedUntil
    if(row.must&&(behindMovement(n,row.given)||m.pending.some(q=>hostOrder(q)&&orderAge(m,q)>row.given)))return row
    rest[n]=hold[n]=0
    const owner=ownerRow(row),afterWork=owner?m.doing&&!streamRow(root(m.doing))||ownerPair(m):m.doing||m.pair
    if(when==='after'&&(afterWork||m.tasks.some(r=>r!==row&&ripe(r)&&(owner?ownerRow(r):r.must))))return row
    if(!soft)together.reset(n)
    m.tasks.splice(m.tasks.indexOf(row),1);m.tasks.unshift(row)
    if(goal&&clash(n,goal.kind,goal.idea)){
      row.soon=true
      live(s,n,'That place is in use. The request is waiting.')
      return row
    }
    // A panel instruction taking over a live hearing needs its own plan
    // before that interrupted question can use the resident's next turn.
    const planFirst=row.must&&!steps&&!goal&&thinking[n]?.key==='hear'
    suspend(n);perform(n,row)
    if(planFirst&&m.doing?.row===row.id&&ready()&&!engaged?.(n))decide(n,'act')
    return row
  }
  // Several can do these side by side, each with a plan of their own. In everything else that is
  // not made for two, a companion is only somebody nearby and nothing depends on them.
  const shared=new Set(['draw','site','football','build','music'])
  // Places for one person. Naming somebody here never sends them there as well.
  // A rest without an end inside an order. It lasts as long as nothing else is asked for: a newer
  // order ends it at once, an older one that was interrupted after five minutes, and half an hour
  // is the longest. Then the resident is asked again and may well rest on.
  function endOpenRest(n){
    const m=s.minds[n],a=m.doing
    if(a?.kind!=='rest'||!a.openEnd||a.since===undefined||a.stay===false)return
    const long=s.time-a.since,mine=m.tasks.find(q=>q.id===root(a).row)
    const other=m.tasks.find(q=>q!==mine&&q.must&&ripe(q)&&runnable(q)&&can(n,q)&&(long>=300||(q.given||0)>(mine?.given||0)))
    if(!other&&long<1800)return
    a.stay=false;renewWorkSession(a)
    a.over=other?'You were awake the whole time. This rest had no end, and another order waits.':'You were awake for half an hour. This rest had no end, so you are asked again.'
  }
  // One activity as a step of a bigger task. The task goes on when it is over.
  function nest(n,r){
    const {kind,idea}=r,m=s.minds[n],parent=m.doing,must=!!root(parent).must
    const back=why=>{m.doing=parent;parent.log.push('- '+catalog[kind].label.toLowerCase()+': not possible now. '+why);parent.stepResult={ok:false,tool:'activity:'+kind,result:why};parent.jobs=[];parent.fin=false;parent.then=null}
    const row=m.tasks.find(q=>q.id===root(parent).row),group=kind==='draw'&&s.drawingOrders?.[row?.sharedOrder]
    parent.spent=s.time-parent.at;parent.sent=undefined
    if(!group&&clash(n,kind,idea))return back('Somebody is using that place')
    let data
    try{data=selection(n,kind,r)}catch(e){return back(e.message)}
    if(must&&kind==='rest'&&!data.seconds)data.openEnd=true
    const goal=goalFor(kind,idea,{...orderSource(root(parent)),host:must,secret:parent.secret,data:{...data,must}})
    if(data.with&&goal.secret)return back('A private instruction cannot be sent to another person.')
    if(catalog[kind].duo){if(!data.with)return back('A partner was not selected.');return pair(n,goal)}
    m.doing=null
    if(!start(n,goal))return back('It could not start')
    m.doing.under=parent
    if(group){
      const peer=data.with&&group.members.includes(data.with)?data.with:group.members.find(k=>k!==n)
      if(!peer)return
      m.doing.sharedOrder=row.sharedOrder
      if(!group.consent[n]){
        group.consent[n]='asking'
        queueSharedAsk(n,row,group)
      }
    }else if(data.with&&shared.has(kind))invite(n,data.with,kind,idea)
  }
  function invite(n,mate,kind,idea){
    const text=catalog[kind].label.toLowerCase()+(idea?' “'+idea+'”':'')+' together with '+n
    const a=s.minds[n].doing,ink=kind==='draw'&&drawingIntent(s,n,a)
    const goal=goalFor(kind,idea,{data:{with:n,...(ink?{side:'right',...(ink.keepSheet?{...ink,pick:a.pick}:{})}:{}),...(kind==='site'?{guest:true}:{})}})
    s.minds[mate].asks.push({from:n,at:s.time,text,goal})
  }
  // A duo has no first step until both have opted in. Keep only an id on
  // the invitation, so a late yes cannot start a different activity.
  function pair(n,goal){
    const mate=goal.data?.with
    if(!mate||!s.minds[mate]||mate===n||goal.secret)throw Error('A partner is required for this activity.')
    const id=++s.serial
    s.minds[n].pair={id,goal,mate};invitedAt[n]=voiceTime
    s.minds[mate].asks.push({from:n,at:s.time,pair:id,text:catalog[goal.kind].label+' with '+n+(goal.idea?' — '+goal.idea:'')})
  }
  function leavePair(n,reason){
    const m=s.minds[n],id=m.pair?.goal.data.row
    delete m.pair
    if(id)closeRow(n,id,'stopped',reason)
    else if(m.doing){
      const a=m.doing;a.log??=[];a.log.push('- '+reason);a.jobs=[];a.fin=false;a.then=null
    }else rest[n]=s.time+6*Math.max(1,pace(s))
    live(s,n,reason)
  }
  // Count only time without an answer path. Legacy saves have no timestamp.
  function recoverInvitation(n,other){
    const m=s.minds[n],p=m.pair
    const matches=q=>q?.pair===p.id&&q.from===n
    const deferred=t=>matches(t.original)||matches(t.data)||matches(t.retry?.data)
    if(other.asks.some(matches)||matches(thinking[p.mate]?.invitation)||
       waiting[p.mate]?.some(deferred)||other.pending.some(deferred)){
      delete p.orphanSince
      return
    }
    for(let a=other.doing;a;a=a.under){
      if(a.revisit&&deferred(a.revisit)){delete p.orphanSince;return}
    }
    if(!Number.isFinite(p.orphanSince)||p.orphanSince>s.time)p.orphanSince=s.time
    if(s.time-p.orphanSince<45)return
    retireInvitation(n,'Invitation expired without an answer.')
  }
  // An invitation sent as a step of a task. Only nest() sets must without a row.
  const nested=p=>!!p&&p.goal.data.must!==undefined&&!p.goal.data.row
  // The task that sent the invitation hears why it ended and is asked again, as after a no.
  // Anything else in hand is unrelated and keeps its steps.
  function retireInvitation(n,reason){
    const m=s.minds[n],p=m.pair
    if(m.doing&&nested(p)){leavePair(n,reason);return changed()}
    delete m.pair
    const id=p.goal.data.row
    if(id&&root(m.doing)?.row!==id)closeRow(n,id,'stopped',reason)
    live(s,n,reason)
    changed()
  }
  function join(n,joining=true){
    const m=s.minds[n],invitation=m.pair,{mate,goal,accepted}=invitation,other=s.minds[mate]
    if(accepted){
      // Owner work may never end by itself, so an accepted invitation it holds back expires with a
      // reason. A mate who finishes work of their own is waited for, as in the released game.
      const theirs=other&&m.doing&&nested(m.pair)&&nested(other.pair)&&other.pair.mate===n&&other.pair.accepted?other.doing:null
      const held=!ownerPair(m)&&ownerOutstanding(n)||!!other&&ownerOutstanding(mate,root(theirs)?.row)
      if(!held||!Number.isFinite(invitation.acceptedAt)||invitation.acceptedAt>s.time)invitation.acceptedAt=s.time
      if(s.time-invitation.acceptedAt>=45)return retireInvitation(n,'Invitation expired before both residents were free.')
    }
    if(!joining)return
    if(!other)return retireInvitation(n,'The invited resident is no longer here.')
    if(!accepted)return recoverInvitation(n,other)
    // Both said yes to an invitation from the other's task. Each task only stands by for the
    // other, so neither would ever end. This one begins with both tasks kept under it. The
    // mate's own accepted invitation stays and follows when this resident's task is over.
    const standing=m.doing&&nested(m.pair)&&nested(other.pair)&&other.pair.mate===n&&other.pair.accepted?other.doing:null
    if(!ownerPair(m)&&ownerOutstanding(n)||ownerOutstanding(mate,root(standing)?.row))return
    if(standing)other.doing=null
    if(other.doing||thinking[mate]||!open(s,mate)){if(standing)other.doing=standing;return}
    const parent=m.doing
    delete m.pair
    let a=start(n,{...goal,data:{...goal.data,authorizedPeer:true}})
    const row=goal.data.row&&m.tasks.find(r=>r.id===goal.data.row)
    if(a&&row?.state){
      const saved=row.state,elapsed=s.time-(row.left??s.time)
      saved.at+=elapsed;if(saved.since!=null)saved.since+=elapsed;delete saved.here
      if(row.saw){row.saw.seen=m.results||0;delete row.saw.last}
      a=m.doing=saved;delete row.state
    }
    if(a&&row?.renewed&&a.mine){a.priorityDecision=true;if(!engaged(n))decidePriority(n,a)}
    if(a&&parent)a.under=parent
    if(standing){if(a)other.doing.under=standing;else other.doing=standing}
    if(!a){
      m.doing=parent
      if(goal.data.row)closeRow(n,goal.data.row,'failed','Could not start together.')
      live(s,n,'Could not start together.')
    }
  }
  // ---------- Listening ----------
  // An order never waits for the end of a sleep: a sleeper hears nothing, so it wakes first.
  function wake(n){
    if(!sleeping(s.people[n]))return false
    const asleep=!!s.people[n].asleep
    let a=s.minds[n]?.doing
    while(a&&a.kind!=='nap')a=a.under
    if(a){
      a.woken='your host gave you an order';a.step=1
      // A witnessed nap was already delivered, even if the plan was open.
      // Let it stand up and report the interruption without asking to nap again.
      const parent=a.under,row=parent?.row&&s.minds[n].tasks.find(q=>q.id===parent.row)
      if(asleep&&parent?.kind==='task'&&!parent.under&&sleepIntent(n,row)==='sleep'){
        witness(s,n,row)
        parent.fin=true;parent.jobs=[]
      }
    }
    halt(s,n)
    if(asleep)live(s,n,'You were asleep. An order of your host woke you.')
    return asleep
  }
  // Everything the host says stands in m.orders until the mind has decided about it. The list
  // is saved with the world, so a busy model, a lost link or a new start cannot drop an order.
  // The mind answered “later”. Such an order holds nobody up, least of all a newer one.
  const parked=(n,q)=>q.state==='asked'&&thinking[n]?.item!==q.id&&s.minds[n].pending.some(t=>t.item===q.id&&t.due>s.time)
  const eligibleHearing=(n,q)=>{
    const item=q?.item?s.minds[n].orders.find(r=>r.id===q.item)||q:q
    if(item?.kind==='hear'||!item?.kind&&item?.channel!==undefined){
      if((streamRow(item)||!item.must)&&sleeping(s.people[n]))return false
    }
    return !streamRow(item)||item.renewed||!ownerOutstanding(n)
  }
  const ordered=n=>!!s.minds[n].orders?.some(q=>q.must&&eligibleHearing(n,q)&&!parked(n,q))
  const listening=n=>ordered(n)||quick.attentive(n)
  const pressing=(n,active)=>!!s.minds[n].orders?.some(q=>q.must&&eligibleHearing(n,q)&&!(active?.given>q.given)&&!parked(n,q)&&(q.state!=='waiting'||q.due-s.time<=1))
  function entry(n,q){
    const seq=s.orderSeq=(s.orderSeq||0)+1
    const item={id:'w'+seq,seq,given:seq,state:'waiting',...q,...orderSource(q),must:!!q.must,secret:q.channel!=='Room',at:s.time,due:0,tries:0,eye:0,bad:0,void:0}
    s.minds[n].orders.push(item);return item
  }
  // An order heard late never takes the place of one the host gave after it.
  const overtaken=(n,item)=>s.minds[n].tasks.some(q=>q.must&&(!ownerRow(item)||ownerRow(q))&&runnable(q)&&q.given>(item.given??item.seq))
  function settle(n,item){
    const m=s.minds[n]
    if(!item||!m?.orders.includes(item))return
    m.orders=m.orders.filter(q=>q!==item);changed()
  }
  function heldBack(n,item,why){
    const kind=retryKind(why)
    if(!kind||(item[kind]||0)>=patience[kind])return false
    item.tries++;if(kind!=='wait')item[kind]=(item[kind]||0)+1
    item.due=s.time+(kind==='wait'||kind==='void'?Math.min(30,2**Math.min(item.tries,5)):kind==='eye'?.2:1)
    item.state='waiting';item.why=waitingWords(why)
    changed();return true
  }
  const planningTurn=m=>{
    const a=m.doing
    if(a?.priorityDecision)return m.tasks.find(row=>row.id===root(a).row)
    return a?.must&&m.tasks.find(row=>row.id===a.row&&(heardDuringWork.has(a)||row.renewed&&!a.turn))
  }
  function ripeQuestion(n,q,planning){
    const m=s.minds[n],age=q.must&&orderAge(m,q)
    return eligibleHearing(n,q)&&!(q.must&&(planning?.given>age||behindMovement(n,age)))&&s.time>=q.due&&
      (q.kind!=='choose'||!m.doing)&&!(q.kind==='hear'&&!q.must&&sleeping(s.people[n]))
  }
  const orderRetry=n=>(waiting[n]||[]).findIndex(q=>q.retry?.item&&q.retry.must&&eligibleHearing(n,q.retry))
  // The next one in the order given. An Ask waits until no order is left.
  function eligibleOrder(n,planning,preferred,inProgress){
    const list=s.minds[n]?.orders
    if(!list?.length)return
    // A short pause keeps the order given. During a longer one the next order is heard.
    let next
    for(const q of preferred?[preferred]:list.filter(q=>q.must)){
      // A built-in command runs on the body without a task row. Keep
      // older work visible, but allow newer host instructions to pass it.
      // A planning turn outranks older hearings only. Newer orders block
      // the active task in pressing(), so they must be free to run here.
      if(!eligibleHearing(n,q)||(inProgress&&inProgress===q.id)||planning?.given>q.given||parked(n,q)||behindMovement(n,q.given))continue
      if(q.state==='asked')return
      if(q.due<=s.time){next=q;break}
      if(q.due-s.time<=1)return
    }
    if(!next&&!preferred&&!planning&&!ordered(n))next=list.find(q=>!q.must&&eligibleHearing(n,q)&&!behindMovement(n,q.given)&&q.state==='waiting'&&q.due<=s.time)
    return next
  }
  function nextOrder(n,planning,preferred){
    if(!s.minds[n]?.orders?.length||demo()||!ready()||thinking[n])return false
    orphanOrders(n)
    const next=eligibleOrder(n,planning,preferred)
    if(!next)return false
    next.state='asked'
    hear(n,next.channel,next.text,next.to,{item:next,must:next.must,viewer:next.viewer,data:{wish:next.wish,wordsOnly:next.wordsOnly,stopped:next.stopped}})
    return true
  }
  function nextMindOrder(n){
    // Use the same queue priority without repairing, taking or starting any entries.
    if(demo())return
    const m=s.minds[n],planning=planningTurn(m)
    const text=q=>q?.kind==='hear'&&(q.item?m.orders.find(o=>o.id===q.item)?.text:q.data?.text)
    const pendingOrder=m.pending.find(q=>q.must&&ripeQuestion(n,q,planning))
    if(pendingOrder)return text(pendingOrder)||undefined
    const w=waiting[n]?.[orderRetry(n)],retry=w?.retry.due<=s.time&&w.valid()?w.retry:undefined
    if(retry?.must)return text(retry)||undefined
    const order=eligibleOrder(n,planning,undefined,thinking[n]?.item)
    if(order?.must)return order.text
    const pending=m.pending.find(q=>q.item&&ripeQuestion(n,q,planning))
    if(pending)return text(pending)||undefined
    if(w)return text(retry)||undefined
    return order?.text
  }
  // Whatever ended a turn, an order that nobody is asking about goes back into the line.
  function orphanOrders(n){
    for(const {id} of (s.minds[n].orders||[]).filter(q=>q.state==='asked')){
      if(thinking[n]?.item===id||s.minds[n].pending.some(q=>q.item===id)||waiting[n]?.some(q=>q.retry?.item===id))continue
      Object.assign(s.minds[n].orders.find(q=>q.id===id),{state:'waiting',due:s.time})
    }
  }
  // A solo walk must not change the starting pose while the mind interprets
  // a host order. Only its answer can put the activity aside. A fragment
  // stays open for its continuation, a deferred retry lets the walk resume.
  setWalkHold(s,n=>{
    const m=s.minds[n],a=m.doing,p=s.people[n]
    if(!a?.mine||a.sent===undefined||a.row||a.under||a.must||a.host||a.secret||a.ask||a.request||a.from)return
    if(a.with||a.mate||a.guest||m.aside||m.pair||roomFor(s,n)||together.status(n))return
    if(m.movementGiven||p.sharedGrip||p.offer||p.ride||p.air||p.fall||p.brace)return
    return ready()&&!engaged?.(n)&&m.orders.some(q=>q.must&&!q.viewer&&!q.wish&&
      !parked(n,q)&&(q.half||q.due<=s.time))
  })
  function hear(n,channel,text,to,thread,stage,voice=s.settings.manner){
    const manner=typeof voice==='object'&&voice?voice.manner??s.settings.manner:voice
    if(!s.minds[n]||channel!=='Room'&&channel!==n)return
    // Permission is heard like a question: they may answer, and nothing has to follow from it.
    const freed=!thread&&!stage&&releases(s,n,text)
    const secret=channel!=='Room',must=thread?thread.item?.must??thread.must:stage?stage.mode==='order':manner!=='ask'&&!freed,m=s.minds[n]
    if(!thread){
      // Somebody spoke to them: words said before this may be said again.
      delete begunWords[n]
      const viewer=stage?(stage.user||'Viewer'):undefined,provenance=stage?streamSource(viewer):ownerSource
      if(!viewer){supersedeBlocked(m);events.noteHost(n);hostFirst(n,channel)}
      if(must&&!viewer&&hostStop(n,text))return stop(n)
      if(!viewer)hostHeard?.(m,text)
      if(!viewer)live(s,n,'Your host '+(secret?'told only you, private':'said to '+(to||'you'))+': “'+text+'”',420,secret)
      if(freed){releaseOrders(n);live(s,n,'Your host released you: you are free.',420,secret)}
      // A newer question takes the place of an older one in the same channel. An order never does.
      if(!must)m.orders=m.orders.filter(q=>q.must||q.channel!==channel||q.viewer!==viewer)
      entry(n,{text,to,channel,must,wish:stage?.text,viewer,...provenance,...(voice?.spoken?{spoken:true}:{}),sharedOrder:voice?.sharedOrder})
      if(voice?.spoken)quick.heard(n)
      const now=thinking[n]
      // A paused or expired question has no usable answer. Let a fresh instruction go first.
      if(must&&!viewer&&!ready())m.orders.at(-1).interrupted=true
      if(must&&!viewer&&ready()&&(!now||now.retrying)){
        if(now?.retrying)preempt(n)
        if(m.orders.some(q=>q.interrupted))m.orders.unshift(m.orders.pop())
      }
      if(now&&(!viewer||!ownerOutstanding(n))&&!(now.key==='hear'&&now.must&&(!now.viewer||viewer))&&
        (must||now.key==='choose'||now.key==='hear'&&now.channel===channel&&(!viewer||now.viewer)))preempt(n)
      // While he speaks, a thought that somebody has for themselves makes room for his sentence. Work on an order never does.
      if(voice?.spoken&&!thinking[n]&&places.full()){
        const own=crew().find(k=>thinking[k]&&thinking[k].key!=='hear'&&!thinking[k].must&&!root(s.minds[k].doing)?.must)
        if(own)preempt(own)
      }
      if(!nextOrder(n))changed()
      return
    }
    const viewer=thread.item?.viewer||thread.viewer||(streamRow(thread.item)?thread.item.sourceName||'Viewer':undefined),wish=thread.item?.wish??thread.data?.wish
    const item=thread.item||entry(n,{text,to,channel,must,wish,viewer,state:'asked',...(viewer?streamSource(viewer):ownerSource)})
    const provenance=hearingFrom(item)
    const owner=ownerRow(item),source=streamRow(item)?'viewer':'host'
    delete item.why;delete item.interrupted
    for(const k of ['wordsOnly','stopped'])item[k]=thread.data?.[k]??item[k]
    if(owner&&wake(n))item.woke=true
    const woke=!!item.woke
    const end=(why,failed)=>{
      if(failed&&heldBack(n,item,why))return
      settle(n,item)
      if(!must)return
      const row=addRow(n,{text:wish||text,...provenance,must:true,secret,given:item.given??item.seq,status:'paused',...(woke?{woke:true}:{})})
      // Keep the whole request for a later panel retry, including a failed hearing.
      if(!viewer&&(wish||text)!==row.text)row.instruction=String(wish||text).slice(0,1800)
      row.manual=true;row.result=failed?'No decision: '+(retryKind(why)==='void'?'the model gave no usable answer.':why):noPlan
      if(failed&&retryKind(why))schedulePlan(n,row,row.result)
      if(!failed)row.planRetryAt=why==='Model stop'&&!viewer?s.time+planDelay:null
    }
    const orderObstacle=must&&owner&&missingOrderThing(s,n,wish||text),wordsRequired=must&&orderNeedsWords(s,n,wish||text),orderConflict=must&&conflictFact(n,wish||text)
    const data={text,to,free:!must,doing:m.doing?doingText(s,n):'',history:history(n,channel),queue:queued(n),wordsOnly:item.wordsOnly,stopped:item.stopped,
      ...(orderObstacle?{orderObstacle:orderObstacle.fact}:{}),...(wordsRequired?{wordsRequired}:{}),...(orderConflict?{orderConflict}:{}),...(woke?{woke:true}:{})}
    // A short spoken sentence is decided from the words and the body alone, without the picture.
    const short=source==='host'&&!orderObstacle&&!orderConflict&&!thread.help&&!thread.considered&&quick.fits(n,item)?quick.batch(n,item):null
    const target=short&&(root(m.doing)||s.people[n].action)
    offer(n,'hear',data,r=>{
      if(short)return quickly(n,short,r,target)
      if(!must&&r.kind==='order')throw Error('An Ask cannot authorize an Order.')
      if(r.remember){
        remember(n,r.remember,secret)
        const revision=m.archiveSearchRev=(m.archiveSearchRev||0)+1,forgetRevision=m.forgetRevision||0
        if(archive)archive('search',{owner:m.residentId,word:r.remember,limit:5,includePrivate:secret}).then(result=>{
          if(s.minds[n]===m&&m.archiveSearchRev===revision&&(m.forgetRevision||0)===forgetRevision){m[secret?'privateArchiveRecall':'archiveRecall']=(result.rows||[]).slice(0,5);changed()}
        }).catch(e=>{if(s.minds[n]===m&&m.archiveSearchRev===revision){m.archiveError=String(e.message||e).slice(0,120);changed()}})
      }
      if(r.forget)forgetMemoryNow(n,r.forget)
      const heldReply=r.reply&&otherOrderWord(s,n,item,null,r.reply)
      if(heldReply){r.reply='';delete r.express;delete r.tone}
      // A question and an order for a thing that is not here end in words. Any other refusal may stay silent.
      if(r.kind==='cannot'&&(orderObstacle||wordsRequired)&&!plain_(r.reply)||
         wordsRequired&&r.kind==='talk'&&!heldReply&&!plain_(r.reply)&&!plain_(data.wordsOnly))throw Error('Invalid decision')
      if(r.kind==='stop'){
        if(!must)return
        if(!owner)return end('No plan')
        // Only the host can stop work. A bare model stop is a non-answer.
        // Keep other orders intact, including the active task and late replies.
        if(data.stopped||data.wordsOnly){
          if(!viewer&&hostStop(n,text))settle(n,item)
          else end(data.stopped?'Model stop':'No plan')
        }else{
          item.stopped=true
          m.pending.push({kind:'hear',id:++s.serial,at:s.time,due:s.time,source,channel,must,viewer,item:item.id,...orderSource(item),
            considered:true,data:{text,to,wish,stopped:true}})
        }
        return
      }
      if(r.kind==='cannot'){
        if(must){const row=addRow(n,{text:wish||text,...provenance,must:true,secret,given:item.given??item.seq,...(woke?{woke:true}:{})});closeRow(n,row.id,'failed',r.reason||r.reply||'Unable to carry this out')}
        settle(n,item)
        return
      }
      if(r.kind==='no'){if(must)end('No plan');else settle(n,item);return}
      // Words for an order that can be seen to be done or not are never the end of it at once.
      const visible=must&&(item.moves||orderParts(s,n,text).parts.length)
      // No inference about the meaning of speech. One receipt for a words-only
      // Order, in its original channel. A second talk or silence closes it.
      if(must&&r.kind==='talk'&&r.reply&&!data.wordsOnly&&(!r.finished||visible)){
        m.pending.push({kind:'hear',id:++s.serial,at:s.time,due:s.time,source,channel,must,viewer,item:item.id,...orderSource(item),
          considered:true,data:{text,to,wish,wordsOnly:r.reply.slice(0,320)}})
        return
      }
      if(r.kind==='order'||r.kind==='yes'||heldReply&&r.kind==='talk'){
        const promoted=!!item.renewed,when=(owner||promoted?overtaken(n,item):ownerOutstanding(n)||must&&overtaken(n,item))?'after':promoted?'now':r.when
        const replyWords=plain_(r.reply)||plain_(data.wordsOnly),onlyLooking=Array.isArray(r.steps)&&r.steps.length>0&&r.steps.every(step=>['look','examine','wait'].includes(step?.do))
        const finished=!!r.steps?.length&&r.finished&&(!wordsRequired&&!(must&&onlyLooking&&asksWords(n,wish||text))||replyWords||r.steps.some(step=>step.do==='say'&&plain_(step.text)))
        settle(n,item)
        const row=order(n,{text:viewer?wish||text:r.task||text,instruction:must?String(wish||text).slice(0,1800):undefined,
          ...provenance,steps:r.steps,fin:finished,when,secret,given:item.given??item.seq,soft:!must,woke,choice:!!viewer&&!must,promoted,
          said:replyWords||undefined,replaces:replacesOrder(s,n,text)})
        if(heldReply)row.skippedWord=true
        return row
      }
      if(visible){const row=addRow(n,{text:wish||text,...provenance,must:true,secret,given:item.given??item.seq,...(woke?{woke:true}:{})});closeRow(n,row.id,'failed',n+(r.reply||data.wordsOnly?' only answered with words.':' did nothing about it.'))}
      settle(n,item)
    },{channel,must,source,viewer,original:{text,to,...(wish?{wish}:{}),wordsOnly:data.wordsOnly,stopped:data.stopped},thread,item,blind:item.eye>=2,end,quick:short})
    if(thinking[n]?.key==='hear'){
      Object.assign(thinking[n],{channel,must,viewer})
      // The answer depends on every sentence in this turn, including
      // corrections that are still shown as waiting in the panel.
      if(short?.length>1)thinking[n].batch=short.map(q=>q.id)
    }
  }
  // What the mind answered in its short turn. Whatever it did not settle there goes to the full turn, in his exact words.
  function quickly(n,items,r,target){
    const m=s.minds[n],text=items.map(q=>q.text).join(' '),last=quick.join(items),{must,secret}=last
    const whole=()=>{Object.assign(last,{state:'waiting',due:s.time,full:true});delete last.half;changed()}
    const unsaid=()=>{r.reply='';delete r.express;delete r.tone;whole()}
    const receipt=(status,why)=>{
      if(!must)return
      const row=addRow(n,{text,...hearingFrom(last),must,secret,given:last.given??last.seq})
      if(r.way==='already')retireSleeps(n,row)
      closeRow(n,row.id,status,why)
    }
    for(const q of items)if(q!==last)settle(n,q)
    if(r.way==='think')return whole()
    if(r.way==='wait'){
      Object.assign(last,{state:'waiting',due:s.time+4,half:true,why:'waiting for the rest of your sentence'})
      return changed()
    }
    if(r.way==='already'){
      // The world is looked at. A wrong “already” never closes his order.
      const claim={text,instruction:text,parts:orderParts(s,n,text).parts}
      witness(s,n,claim)
      const found=judge(s,n,claim)
      if(found.miss||!found.sure&&!quick.isSo(n,r.so))return unsaid()
    }
    // The free way is measured, so an obstacle that is not there never ends his order.
    if(r.way==='cannot'&&must&&!quick.hindered(n,r))return unsaid()
    if(r.way==='talk'&&must&&!plain_(r.reply))return unsaid()
    // Words are no way out of a movement. The full turn asks again and shows it when nothing is done.
    if(r.way==='talk'&&must&&(r.wants!=='words'||orderParts(s,n,text).parts.length)){last.moves=true;return unsaid()}
    // A word from a different order cannot answer this one. Rehear the
    // original sentence before publishing a reply or giving it a receipt.
    if(r.reply&&otherOrderWord(s,n,last,null,r.reply))return unsaid()
    // Explicit Stop already ran at intake. A short inference is about the
    // visible action it observed. Keep an ambiguous request for the full turn.
    if(r.way==='stop'){
      const current=root(m.doing)||s.people[n].action
      if(!current||current!==target||(!secret&&current.secret)||(!must&&current.must))return whole()
    }
    settle(n,last)
    const known=m.tasks.filter(q=>quick.known(n).has(q.id)&&(ripe(q)||q.status==='active')&&(must||!q.must))
    if(r.way==='stop'){
      if(!must){
        quick.clear(n);cancel(n)
        for(const old of known)closeRow(n,old.id,'stopped','Stopped')
        rest[n]=hold[n]=s.time+10
        return
      }
      if(overtaken(n,last)||behindMovement(n,last.given))return receipt('stopped','A newer order came after it')
      // No authority over paused or queued work, including private retries.
      stopCurrent(n,m.tasks.some(q=>q.must&&ripe(q))?0:45)
      dropArms(s.people[n]);changed()
      return
    }
    if(r.way!=='do'){
      if(r.way==='already')receipt('done','Already so')
      if(r.way==='cannot')receipt('failed',r.reason||'Unable to carry this out')
      if(r.way==='talk')receipt('done','Answered with words')
      if(r.way==='ask')receipt('stopped','Asked you back')
      return quick.told(n,text,secret,plain_(r.reply))
    }
    let when=(must?overtaken(n,last):ownerOutstanding(n))?'after':r.when
    // A private order that the mind was not told about in this question is done to its end first.
    const unseen=quick.runs(n)
    if(unseen&&!quick.known(n).has(unseen.id))when='after'
    // His newer word does not wait behind a movement that just failed: that one ends here, with its reason.
    const stuck=must&&quick.stuck(n)
    if(stuck&&quick.known(n).has(stuck.row.id)){
      if(stuck.row.status==='active')suspend(n)
      closeRow(n,stuck.row.id,'failed',stuck.why)
    }
    // What would never end pauses instead of keeping his next word waiting, and then goes on.
    const between=must&&when==='after'&&quick.lasting(n,quick.runs(n))
    if(between)when='now'
    // A newer word that is no addition takes the place of the short ones that the mind was told about. Larger work only waits until this is done.
    if(when!=='after'&&!between)for(const old of known)if(old.status!=='waiting'||r.waiting!=='still to do'){
      if(old.status==='active')suspend(n)
      closeRow(n,old.id,'stopped','Your newer word took its place')
    }
    // Only the mind knows whether a later sentence took an earlier one back. The check at the end follows that.
    const parts=quick.sentences(items),check=parts.length>1?r.counts==='every sentence'?text:parts.at(-1):undefined
    const row=order(n,{text,...hearingFrom(last),instruction:must?text.slice(0,900):undefined,check,steps:r.steps,fin:true,when,secret,given:last.given??last.seq,soft:!must,replaces:replacesOrder(s,n,items[0].text)})
    if(row.status==='waiting'){
      // Behind something endless it would never have its turn.
      const at=m.tasks.indexOf(row),endless=m.tasks.findIndex(q=>q.quick&&ripe(q)&&quick.lasting(n,q))
      if(endless>=0&&endless<at)m.tasks.splice(endless,0,...m.tasks.splice(at,1))
    }
    quick.begin(n,text,row,r.steps)
  }
  function queueSharedAsk(n,row,group){
    const {asks}=s.minds[n],sharedOrder=row.sharedOrder
    if(!asks.some(q=>q.sharedOrder===sharedOrder))
      asks.push({from:'You',at:s.time,text:'Your host asked you and '+group.members.filter(k=>k!==n).join(' and ')+' for one shared picture. Will you take part? The order: “'+(row.instruction||row.text)+'”',sharedOrder})
  }
  function clearSharedAsk(n,id){
    const m=s.minds[n]
    m.asks=m.asks.filter(q=>q.sharedOrder!==id)
    m.pending=m.pending.filter(q=>q.data?.sharedOrder!==id)
    waiting[n]=waiting[n]?.filter(q=>q.retry?.data?.sharedOrder!==id)
  }
  function closeSharedConsent(n,id){
    const group=s.drawingOrders?.[id]
    if(group&&group.consent[n]!=='finished')group.consent[n]='declined'
    clearSharedAsk(n,id)
  }
  function asked(n,resuming,thread){
    const m=s.minds[n],p=s.people[n]
    const waitingAtTray=q=>trayOpen(q.from,q.trayWait)
    if(!resuming){
      const id=m.doing?.sharedOrder,group=s.drawingOrders?.[id]
      if(group?.consent[n]==='asking'){
        const row=m.tasks.find(q=>q.sharedOrder===id&&(q.status==='active'||ripe(q)))
        if(row)queueSharedAsk(n,row,group)
        else group.consent[n]='declined'
      }
      m.asks=m.asks.filter(q=>q.sharedOrder||s.people[q.from]&&(q.contact?liveContactAsk(s,n,q):q.trayWait?waitingAtTray(q):q.text||s.time-q.at<16))
    }
    const freeForContact=()=>stillForContact(p)&&!ownerOutstanding(n)
    const index=resuming?-1:m.asks.findIndex(q=>!q.contact||(q.revisit?.due??0)<=s.time&&freeForContact())
    const q=resuming||m.asks[index]
    if(!q||p.asleep||thinking[n]&&thinking[n].key!=='choose')return
    // An invitation is heard in the words that carry it. It waits until they are said.
    if(!resuming&&!q.contact&&!q.offer&&!q.kind&&!q.sharedOrder&&talkWait(n)){if(!q.text)q.at=s.time;return}
    if(q.contact)thread??=q.revisit
    const sharedGroup=s.drawingOrders?.[q.sharedOrder]
    if(q.sharedOrder&&!resuming&&(m.pending.some(t=>t.data?.sharedOrder===q.sharedOrder)||waiting[n]?.some(t=>t.retry?.data?.sharedOrder===q.sharedOrder)))return
    const valid=()=>{
      if(q.sharedOrder)return sharedGroup?.consent[n]==='asking'&&m.tasks.some(row=>row.sharedOrder===q.sharedOrder&&(row.status==='active'||ripe(row)))
      if(q.contact)return liveContactAsk(s,n,q)&&freeForContact()
      const giver=s.people[q.from],sender=s.minds[q.from]
      if(!sender||!giver||q.pair&&sender.pair?.id!==q.pair)return false
      if(q.trayWait&&!waitingAtTray(q))return false
      if(q.talk){
        const room=roomFor(s,q.from)
        if(room?.id!==q.talk||room.then||room.leaving||room.members.length>=6||room.members.includes(n)||!present(s,n,room))return false
      }
      if(q.kind&&(giver.action?.op!=='greet'||giver.action.to!==n||p.action?.op==='greet'&&p.action.to===q.from))return false
      if(q.offer&&giver.offer!==n&&giver.action?.op!=='handover')return false
      return true
    }
    // A contact turn can be preempted. Keep the original until answered or expired.
    if(!resuming&&!q.sharedOrder&&!q.contact)m.asks.splice(index,1)
    if(!valid()){
      if(q.sharedOrder){
        if(sharedGroup?.consent[n]==='asking')sharedGroup.consent[n]='declined'
        clearSharedAsk(n,q.sharedOrder);changed()
      }
      return
    }
    const end=(why,error)=>{
      if(q.contact){
        if(!error&&why==='decline')answerContact(s,n,q,false)
        else q.revisit={due:s.time+2}
        return
      }
      const other=s.minds[q.from],a=other?.doing
      if(q.goal&&a?.mate===n){a.mate=null;if(!a.turn)a.side=null}
      if(why==='words'){
        if(q.goal||q.pair)root(a)?.log?.push('- '+n+' spoke about it, but has not joined.')
        live(s,n,'The invitation from '+(q.sharedOrder?'your host':q.from)+' closed without an answer. You spoke about it and did not join.')
      }
      if(q.sharedOrder){
        sharedGroup.consent[n]='declined';clearSharedAsk(n,q.sharedOrder);changed()
      }
      if(q.pair&&other?.pair?.id===q.pair)leavePair(q.from,why==='decline'?n+' declined the invitation.':'No agreement to start together.')
    }
    if(thinking[n])preempt(n)
    const data={from:q.sharedOrder?'Your host':q.from,greeting:q.kind,offer:!!q.offer,pair:!!q.pair,talk:!!q.talk,text:q.offer?'Here, take the '+itemName(s,q.offer)+'.':q.text,doing:m.doing?doingText(s,n):'',orderActive:!!ownerOutstanding(n),said:q.said}
    if(q.sharedOrder)data.sharedDrawingConsent=true
    if(q.contact){
      data.contactAsk=true
      data.contactPush=s.people[q.from].action.op==='resident-push'
    }
    offer(n,'asked',data,r=>{
      const now=r.answer==='yes, now'||r.answer==='yes',yes=now||r.answer==='yes, after this',busy=ownerOutstanding(n)
      if(q.sharedOrder){sharedGroup.consent[n]=yes?'accepted':'declined';clearSharedAsk(n,q.sharedOrder);changed()}
      else if(q.contact){
        const step=r.steps?.[0]
        if(data.contactPush&&!r.answer&&r.steps?.length===1&&step?.do==='contact stance'&&step.who===q.from)
          interject(n,[{...compile(s,n,step).ops[0],replyTo:q}])
        else if(!r.steps?.length&&(now||r.answer==='no'))answerContact(s,n,q,now)
        else end('pass')
        return
      }else if(!yes){end(r.answer==='no'?'decline':'pass')}
      else if(q.kind||q.offer){
        if(!now||busy||q.offer&&p.held){live(s,n,'Could not accept now: '+(p.held?'right hand occupied.':'busy.'));return}
        interject(n,[q.kind?{op:'greet',to:q.from,kind:q.kind,seconds:9}:{op:'accept',target:q.from}])
      }else if(q.talk){
        if(!now||busy||m.pair){live(s,n,'Could not join the conversation now: busy.');return}
        if(m.doing)suspend(n)
        joinTalk(s,n,roomFor(s,q.from),r.cutIn)
      }else if(q.pair){
        if(now&&!busy&&m.doing)suspend(n)
        Object.assign(s.minds[q.from].pair,{accepted:true,acceptedAt:s.time})
        join(q.from)
      }else{
        const row=addRow(n,{text:q.text,from:q.from,...residentSource(q.from),goal:q.goal,trayWait:q.trayWait,trayFrom:q.from})
        promised(n,row,q.from)
        if(now&&!busy){suspend(n);perform(n,row)}
      }
      const a=!q.sharedOrder&&root(s.minds[q.from].doing)
      if(q.text&&a?.log&&r.answer)a.log.push('- '+n+' answered: '+r.answer+(r.say?' “'+r.say+'”':''))
    },{source:q.sharedOrder?'host':'peer',thread,original:q,valid,end,prepare:q.offer?()=>{data.handFull=!!p.held}:undefined})
  }
  function interject(n,ops){
    const p=s.people[n],m=s.minds[n]
    interruptedLaps(s,n)
    pauseProgress(s,n,m.doing)
    if(p.action||p.queue.length)halt(s,n)
    m.aside=true
    try{enqueue(s,n,[...(p.seated||p.sitProgress?[{op:'stand'}]:[]),...ops])}catch(e){m.aside=false;m.error=e.message}
  }
  // ---------- The notebook ----------
  function remember(n,text,secret=false){
    text=String(text||'').replace(/\s+/g,' ').trim().slice(0,260)
    const m=s.minds[n]
    if(!text||m.book.some(r=>r.text===text&&!!r.secret===secret))return
    if(!secret)live(s,n,'You wrote in your notebook: '+text)
    m.book.push({text,at:Math.round(s.time),...(secret?{secret:true}:{})});if(m.book.length>80)m.book.shift()
    changed()
  }
  function tidyBook(n){
    const m=s.minds[n],pages=m.book.filter(r=>!r.secret),size=pages.reduce((a,r)=>a+r.text.length,0),limit=s.settings.book||2400
    if(size<=limit||thinking[n]||s.time<(m.booked||0))return
    m.booked=s.time+60
    background(n,'condense',()=>ask(n,'condense',{book:pages.map(r=>r.text)}),r=>{
      if(r.entries.length)m.book=[...m.book.filter(q=>!pages.includes(q)),...r.entries.map(text=>({text,at:Math.round(s.time)}))].slice(-80)
    },()=>{})
  }
  // ---------- Commands ----------
  // With keep, a promised piece of work continues later. "Stop" does not keep it.
  function cancel(n,keep){
    together.reset(n)
    leaveBand(s,n)
    const a=s.minds[n].doing
    if(root(a)?.filed)hostFiles?.end(n)
    preempt(n);waiting[n]=[];cancelVoice(n)
    s.minds[n].pending=s.minds[n].pending.filter(hostOrder)
    if(s.minds[n].pair)leavePair(n,'Stopped')
    for(const k of others(s,n))if(s.minds[k].pair?.mate===n){
      // A free sender rests, so that a Stop is not followed by the same invitation at once.
      if(!s.minds[k].doing&&!s.minds[k].pair.goal.data.row)rest[k]=Math.max(rest[k]||0,s.time+45)
      retireInvitation(k,'The invitation ended.')
    }
    if(!keep)s.requests=s.requests.filter(r=>!(r.own&&r.who===n))
    if(a){
      const top=root(a)
      halt(s,n);while(s.minds[n].doing)finishDoing(s,n,false)
      if(top.row)closeRow(n,top.row,'stopped','Stopped')
      if(keep&&demo())again(n,a)
    }
    changed()
  }
  function stopCurrent(n,seconds){
    stopped?.(n)
    cancel(n);halt(s,n);stopExpression(s,n)
    s.minds[n].stoppedUntil=rest[n]=hold[n]=s.time+seconds
  }
  // Stop also retires queued orders. Removing one row leaves the others intact.
  function stop(n,seconds=45){
    quick.clear(n);hostFiles?.end(n)
    stopCurrent(n,seconds);dropArms(s.people[n])
    s.minds[n].asks=[];s.minds[n].pending=[]
    for(const r of s.minds[n].tasks)if(ripe(r)&&r.from)closeRow(n,r.id,'stopped','Stopped')
    for(const item of s.minds[n].orders||[])if(item.must){
      const row=addRow(n,{text:item.wish||item.text,...hearingFrom(item),must:true,secret:item.secret,given:item.given})
      closeRow(n,row.id,'stopped','Stopped')
    }
    s.minds[n].orders=[]
    pruneDrawingOrders(s)
    changed()
  }
  // The host lets go of everything he ordered. Work of their own goes on, and a sleeper sleeps on.
  function releaseOrders(n){
    const m=s.minds[n],why='Released by your host'
    hostFiles?.end(n)
    const mine=row=>ownerRow(row)&&(row.status==='active'||ripe(row))
    for(const item of m.orders.filter(ownerRow)){
      const row=addRow(n,{text:item.wish||item.text,...hearingFrom(item),must:true,secret:item.secret,given:item.given})
      settle(n,item);closeRow(n,row.id,'stopped',why)
    }
    m.pending=m.pending.filter(q=>!hostOrder(q))
    const open=m.tasks.filter(mine).map(row=>row.id),top=root(m.doing)
    if(top&&(open.includes(top.row)||top.host)||ownerPair(m)||behindMovement(n,-Infinity)){
      if(sleeping(s.people[n])){preempt(n);m.doing=null}
      else cancel(n,true)
    }else if(thinking[n]?.key==='hear'&&!thinking[n].viewer)preempt(n)
    together.reset(n)
    for(const id of open)closeRow(n,id,'stopped',why)
    delete m.blockedOrder;delete m.movementGiven
    if(!m.doing)rest[n]=0
    pruneDrawingOrders(s);changed()
  }
  function direct(n,goal){
    if(!demo())return void order(n,{text:catalog[goal.kind].label+(goal.idea?': '+goal.idea:''),goal,secret:goal.secret})
    goal=demoGoal(goal.kind,goal.idea,{...goal,...ownerSource})
    const peer=peerOf(s,n),old=s.minds[n].doing
    // A newer wish from the host replaces the older ones.
    s.requests=s.requests.filter(r=>!(r.own&&r.who===n))
    if(clash(n,goal.kind,goal.idea)){
      request({...goal,user:null,who:n,weight:100,host:true,own:true})
      express(n,goal.kind==='build'?'nextBuild':'nextTurn',{peer})
      return
    }
    cancel(n,!!old&&!old.host)
    if(catalog[goal.kind].duo&&peer&&s.minds[peer].doing)cancel(peer,true)
    start(n,goal)
  }
  // What the host can do with the list in the panel.
  function playHearing(n,item){
    const m=s.minds[n]
    if(wake(n))item.woke=true
    suspend(n,false,true);rest[n]=hold[n]=0;delete m.stoppedUntil
    m.pending=m.pending.filter(q=>q.item!==item.id)
    waiting[n]=(waiting[n]||[]).filter(q=>q.retry?.item!==item.id)
    item.renewed=true;item.given=s.orderSeq=(s.orderSeq||0)+1;item.due=0;item.state='waiting'
    if(!engaged(n))nextOrder(n,null,item)
  }
  function playTask(n,row,renew=true){
    const m=s.minds[n]
    row.status='waiting';delete m.stoppedUntil
    if(renew){row.renewed=true;row.given=s.orderSeq=(s.orderSeq||0)+1}
    if(row.block){
      const draw=row.state
      if(row.block.tool==='draw'&&draw?.kind==='draw'&&Array.isArray(draw.ops)){
        // Keep completed marks and visible partial ink. A failed suffix needs a fresh stroke plan.
        draw.ops=draw.ops.slice(0,draw.had_draw||0)
        delete draw.then
      }
      delete row.block
      row.retriedBlock=true
    }
    suspend(n,false,true);rest[n]=hold[n]=0;perform(n,row)
    if(renew&&root(m.doing)?.row===row.id&&m.doing.mine){
      m.doing.priorityDecision=true
      if(!engaged(n))decidePriority(n,m.doing)
    }
  }
  const protectedOrder=row=>'This order comes from '+row.sourceKind+'. Only the owner can change it.'
  function residentOrderChange(n,change,secret){
    const {op,id,text}=change||{}
    if(!['up','down','edit','drop'].includes(op)||typeof id!=='string'||!id||
      op==='edit'&&(typeof text!=='string'||!text.trim()||text.length>300))return 'Invalid order change.'
    return task(n,op,id,op==='edit'?text.trim():undefined,undefined,{secret})
  }
  function task(n,what,id,value,extra,resident){
    const m=s.minds[n],orderItem=m.orders?.find(r=>r.id===id),batch=thinking[n]?.batch
    const row=m.tasks.find(r=>resident?String(r.id)===id:r.id===id),i=m.tasks.indexOf(row)
    if(resident){
      const target=orderItem||row
      if(!target||target.secret&&!resident.secret)return 'No available order has that ID.'
      if(target.sourceKind!=='resident')return protectedOrder(target)
    }
    if(what==='edit'&&String(value||'').length>1800)throw Error('Order unchanged. Use at most 1800 characters.')
    if(orderItem){
      if(resident)return 'This order is still being heard.'
      if((what==='now'||what==='drop')&&value!=null&&value!==orderItem.given)return
      if(what==='now'&&value==null&&orderItem.renewed)return
      const i=m.orders.indexOf(orderItem)
      if((thinking[n]?.item===id||batch?.includes(id))&&(what==='drop'||what==='edit'&&value))preempt(n)
      if(what==='drop'){m.pending=m.pending.filter(q=>q.item!==id);waiting[n]=(waiting[n]||[]).filter(q=>q.retry?.item!==id);settle(n,orderItem);if(orderItem.sharedOrder&&pruneDrawingOrders(s))changed()}
      else if(what==='now'){m.orders.splice(i,1);m.orders.unshift(orderItem);playHearing(n,orderItem);changed()}
      else if(what==='up'||what==='down'){
        const rows=m.orders.filter(q=>q.must===orderItem.must),peer=rows[rows.indexOf(orderItem)+(what==='up'?-1:1)]
        if(peer){
          const j=m.orders.indexOf(peer),promoted=what==='up'?orderItem:peer,passed=what==='up'?peer:orderItem
          ;[m.orders[i],m.orders[j]]=[peer,orderItem]
          if(thinking[n]?.item===passed.id||batch?.includes(passed.id)&&!batch.includes(promoted.id))playHearing(n,promoted)
        }
        changed()
      }else if(what==='edit'&&value){
        m.pending=m.pending.filter(q=>q.item!==id);waiting[n]=(waiting[n]||[]).filter(q=>q.retry?.item!==id)
        Object.assign(orderItem,{text:String(value),wish:undefined,state:'waiting',due:s.time,wordsOnly:undefined,stopped:undefined})
        changed()
      }
      return
    }
    if(what==='add')return void hearOrder(n,String(value||'').slice(0,300),'after',!!extra?.secret)
    if(what==='clear'){
      for(const row of m.tasks)if(ripe(row)&&row.sharedOrder)closeSharedConsent(n,row.sharedOrder)
      m.tasks=m.tasks.filter(r=>r.status==='active')
      const gone=m.orders.filter(q=>q.must&&thinking[n]?.item!==q.id),kept=id=>!gone.some(q=>q.id===id)
      if(batch&&gone.some(q=>batch.includes(q.id)))preempt(n)
      m.orders=m.orders.filter(q=>!gone.includes(q));m.pending=m.pending.filter(q=>kept(q.item));waiting[n]=(waiting[n]||[]).filter(q=>kept(q.retry?.item))
      pruneDrawingOrders(s)
      return changed()
    }
    if(what==='drop'&&row){
      if(value!=null&&value!==row.given)return
      if(row.status==='active'){
        if(resident){
          const pair=m.pair?.goal.data.row
          if(pair===row.id)delete m.pair
          if(root(m.doing)?.row===row.id){
            if(m.tasks.some(q=>q.id===pair&&q.sourceKind!=='resident'))return 'An owner-controlled invitation is in progress.'
            suspend(n,false,true)
          }
        }
        else stopCurrent(n,30)
      }
      m.tasks=m.tasks.filter(r=>r!==row)
      if(row.sharedOrder){if(ripe(row))closeSharedConsent(n,row.sharedOrder);pruneDrawingOrders(s)}
      changed()
      return 'Order removed.'
    }
    if(!row||!ripe(row))return 'Only waiting or paused rows can be moved or edited.'
    if(what==='now'){
      // Old windows sent no age. Accept their first click only.
      if(value==null?row.renewed:value!==row.given)return
      m.tasks.splice(i,1);m.tasks.unshift(row);playTask(n,row)
    }
    else if(what==='up'||what==='down'){
      const rows=m.tasks.filter(q=>ripe(q)||q.status==='active'),peer=rows[rows.indexOf(row)+(what==='up'?-1:1)]
      if(resident){
        if(!peer)return 'End of the list.'
        if(peer.secret&&!resident.secret)return 'Another order is in the way.'
        if(peer.sourceKind!=='resident')return protectedOrder(peer)
      }
      if(peer){
        const j=m.tasks.indexOf(peer);[m.tasks[i],m.tasks[j]]=[peer,row]
        if(what==='up'&&peer.status==='active'&&(!resident||!ownerOutstanding(n)))playTask(n,row,!resident)
      }
      changed()
      return what==='up'?'Order moved earlier.':'Order moved later.'
    }
    else if(what==='edit'&&value){
      const words=String(value)
      if(words!==(row.instruction||row.text)){
        // A retry loses its deadline once planning starts. An edit after an
        // interruption still replaces the plan and all evidence for its old words.
        if(row.must)row.instruction=words
        for(const key of ['state','left','plan','reuse','goal','fin','said','soon','parts','saw','received','again','word','why','skippedWord','block','retriedBlock','planRetries'])delete row[key]
      }
      row.text=words.slice(0,300)
      changed()
      return 'Order changed.'
    }
    changed()
  }
  const hearOrder=(n,text,when,secret=false)=>text.trim()&&order(n,{text,when,secret})
  // A pending conversation can be reopened or dismissed by its reference.
  // An order remains under host control and is stopped through the task list.
  function dismiss(n,id){
    const m=s.minds[n],i=m.pending.findIndex(t=>t.id===id&&!t.must)
    if(i<0)return false
    const [t]=m.pending.splice(i,1)
    if(t.data.pair&&s.minds[t.from]?.pair?.id===t.data.pair)leavePair(t.from,'The invitation ended.')
    changed();return true
  }
  function resume(n,id){
    if(id!==undefined){
      const q=s.minds[n]?.pending.find(t=>t.id===id)
      if(!q)return false
      q.due=s.time;changed();return true
    }
    if(!s.minds[n])return
    delete s.minds[n].stoppedUntil
    rest[n]=hold[n]=0
    decisionFailures.delete(s.minds[n])
    const a=s.minds[n]?.doing
    if(a?.kind==='rest'){a.stay=false;a.seconds=0}
  }
  // After a reset the world object has new minds. Forget everything tied to the old ones.
  function resetLife(){
    places.reset()
    deepThoughts.cancelAll('The world was reset before your longer thought finished.')
    together.reset()
    memory.clear();events.reset();previous.clear()
    for(const n of crew()){forget(n);welcome(n);s.minds[n].doing=null;s.minds[n].pending=[];s.minds[n].orders=[];delete s.minds[n].pair}
    hold.poll=s.time;hold.ask=0;changed()
  }
  function forget(n){
    quick.forget(n)
    together.reset(n)
    deepThoughts.cancel(n);thoughtNotices.delete(n)
    epoch[n]=(epoch[n]||0)+1;cancelVoice(n);cancelBrain?.(n)
    for(const box of [lastLine,voiceNotes,perLetter,answerSeconds,voiceSeconds,invitedAt,begunWords,repeatTold])delete box[n]
    desktop?.cancel(n);screens?.forget(n);pcs.forget(n);hostFiles?.end(n)
    if(s.minds[n])s.minds[n].orders=[]
    memory.clear(n);events.forget(n);previous.delete(n)
    for(const box of [thinking,hold,rest,heard,waiting,saidSleep,toldSleep])delete box[n]
  }
  // Manual chat uses the return value for its host receipt. Do not report
  // acceptance or leave a partial motor queue after a failed compilation.
  const orderErrors=new WeakMap()
  function manualOrder(n,steps){
    const m=s.minds[n]
    const reject=reason=>{m.error=reason;orderErrors.set(m,reason);return false}
    cancel(n);halt(s,n)
    // Compile chained host commands against the grips and posture each
    // preceding step would leave. Only the engine changes the real body.
    // Its queue stops on failure, including a failed lift or refused offer.
    const p={...s.people[n]},view={...s,people:{...s.people,[n]:p}},batches=[],expressions=[]
    for(const step of steps){
      const timed=scheduleStep(s,n,step,{priority:true})
      if(timed!==undefined){
        if(timed)return reject(timed)
        continue
      }
      const r=compile(view,n,step)
      if(r.bad)return reject(r.result)
      if(r.begin)return void direct(n,goalFor(r.begin.kind,r.begin.idea,{host:true}))
      if(r.expression)expressions.push(r.expression)
      if(!r.ops?.length)continue
      batches.push(r.ops)
      for(const op of r.ops)switch(op.op){
        case 'take':p[op.hand==='left'?'heldLeft':'held']=op.target;break
        case 'retrieve':p.held=p[op.target];p[op.target]=null;break
        case 'swap':[p.held,p.heldLeft]=[p.heldLeft,p.held];break
        case 'drop':p[op.hand==='left'?'heldLeft':'held']=null;break
        case 'place':case 'handover':p.held=null;break
        case 'toss':p[p.held?'held':'heldLeft']=null;break
        case 'sit':p.seated=op.target;break
        case 'stand':p.seated=null;p.sitProgress=0;break
        case 'sitdown':p.ground=true;break
        case 'getup':p.ground=false;break
        case 'off':p.ride=null;break
      }
    }
    try{for(const ops of batches)enqueue(s,n,ops)}
    catch(e){halt(s,n);return reject(e.message)}
    if(orderErrors.has(m)&&orderErrors.get(m)===m.error)m.error=''
    orderErrors.delete(m)
    for(const cues of expressions)show(n,cues,null,true)
    m.movementGiven=s.orderSeq=(s.orderSeq||0)+1
    hold[n]=s.time+1
    return true
  }
  function clearEyes(n){if(sampleEyes)memory.clear(n)}
  // Without a mind the open work waits where it is. Steps the body already has still finish.
  const frozen=n=>!demo()&&!ready()&&!s.people[n].action&&!s.people[n].queue.length
  // After a restart nobody is put back to work of their own unasked. It waits where it was left and is one
  // option of the next free choice. Sleep, rest and everything the host ordered go on as they were.
  if(!demo()&&s.settings.auto)crew().forEach(n=>{
    const m=s.minds[n],a=root(m.doing)
    if(!a?.mine||!m.initiative||!freeWork(s,n,m.doing)||a.with||a.guest||a.mate||a.secret||a.ask||m.pair||!longer.includes(a.kind))return
    const row=suspend(n)
    if(row)live(s,n,'The world was started again. What you were doing waits: '+row.text+'. You can go on with it or not.')
  })
  return {step,reset:resetLife,modelLost,hostFiles:v=>hostFiles?.set(v),pause,hasOrders:()=>!!s.timedOrders?.length||crew().some(n=>s.minds[n].orders.some(q=>q.must)||s.minds[n].pending.some(hostOrder)),clearEyes,request,drop,keepHeld,approve,vote,openPoll,thank,overhear,cancel,direct,tell:(n,text,ask,by)=>tell(n,text,ask,{...by,again:true}),facts,
    thinking:n=>thinking[n]&&!thinking[n].queued?thinking[n].key||(s.settings.thoughts&&deepThoughts.active(n)?'longer thought':null):s.settings.thoughts&&deepThoughts.active(n)?'longer thought':null,
    modelState:n=>thinking[n]?.sent||deepThoughts.state(n)==='thinking'?'thinking':thinking[n]||deepThoughts.state(n)==='waiting'?'waiting':ready()||model()?.ready?'idle':'none',
    nextMindOrder,
    orderList(n){return (s.minds[n]?.orders||[]).filter(q=>q.must).map(q=>({id:q.id,given:q.given,text:q.wish||q.text,...hearingFrom(q),must:true,secret:q.secret,queue:'hearing',status:'waiting',state:thinking[n]?.item===q.id&&!thinking[n]?.queued?'thinking':'waiting',at:q.at,...((q.state==='waiting'||parked(n,q))&&q.why?{result:q.why}:{})}))},
    blockedText,blockDetails,currentBlock,blockedStatus:n=>blockedText(currentBlock(n),n),
    label(n){const a=s.minds[n].doing;return thinking[n]?.key==='hear'?(thinking[n].viewer?'Listening to the stream':'Listening to you'):a?a.kind==='task'?(a.secret?'Busy for you':a.idea||'Busy'):a.kind==='draw'?(frozen(n)?'Paused':drawingStatus(s,n,a)):catalog[a.kind].label:thinking[n]?.key==='choose'?'Deciding what to do':s.people[n].action&&!['idle','rest'].includes(s.people[n].action.op)?({go:'On the way',follow:'Following',circle:'Walking in circles',ride:'Riding',greet:'Greeting',kick:'Kicking the ball',body:'Moving',face:'Looking'})[s.people[n].action.op]||'Busy':'Free'},
    // Without a model an order that was understood goes straight to the body.
    act(n,steps){
      if(model()?.isolated&&!model().ready)return manualOrder(n,steps)
      cancel(n);halt(s,n)
      s.minds[n].movementGiven=s.orderSeq=(s.orderSeq||0)+1
      for(const step of steps){
        const timed=scheduleStep(s,n,step,{priority:true})
        if(timed!==undefined){if(timed)s.minds[n].error=timed;continue}
        const r=compile(s,n,step)
        if(r.ops?.length&&!r.bad)try{enqueue(s,n,r.ops)}catch(e){s.minds[n].error=e.message}
        else if(r.expression)show(n,r.expression,null,true)
        else if(r.begin)return void direct(n,goalFor(r.begin.kind,r.begin.idea,{host:true}))
      }
      hold[n]=s.time+1
    },
    speaking:quick.speaking,chatEdits:()=>chatEdits,talkWait,caption,converse,express,happen,wishes,hear,order,task:(n,what,id,value,extra)=>task(n,what,id,value,extra),stop,remember,welcome,forget,suspend,listening:(n,ownerOnly=false)=>thinking[n]?.key==='hear'&&(!ownerOnly||!thinking[n].viewer),later(n,seconds){rest[n]=hold[n]=Math.max(hold[n]||0,s.time+seconds)},resume,dismiss}
}
