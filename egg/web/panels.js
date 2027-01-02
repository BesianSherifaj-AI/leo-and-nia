import {saveMessage} from './save-status.js'
import {mindPicker,orderHelp} from './mind-picker.js'
import {hostPanel} from './workshop.js'
import {stagePanel} from './stagepanel.js'
import {motionSettings} from './eye-memory.js'
import {languagePicker,msg} from './lang.js'
import {editor} from './benchpanel.js'
import {computerPanel} from './deskpanel.js'
import {eggDesk} from './deskstations.js'
import {askVoices} from './voiceoffer.js'
import {voiceControls} from './voicepanel.js'
// Everything on the right side of the studio. Each panel builds itself once and then only
// refreshes what changed. Every control is one command to the worker or one local request.
import {h,text,button,controls,field,group,row,note,cap,small,sure,cube,icon,busy,fill} from './ui.js'
import {catalog} from './agenda.js'
import {activityText,drawingText} from './activitylabels.js'
import {kinds,palette,B} from './grid.js'
import {studioBlocks} from './blockstudio.js'
import {blockLabel} from './blockkit.js'
import {spawnable,machines} from './kits.js'
import {instrumentDialog} from './instrument-dialog.js'
import {consoleInstaller} from './console-picker.js'
import {modelLibraryPanel} from './host-library-panel.js'
import {styles,outfits,MOST} from './cast.js'
import {weathers,moods,landmarks,lots} from './places.js'
import {shapes,materials,colours,about as shapeAbout} from './forms.js'
import {HELP} from './chips.js'
import {foods} from './senses.js'
import {animalPanel} from './animalpanel.js'
import {paintBoard,paintPiece,savePNG} from './ink.js'
import {boardSegment,boardView} from './board.js'
import {layers,visibleInk} from './strokes.js'
import {recorderPanel} from './recorderpanel.js'
import {panelPages} from './panel-pages.js'
import {subpages,findControls,reveal} from './subpages.js'

const metres=n=>(Math.round(n*10)/10)+' m',clock=t=>String(Math.floor(t)).padStart(2,'0')+':'+String(Math.floor(t%1*60)).padStart(2,'0')
const assign=(node,key,value)=>{if(node[key]!==value)node[key]=value}
const ariaPress=(node,on)=>{const value=String(!!on);if(node.getAttribute('aria-pressed')!==value)node.setAttribute('aria-pressed',value)}
export function windowRange(total,scrollTop,height,rowHeight,overscan=6,stickBottom=false){
  const size=Math.min(total,Math.ceil((height||420)/rowHeight)+overscan*2)
  const start=stickBottom?Math.max(0,total-size):Math.max(0,Math.floor(scrollTop/rowHeight)-overscan)
  const end=Math.min(total,start+size)
  return {start,end,before:start*rowHeight,after:(total-end)*rowHeight}
}
export function gridRange(total,scrollTop,height,rowHeight,columns=2,overscan=3,stickBottom=false){
  const rows=windowRange(Math.ceil(total/columns),scrollTop,height,rowHeight,overscan,stickBottom)
  return {start:rows.start*columns,end:Math.min(total,rows.end*columns),before:rows.before,after:rows.after}
}
const things_=['football','ball','apple','orange','block','pen','pen2','pen3','eraser','eraser2','spray'],itemName={ball:'Basketball',football:'Football',pen:'Pen 1',pen2:'Pen 2',pen3:'Pen 3',eraser:'Eraser 1',eraser2:'Eraser 2',spray:'Spray can',block:'Toy block'}
export const nameOf=id=>itemName[id]||cap(id)
const dataFor={repeater:['Delay',1,4,1,v=>v/10+' s'],clock:['Switches every',1,100,5,v=>v/10+' s'],note:['Pitch',0,24,12,v=>v],motor:['Speed',1,20,5,v=>v]}
const facings=[['away','Away'],['right','Right'],['towards','Towards me'],['left','Left'],['up','Up'],['down','Down']]

export function createPanels(app){
  const {room}=app,s=()=>room.s,H=()=>room.h,send=(...args)=>{
    const [kind,n,what]=args
    if(kind==='stop'&&app.stop)return app.stop(n)
    if(kind==='direct'||kind==='task'&&['now','add','drop'].includes(what))app.cancelDraft?.(n)
    return room.send(...args)
  },set=(k,v)=>send('setting',k,v),S=()=>H().settings||{}
  async function submitOrder(input,...args){
    const before=input.value
    let ok=room.deliver&&app.guardOrders!==true?room.deliver(...args):send(...args)
    if(ok?.then)ok=await ok
    if(ok===false){app.toast(msg('Message not sent. Your draft is still here.'));return}
    if(input.value===before)input.value=''
  }
  const motion=()=>motionSettings({settings:S()})
  const tune=patch=>set('motion',{...motion(),...patch})
  const motionPanel=c=>group(msg('Motion memory'),
    c.pick(msg('Recent events'),[['both',msg('Pictures and changes')],['list',msg('Changes only')],['sheet',msg('Pictures only')],['off',msg('Current picture only')]],()=>motion().mode,v=>tune({mode:v})),
    c.pick(msg('Views per sheet'),[4,6,9,12,20,40].map(n=>[String(n),String(n)]),()=>String(motion().tiles),v=>tune({tiles:Number(v)})),
    c.pick(msg('Picture width'),[128,208,320].map(n=>[String(n),n+' px']),()=>String(motion().width),v=>tune({width:Number(v)})),
    c.pick(msg('Sampling'),[['fixed',msg('Even intervals')],['change',msg('More detail during movement')]],()=>motion().cadence,v=>tune({cadence:v})),
    c.pick(msg('Movement marks'),[['none',msg('None')],['diff',msg('Changed areas')],['arrows',msg('Estimated arrows')]],()=>motion().marks,v=>tune({marks:v})))
  const crew=()=>Object.keys(H().minds||{}),tone=n=>app.tone(n)
  const make={}
  make.stage=c=>stagePanel(c,app)
  make.recorder=c=>recorderPanel(c,room)

  // ---------- Talking ----------
  const chat={from:'all',view:'talk'}
  make.chat=({bind,onOpen,onClose,segments,pick,chips})=>{
    const log=h('div.talk',{'aria-live':'polite'}),filter=h('select',{'aria-label':msg('Whose words to show')})
    const thinking=h('div.chat-thinking',{hidden:true}),latest=button(msg('Jump to latest'),()=>{pending=0;scrollTo(log.scrollHeight);updateLatest()},'chat-latest',{hidden:true})
    const earlier=button(msg('Show earlier messages'),async()=>{
      if(earlier.disabled)return
      const requested=historyScope,host=H(),connection=room.connection
      earlier.disabled=true
      const answer=await room.earlierChat()
      earlier.disabled=false
      if(requested!==ownerScope()||host!==H()||connection!==room.connection)return
      if(!answer||answer.session!==H().session){app.toast(msg('Earlier messages could not be loaded.'));return}
      archive=answer.rows;inputKey=''
      if(!savedScroll)draw()
    },'chat-earlier',{hidden:true})
    const empty=[],viewport={top:0,following:true}
    let names='',previous=null,pending=0,labelCount=0,activeKey='',inputKey='',drawn='',historyScope='',archive=null
    let historyHost,scopeVersion=0,savedScroll
    const ownerScope=(people=crew().join())=>[H().session,people].join('|')
    const edgeKey=rows=>[rows.length,rows[0]?.id,rows.at(-1)?.id,rows.at(-1)?.text?.length].join('|')
    const nearBottom=(top=log.scrollTop)=>log.scrollHeight-top-log.clientHeight<=40
    const scrollTo=top=>{
      const target=Math.max(0,Math.min(top,log.scrollHeight-log.clientHeight))
      if(Math.abs(target-log.scrollTop)>=1)log.scrollTop=target
    }
    // Tab selection changes the panel's layout before its close callback runs.
    onClose(()=>{savedScroll={...viewport}})
    onOpen(()=>{
      if(!savedScroll)return
      scrollTo(savedScroll.following?log.scrollHeight:savedScroll.top)
      savedScroll=null
    })
    const updateLatest=()=>{
      viewport.top=log.scrollTop
      const bottom=viewport.following=nearBottom(viewport.top)
      if(bottom)pending=0
      assign(latest,'hidden',bottom)
      if(labelCount!==pending){
        labelCount=pending;text(latest,pending?msg('Jump to latest ({count} new)',{count:pending}):msg('Jump to latest'))
      }
    }
    const renderRow=(m,i)=>{
      if(chat.view!=='talk')return h('p.other',{'data-chat-id':String(m.id??i),style:{'--who':tone(m.who)}},h('b',null,m.who),m.text)
      const secret=m.channel!=='Room',date=m.date?new Date(m.date):null,valid=date&&!Number.isNaN(date.getTime()),clock=m.displayClock??m.clock
      const stamp=valid?h('time',{title:clock?msg('{date} - Egg clock {clock}',{date:date.toLocaleString(),clock}):date.toLocaleString(),datetime:date.toISOString()},String(date.getHours()).padStart(2,'0')+':'+String(date.getMinutes()).padStart(2,'0')):null
      return h('p.'+(m.from==='You'?'You':'other')+(secret?'.private':''),{'data-chat-id':String(m.id??i),style:{'--who':tone(m.from)}},stamp,h('b',null,m.from==='You'?'You':m.from),(secret||m.to)&&h('small',null,secret?(m.from==='You'?'Private to '+m.channel:'Private'):'to '+m.to),m.text)
    }
    const draw=()=>{
      const list=crew().join();if(names!==list){names=list;const keep=chat.from;filter.replaceChildren(h('option',{value:'all'},msg('Everybody')),...crew().map(n=>h('option',{value:n},n)));filter.value=chat.from=list.split(',').includes(keep)?keep:'all'}
      const owner=ownerScope(list)
      if(historyScope!==owner||historyHost!==H()){historyScope=owner;historyHost=H();archive=null;scopeVersion++}
      const active=Object.keys(s().minds||{}).filter(n=>s().minds[n]?.thinking)
      const talk=chat.view==='talk',scope=scopeVersion+'|'+chat.view+'|'+chat.from
      const source=(talk?H().chat:s().events)||empty
      const nextInput=scope+'|'+edgeKey(source),nextActive=active.join(),thinkingChanged=nextActive!==activeKey
      if(thinkingChanged){
        activeKey=nextActive;thinking.hidden=!active.length
        text(thinking,active.length>1?msg('{names} are thinking',{names:active.join(', ')}):active.length?msg('{name} is thinking',{name:active[0]}):'')
      }
      if(inputKey===nextInput){updateLatest();return}
      let stickBottom=nearBottom()
      inputKey=nextInput
      if(talk&&archive){
        if(!source.length)archive=null
        else if(!archive.some(m=>m.id===source.at(-1).id)){
          const overlap=archive.findIndex(m=>m.id===source[0].id)
          archive=overlap<0?null:archive.slice(0,overlap).concat(source).slice(-900)
        }
      }
      assign(earlier,'hidden',!talk||!room.earlierChat||source.length<260||!!archive)
      const all=talk&&archive||source
      const rows=chat.from==='all'?all:talk?all.filter(m=>m.channel===chat.from||
        m.channel==='Room'&&(m.from===chat.from||m.from==='You'&&(!m.to||String(m.to).split(', ').includes(chat.from))))
        :all.filter(e=>e.who===chat.from)
      const id=scope+'|'+edgeKey(rows),same=previous?.scope===scope
      if(id===drawn){if(stickBottom)scrollTo(log.scrollHeight);updateLatest();return}
      const old=same?previous.rows:empty,oldLast=old.length?rows.findIndex(m=>m.id===old.at(-1).id):-1
      const oldIds=oldLast<0&&same?new Set(old.map(m=>m.id)):null
      const added=oldLast>=0?rows.slice(oldLast+1):oldIds?rows.filter(m=>!oldIds.has(m.id)):empty
      if(talk&&added.some(m=>m.from==='You'))stickBottom=true
      if(!same||stickBottom)pending=0;else pending+=added.length
      const drop=old.length&&rows.length?old.findIndex(m=>m.id===rows[0].id):-1
      const kept=drop<0?0:old.length-drop
      const patch=kept>0&&rows.length>=kept&&old.slice(drop).every((m,i)=>m.id===rows[i].id&&m.text===rows[i].text)
      const oldTop=log.scrollTop,bounds=same&&!stickBottom&&log.getBoundingClientRect?.()
      let anchor,offset
      if(bounds&&bounds.bottom>bounds.top){
        const ids=new Set(rows.map((m,i)=>String(m.id??i)))
        for(const node of log.children){
          const rect=node.getBoundingClientRect()
          if(rect.top>=bounds.bottom)break
          if(rect.bottom>bounds.top&&ids.has(node.dataset.chatId)){
            anchor=node;offset=rect.top-bounds.top;break
          }
        }
      }
      if(patch){
        for(let i=0;i<drop;i++)log.firstChild.remove()
        log.append(...rows.slice(kept).map((m,i)=>renderRow(m,kept+i)))
      }else log.replaceChildren(...rows.length?rows.map(renderRow):[h('div.empty',null,talk?msg('Nothing has been said yet. Type below the world, for example “Nia, walk around the table and wave” or “everyone, let’s play football”.'):msg('Nothing has happened yet.'))])
      drawn=id;previous={scope,rows:rows.slice()}
      if(stickBottom)scrollTo(log.scrollHeight)
      else{
        const node=patch?anchor:anchor&&[...log.children].find(n=>n.dataset.chatId===anchor.dataset.chatId)
        scrollTo(node?log.scrollTop+node.getBoundingClientRect().top-log.getBoundingClientRect().top-offset:bounds&&drop>0?0:oldTop)
      }
      updateLatest()
    }
    log.onscroll=updateLatest;bind(draw)
    filter.onchange=()=>{chat.from=filter.value;app.refresh()}
    const quick=['Stop','Follow me','Come here','Play football together','Dance together','Shake hands with each other','Point at each other','Build something outside','Draw something together','Do whatever you like']
    const manual=['Stop','Walk two steps forward','Turn right','Jump','Wave','Nod','Turn left','Turn around','Bow']
    const buttons=list=>h('div.chips',null,list.map(q=>button(q,()=>app.order(q,true),'',{value:q,'data-command':q})))
    const builtIn=buttons(manual),classic=buttons(quick),help=note(),normal=note(msg('They go to whoever is chosen next to the message box. With Order they do it. With Ask they hear your wish and decide for themselves, and they may say no.'))
    bind(()=>{
      const providers=app.mindMode==='providers',offline=providers&&!app.status()?.ready
      assign(builtIn,'hidden',!offline);assign(classic,'hidden',offline)
      assign(help,'hidden',!providers);assign(normal,'hidden',providers)
      if(providers)text(help,orderHelp(app.status()))
    })
    return [h('h2',null,msg('Chat')),row(segments([['talk',msg('Said')],['events',msg('Done')]],()=>chat.view,v=>{chat.view=v;app.refresh()},msg('What to show')),filter),thinking,earlier,log,latest,
      group(msg('Quick orders'),builtIn,classic,help,normal)]
  }

  // ---------- One resident ----------
  make.person=c=>{
    const n=app.who
    if(!n||!H().minds?.[n])return overview(c)
    const m=()=>H().minds?.[n]||{mood:{},tasks:[],book:[]},cast=()=>H().cast?.[n]||{look:{},voice:{}},edit=o=>send('resident','edit',n,o),pub=()=>s().minds?.[n]||{}
    const right=h('span'),left=h('span'),handNote=h('span'),kept=h('span')
    const title=h('input',{value:n,maxLength:16,'aria-label':msg('Name')}),now=h('div'),blockage=h('div'),last=h('small'),hands=h('p.note',null,right,' · ',left,handNote)
    const blockLine=({reason,paused,retry})=>paused?msg('paused: blocked: {reason}',{reason}):retry?
      msg('blocked: {reason}, trying another way',{reason}):msg('blocked: {reason}',{reason})
    const orderResult=t=>t.result==='No progress after Play.'?msg('No progress after Play.'):
      t.result==='Invitation expired before both residents were free.'?msg('Invitation expired before both residents were free.'):t.result
    title.onchange=()=>{const v=title.value.trim();if(v&&v!==n){app.renamed(n,v);send('resident','rename',n,v)}}
    title.onkeydown=e=>{if(e.key==='Enter')title.blur()}
    c.bind(()=>{
      const d=pub().doing,q=m();const label=q.label||pub().label||'';text(now,(q.thinking?msg('Thinking')+'… ':'')+(d?.kind==='draw'?drawingText(label):activityText(label))+(d?.title?': '+d.title:'')+(d?.thought?'. “'+d.thought+'”':''))
      text(blockage,q.blocked?blockLine(q.blocked):'');blockage.hidden=!q.blocked
      text(last,q.error?'Last problem: '+q.error:q.last?.text?(q.last.ok?'Last result: ':'Did not work: ')+q.last.text:'');last.hidden=!last.textContent
      const p=s().people[n],l=q.heldLeft||(p?.brace==='left'&&q.held),r=q.held,a=q.handActivity
      text(right,r?msg('Right hand is holding {item}',{item:nameOf(r)}):a?.right==='working'?msg('Right hand is working'):
        a?.right==='posed'?msg('Right hand is posed'):msg('Right hand is free'))
      text(left,l?msg('Left hand is holding {item}',{item:nameOf(l)}):a?.left==='working'?msg('Left hand is working'):
        a?.left==='posed'?msg('Left hand is posed'):msg('Left hand is free'))
      text(handNote,q.hands?' · '+q.hands:'')
      text(kept,q.keptOrder?msg('Pose kept from your order: {order}',{order:q.keptOrder}):'')
      kept.hidden=!q.keptOrder
    })
    // Orders and plans.
    const job=h('input',{placeholder:msg('Add to the list, for example: water the garden'),maxLength:300,'aria-label':msg('New task')}),add=h('form.row',null,job,h('button',null,msg('Add')))
    add.onsubmit=e=>{e.preventDefault();if(job.value.trim())return submitOrder(job,'task',n,'add',null,job.value.trim())}
    const open=t=>['waiting','active','paused'].includes(t.status)
    const sourceLabels={owner:'Owner',stream:'Stream',resident:'Resident',ai:'AI'}
    const orderSource=t=>{
      const kind=Object.hasOwn(sourceLabels,t.sourceKind)?t.sourceKind:'unknown'
      if(kind==='resident'&&!t.from&&t.sourceName===n)return h('span.order-source.resident',null,msg('{resident} · own plan',{resident:n}))
      return h('span.order-source.'+kind,null,kind==='unknown'?'Unknown source':sourceLabels[kind]+(t.sourceName?' · '+t.sourceName:''))
    }
    const orderArrow=(t,peer,dir,label)=>{
      const reason=!peer?'End of the list.':peer.queue!==t.queue?'Orders still being heard and task rows move in separate queues.':''
      const b=small(dir,()=>send('task',n,dir,t.id),label)
      if(reason)b.title=label+': '+reason
      b.disabled=!!reason;return b
    }
    const tasks=c.list(()=>{
      const rows=m().tasks;if(!rows.length)return h('li.empty',null,msg('Nothing on the list. They choose for themselves.'))
      const current=rows.filter(open)
      return [...current,...rows.filter(t=>!open(t)).slice(-4)].map((t,i)=>h('li'+(t.status==='active'?'.now':open(t)?'':'.done'),{'data-order-id':t.id},
        h('div',null,t.text,h('small',null,orderSource(t),' · ',t.block?blockLine(t.block):[t.choice?'own choice':'',t.blocked||(({waiting:'waiting',thinking:'being thought about',doing:'doing it now',done:'done',said:'done, by their own word',failed:'not done',paused:'paused',stopped:'stopped'})[t.state]||(t.status==='active'?'doing it now':t.status)),t.blocked?'':orderResult(t),t.woke?'woke '+n+' for it':''].filter(Boolean).join(', '))),
        open(t)&&t.status!=='active'&&[small('play',()=>send('task',n,'now',t.id,t.given),msg('Do this now')),orderArrow(t,current[i-1],'up',msg('Earlier')),orderArrow(t,current[i+1],'down',msg('Later'))],small('close',()=>send('task',n,'drop',t.id,t.given),t.status==='active'?msg('Stop and remove'):msg('Remove'))))
    },()=>JSON.stringify(m().tasks))
    // A direct start of one activity.
    const what=h('select',{'aria-label':msg('Activity')},Object.entries(catalog).filter(([k])=>k!=='task').map(([k,v])=>h('option',{value:k},activityText(v.label)))),idea=h('input',{placeholder:msg('Idea (optional)'),maxLength:160,'aria-label':msg('Idea')}),mate=h('select',{'aria-label':msg('With')})
    let mates='';c.bind(()=>{const list=crew().filter(k=>k!==n);if(mates!==list.join()){mates=list.join();mate.replaceChildren(h('option',{value:''},msg('Alone or anyone')),...list.map(k=>h('option',{value:k},'With '+k)))}})
    const go=h('form',{style:{display:'grid',gap:'6px'}},row(what,mate),row(idea,h('button.main',null,msg('Start'))));go.onsubmit=e=>{e.preventDefault();return submitOrder(idea,'direct',n,what.value,idea.value,mate.value?{with:mate.value}:undefined)}
    const mood=(k,label)=>c.slider(label,{min:0,max:100,get:()=>m().mood?.[k],set:v=>edit({mood:{[k]:v}}),show:v=>Math.round(v)})
    const paint=(k,label)=>c.color(label,()=>cast().look[k],v=>edit({look:{[k]:v}}))
    const moves=c.list(()=>{
      const {mine=[],lessons=[],last}=m().movement||{}
      const rows=mine.map(name=>h('li',null,h('div',null,name),
        button(S().manner==='ask'?'Ask to play':'Order to play',()=>app.canSendChat()&&send('chat',n,'Perform your saved move '+JSON.stringify(name)+'.',n,S().manner||'order'))))
      for(const lesson of lessons)rows.push(h('li',null,lesson.name+' · offered by '+lesson.by))
      if(last)rows.push(h('li',null,h('small',null,last)))
      return rows.length?rows:h('li.empty',null,msg('No saved moves or lessons yet.'))
    },()=>JSON.stringify([m().movement,S().manner]))
    // The notebook they read and write themselves.
    const fresh=h('input',{placeholder:msg('Write something into the notebook'),maxLength:300,'aria-label':msg('New note')}),pen=h('form.row',null,fresh,h('button',null,msg('Add')))
    pen.onsubmit=e=>{e.preventDefault();if(fresh.value.trim())send('book',n,'add',null,fresh.value.trim());fresh.value=''}
    const used=h('span');c.bind(()=>text(used,m().book.reduce((a,r)=>a+r.text.length,0)+' of '+(S().book||2400)+' characters'))
    const book=c.list(()=>m().book.length?m().book.map((r,i)=>{const line=h('input',{value:r.text,maxLength:300,'aria-label':msg('Note {n}',{n:i+1})}),read=h('div.notebook-read',null,r.text);read.hidden=true;line.onfocus=()=>{read.hidden=false;read.textContent=line.value};line.oninput=()=>{read.textContent=line.value};line.onchange=()=>send('book',n,'edit',i,line.value);return h('li',null,h('div',null,line,read),small('close',()=>send('book',n,'drop',i),msg('Remove')))}):h('li.empty',null,msg('Empty. They write here when something is worth remembering.')),()=>JSON.stringify(m().book))
    const hold=h('select',{'aria-label':msg('Object')},things_.map(id=>h('option',{value:id},nameOf(id)))),say=h('input',{placeholder:msg('They say exactly this out loud'),maxLength:240,'aria-label':msg('Words to say')}),speak=h('form.row',null,say,h('button',null,msg('Host override · Say it')))
    speak.onsubmit=e=>{e.preventDefault();if(say.value.trim())send('resident','say',n,say.value);say.value=''}
    const status=app.status(),voices=[['','Automatic voice'],...(status?.voices||[]).map(v=>[v,v.replace(/^Microsoft /,'')])]
    const paceChoices=[['auto','Auto'],...Array.from({length:20},(_,i)=>[String(i+1),(i+1)+'×'])]
    const hairControl=paint('hair',msg('Hair'));hairControl.dataset.panelControl='hair-colour'
    const styleControl=c.pick(msg('Hair style'),styles.map(v=>[v,msg(v==='halfup'?'Half up':cap(v))]),()=>cast().look.style,v=>edit({look:{style:v}}));styleControl.dataset.panelControl='hair-style'
    return [h('h2',{style:{'--who':tone(n)}},h('span.face',null,n[0]),title),
      group(msg('Right now'),now,blockage,last,kept,c.pick(msg('Hand pace'),paceChoices,()=>String(m().pace??'auto'),v=>edit({pace:v==='auto'?'auto':Number(v)})),h('div.chips',null,button(msg('Stop'),()=>send('stop',n)),button(msg('Set free'),()=>send('free',n)),button(msg('Follow'),()=>app.follow(n)),button(msg('Their eyes'),()=>app.look(n)),button(msg('Pick up'),()=>app.carry({kind:'resident',id:n})),button(msg('Bring to me'),()=>app.bring(n)),button(msg('Send somewhere'),()=>app.arm({kind:'send',who:n})))),
      group(msg('Orders and plans'),tasks,add,note(msg('They finish your orders from top to bottom and rest or choose freely afterwards.'))),
      group(msg('Host override · Start an activity'),go),
      group(msg('Own moves'),moves),
      group(msg('Inner life'),c.line(msg('Feels'),()=>m().feeling,v=>edit({feeling:v}),{maxLength:60,placeholder:msg('In their own words')}),c.line(msg('Wants'),()=>m().goal,v=>edit({goal:v}),{maxLength:160,placeholder:msg('A goal they set themselves')}),
        (()=>{const t=h('p.note');c.bind(()=>{
          const q=m(),count=Math.max(0,Math.floor((Date.now()-q.thoughtAt)/1000))
          const state={waiting:msg('Waiting for a turn at the model'),thinking:msg('Thinking now'),idle:msg('Idle'),none:msg('Choose a model first.')}[q.modelState]||msg('Model state unknown')
          const age=q.thoughtAt?(count===1?msg('updated {count} second ago',{count}):msg('updated {count} seconds ago',{count})):msg('time unknown')
          text(t,q.thought?msg('Last thought ({age}): {thought} \u00b7 {state}',{age,thought:q.thought,state}):state)
        });return t})(),(()=>{const t=h('p.note');c.bind(()=>{
          const q=m().perception,count=Math.max(0,Math.floor((Date.now()-q?.at)/1000))
          const age=Number.isFinite(q?.at)?(count===1?msg('{count} second ago',{count}):msg('{count} seconds ago',{count})):msg('time unknown')
          const sense={saw:msg('saw'),heard:msg('heard'),noticed:msg('noticed')}[q?.kind]||msg('noticed')
          text(t,q?.text?msg('{sense} {age}: {text}',{sense,age,text:q.text}):msg('Latest perception: none recorded'))
        });return t})(),(()=>{const t=h('p.note');c.bind(()=>{
          const a=m().action||{},unknown=msg('not decided yet')
          text(t,msg('Now: {now} \u00b7 Next: {next}',{now:a.now||unknown,next:a.next||unknown}))
        });return t})()),
      group(msg('Body'),h('div.two',null,mood('energy','Energy'),mood('focus','Focus'),c.slider(msg('Food'),{min:0,max:100,get:()=>m().food,set:v=>edit({food:v}),show:v=>Math.round(v)})),(()=>{const t=h('p.note');c.bind(()=>text(t,'Skin '+(m().warm??21)+' °C'+(m().wet>4?', '+m().wet+'% wet':', dry')+'. Bag: '+(Object.entries(m().bag||{}).filter(([,k])=>k>0).map(([k,v])=>v+' '+k).join(', ')||'empty')+'.'));return t})()),
      group(['Life so far',(()=>{const t=h('span');c.bind(()=>text(t,(m().pages||0)+' lines'));return t})()],c.list(()=>[m().past&&h('p.past',null,m().past),...(m().story||[]).map(l=>h('p',null,l))],()=>(m().pages||0)+(m().story||[]).at(-1),'div.story'),note(msg('Everything they remember when they decide. When it gets too long, they write the oldest pages down in their own words.'))),
      group(msg('Character'),c.line(msg('Personality'),()=>cast().persona,v=>edit({persona:v}),{rows:3,maxLength:400}),c.line(msg('Private guidance, only {name} reads it',{name:n}),()=>m().guidance,v=>edit({guidance:v}),{rows:2,maxLength:800,placeholder:msg('For example: you secretly want to build the tallest tower')}),
        c.slider(msg('Imagination'),{min:.3,max:2,step:.05,get:()=>m().heat,set:v=>edit({heat:v}),show:v=>msg(v<.8?'calm':v<1.25?'normal':v<1.6?'wild':'chaotic')}),
        c.toggle(msg('Free time'),()=>m().initiative,v=>edit({initiative:v}),msg('Chooses what to do, or to do nothing')),c.toggle(msg('Can see'),()=>m().vision,v=>edit({vision:v}),msg('Looks at pictures of the world and of own drawings')),c.toggle(msg('Can hear'),()=>m().hearing,v=>edit({hearing:v}),msg('Notices what happens nearby'))),
      group(['Notebook',used],book,pen,button(msg('Clear the notebook'),()=>send('book',n,'clear'),'quiet')),
      group(msg('Look'),h('div.chips',null,paint('skin',msg('Skin')),hairControl,paint('shirt',msg('Top')),paint('pants',msg('Trousers')),paint('tag',msg('Name'))),
        c.pick(msg('Outfit'),outfits.map(v=>[v,msg(cap(v))]),()=>cast().look.outfit||'casual',v=>edit({look:{outfit:v}})),
        c.pick(msg('Body'),[['',msg(n==='Leo'||n==='Nia'?'Original':'By hair style')],['man',msg('Man')],['woman',msg('Woman')]],()=>cast().look.body||'',v=>edit({look:{body:v||null}})),h('div.two',null,styleControl,c.slider(msg('Size'),{min:.7,max:1.2,step:.05,get:()=>cast().look.size,set:v=>edit({look:{size:v}}),show:v=>Math.round(v*100)+'%'}))),
      group(msg('Voice'),...voiceControls(c,app,cast,voice=>edit({voice})),speak,button(msg('Voice preview'),app.openVoices,'quiet'),
        status?.voiceSetup?.needed&&button(msg('Install natural voices'),()=>askVoices(status.voiceSetup,app.room,app.toast),'quiet')),
      group(msg('Hands'),hands,row(hold,button(msg('Give it to {name}',{name:n}),()=>send('resident','give',n,hold.value)))),
      group(msg('Move out'),note(msg('{name} leaves with all memories. Buildings and drawings stay.',{name:n})),sure(msg('Remove {name}',{name:n}),()=>{app.select(null);send('resident','drop',n)}))]
  }
  const overview=c=>{
    const list=c.list(()=>crew().map(n=>h('li',{style:{'--who':tone(n)}},h('span.face',null,n[0]),h('div',null,n,h('small',null,H().cast?.[n]?.persona||'')),button(msg('Open'),()=>app.select(n)))),()=>crew().join()+H().cast?.length+JSON.stringify(Object.values(H().cast||{}).map(c=>c.persona)))
    return [h('h2',null,msg('Residents')),group(null,note(msg('Choose somebody on the left or in the world to control everything about them.')),list,row(button(msg('Add residents'),()=>app.join(),'main'))),
      group(msg('Many at once'),note('Up to '+MOST+' residents share the parallel places of one model. A small model with 8 or more places keeps a big crowd lively.'),h('div.chips',null,[3,6,10,20].map(k=>button('Add '+k,()=>send('resident','add',{count:Math.min(k,MOST-crew().length)})))))]
  }

  // ---------- Building with blocks ----------
  make.build=c=>{
    const t=app.brush,about=h('p.note')
    const extra=h('div');let shown
    c.bind(()=>{
      text(about,kinds[t.block].about?cap(blockLabel(t.block))+': '+kinds[t.block].about+'.':cap(blockLabel(t.block))+' block.')
      if(shown===t.block)return;shown=t.block
      const d=dataFor[t.block];extra.replaceChildren(...d?[(()=>{const v=h('b',null,d[4](t.data)),n=h('input',{type:'range',min:d[1],max:d[2],value:t.data});n.oninput=()=>{t.data=Number(n.value);text(v,d[4](t.data))};return h('label.field',null,h('span',null,d[0],v),n)})()]:[]);extra.hidden=!d;facing.hidden=!kinds[t.block].dir&&t.block!=='lever'
    })
    const facing=h('div',null,c.segments(facings.slice(0,4).concat([['up','Up'],['down','Down']]),()=>t.face,v=>{t.face=v},'Facing'));facing.firstChild.style.flexWrap='wrap'
    const stamps=h('div.cards',null,Object.entries(machines).map(([k,list])=>{const b=button('',()=>app.arm({kind:'stamp',name:k}));b.append(cap(k),h('small',null,list.length+' blocks'));c.bind(()=>ariaPress(b,app.tool.kind==='stamp'&&app.tool.name===k));return b}))
    const builds=c.list(()=>{const all=[...s().makes||[]].reverse();return all.length?all.map(m=>h('li',null,h('div',null,m.name||m.idea||'Building ground',h('small',null,(m.by==='You'?'by you':'by '+m.by)+(m.done?'':', still growing')+(m.ask?', for '+m.ask:''))),small('eye',()=>app.goTo((m.x+m.w/2)*B,(m.z+m.d/2)*B,14),msg('Show')),small('close',()=>send('block','make',m.id),msg('Take away')))):h('li.empty',null,msg('Buildings outside appear here, theirs and yours.'))},()=>JSON.stringify((s().makes||[]).map(m=>[m.id,m.name,m.done])))
    const count=h('span');c.bind(()=>text(count,(H().count?.blocks||0).toLocaleString('en')+' blocks in the world'))
    const f=app.form,armed=()=>app.arm({kind:'form'}),size=(k,label)=>c.slider(label,{min:.1,max:12,step:.1,get:()=>f[k],set:v=>{f[k]=v;armed()},show:v=>v.toFixed(1)+' m'}),turn=(k,label)=>c.slider(label,{min:-180,max:180,step:5,get:()=>f[k],set:v=>{f[k]=v;armed()},show:v=>v+'°'})
    const free=group(msg('Free shapes'),note(msg('Any size, any angle. Everybody can stand on them, bump into them and climb them.')),row(c.pick('',Object.keys(shapes).map(k=>[k,cap(k)]),()=>f.shape,v=>{f.shape=v;armed()}),c.pick('',materials.map(k=>[k,cap(k)]),()=>f.mat,v=>{f.mat=v;armed()})),
      h('div.chips',null,Object.entries(colours).map(([k,v])=>{const b=button('',()=>{f.color=k;armed();app.refresh()},'',{title:cap(k),style:{background:v,width:'22px',height:'22px',padding:'0'}});c.bind(()=>{b.style.outline=f.color===k?'2px solid var(--ink)':'';if(b.style.outlineOffset!=='2px')b.style.outlineOffset='2px'});return b})),
      h('div.two.build-dimensions',null,size('w','Width'),size('h','Height'),size('d','Depth'),turn('turn','Turn'),turn('tilt','Tilt'),turn('roll','Roll')),row(button(msg('Place it'),armed,'main'),sure(msg('Clear all shapes'),()=>send('form','clear'))))
    const works=group(msg('Flying printer'),(()=>{const t=h('p.note'),bar=h('div.share',null,h('u'));c.bind(()=>{const q=s().printer;text(t,q?'Builds “'+q.name+'” for '+(q.by==='You'?'you':q.by)+', '+q.done+' of '+q.total+(q.more?', '+q.more+' more waiting':''):'Waits for a design from the computer.');assign(bar,'hidden',!q);if(q){const width=100*q.done/q.total+'%';if(bar.firstChild.style.width!==width)bar.firstChild.style.width=width}});return h('div',null,t,bar)})(),
      c.slider(msg('Speed'),{min:.2,max:12,step:.2,get:()=>S().printer,set:v=>set('printer',v),show:v=>v.toFixed(1)+'×'}),c.toggle(msg('Blocks have to be gathered first'),()=>S().gather,v=>set('gather',v),msg('Like survival mode. They dig, carry and store what they build with')))
    let arenaEditor
    c.bind(()=>arenaEditor?.update())
    const editArena=async()=>{
      const {mountEditor}=await import('./worldeditor.js')
      const box=h('dialog',{style:{width:'min(92vw,1100px)',background:'#142123',border:'1px solid #496064'}},
        button(msg('Close'),()=>box.close()))
      document.body.append(box);box.showModal()
      arenaEditor=mountEditor(box,{read:()=>({...s(),...H()}),send:cmd=>send('editor',cmd)})
      if(s().arenaSite)arenaEditor.select(['arena'])
      else arenaEditor.world()
      box.onclose=()=>{arenaEditor.dispose();arenaEditor=null;box.remove()}
    }
    const ready=group(msg('Ready machines'),note(msg('Working examples out of the same parts. Choose one, then click where it should stand.')),stamps)
    ready.querySelector('h3').dataset.panelId='ready-machines'
    return [h('h2',null,msg('Build')),button(msg('Arena in world editor'),editArena),free,works,
      group(null,about,facing,row(c.segments([['one',msg('One block')],['box',msg('Box')]],()=>t.shape,v=>{t.shape=v;app.arm({kind:app.tool.kind==='dig'?'dig':'build'})},msg('Shape')),(()=>{const n=h('input',{type:'number',min:1,max:30,value:t.high,title:msg('Height of a box in blocks'),'aria-label':msg('Height of a box')});n.oninput=()=>{t.high=Math.max(1,Math.min(30,Number(n.value)||1))};n.style.maxWidth='70px';c.bind(()=>{n.hidden=t.shape!=='box'});return n})()),extra,
        note(msg('Click to place, right-click to take away, R turns the block. Step into the world to build on foot.')),row(button(msg('Undo'),()=>send('block','undo')),button(msg('Redo'),()=>send('block','redo')),sure(msg('Clear all blocks'),()=>send('block','clear')))),
      ...studioBlocks(c,app,dataFor),ready,group(['Buildings',count],builds)]
  }

  // ---------- Gadgets and loose things ----------
  const consoles=consoleInstaller(send),meters=instrumentDialog(send)
  make.things=c=>{
    const cards=h('div.cards',null,Object.entries(spawnable).map(([k,g])=>{const b=button('',()=>app.arm({kind:'spawn',name:k}));b.append(g.name,h('small',null,k==='fountain'?msg(g.what):cap(g.what)));c.bind(()=>ariaPress(b,app.tool.kind==='spawn'&&app.tool.name===k));return b}))
    const who=h('select',{'aria-label':msg('Inventor')}),idea=h('input',{placeholder:msg('A flying lamp, a robot dog, a catapult…'),maxLength:160,'aria-label':msg('Idea')}),wish=h('form.row',null,idea,h('button.main',null,msg('Invent')));let names=''
    c.bind(()=>{if(names!==crew().join()){names=crew().join();who.replaceChildren(...crew().map(n=>h('option',{value:n},n)))}})
    wish.onsubmit=e=>{e.preventDefault();if(who.value)return submitOrder(idea,'direct',who.value,'invent',idea.value)}
    const list=c.list(()=>{const all=[...s().things||[]].reverse();return all.length?all.map(t=>h('li',null,h('div',null,t.name,h('small',null,'by '+(t.by==='You'?'you':t.by)+', '+(t.does?.includes('drive')?'legacy drive':t.does?.join(' and ')||'workshop parts')+(t.rider?', '+t.rider+' is on it':'')+(t.keep?', kept':''))),
      small('eye',()=>{const q=t.big?s().gear?.[t.id]:s().items?.[t.id];if(q)app.goTo(q.x,q.z,6)},msg('Show')),small('play',()=>send('thing','use',t.id),msg('Use')),small('move',()=>app.carry({kind:'thing',id:t.id}),msg('Pick up')),small('flag',()=>send('thing','keep',t.id,!t.keep),t.keep?msg('Do not keep'):msg('Always keep')),t.benchKind==='wood'&&button(t.clamped?msg('Release the clamp'):msg('Clamp'),()=>send('thing',t.clamped?'unclamp':'clamp',t.id),'quiet'),small('close',()=>send('thing','drop',t.id),msg('Remove')))):h('li.empty',null,msg('No gadgets yet. Drop one in, or let somebody invent one.'))},()=>JSON.stringify((s().things||[]).map(t=>[t.id,t.name,t.on,t.rider,t.keep,t.done,...(t.clamped?[true]:[])])))
    const loose=h('ul.rows',null,things_.map(id=>h('li',null,h('div',null,nameOf(id)),small('eye',()=>{const q=s().items?.[id];if(q)app.goTo(q.x,q.z,5)},msg('Show')),small('move',()=>app.carry({kind:'item',id}),msg('Pick up')),button(msg('Put back'),()=>send('item',id,'home'),'quiet'))))
    return [h('h2',null,msg('Things')),editor(c,room),hostPanel(c,room),modelLibraryPanel(c,room),group(msg('Host override · Invent a gadget'),note(msg('They design it from basic parts with wheels, motors, lights, sounds and more, and then build it.')),who,wish),
      group(msg('Drop a gadget into the world'),note(msg('Choose one, then click where it should appear.')),cards,row(button(msg('Place console props'),()=>send('thing','spawn','console set')),button(msg('Install console from placed props…'),consoles.ask),button(msg('Install light meter…'),meters.ask))),group(msg('Gadgets in the world'),list),group(msg('Loose things'),loose),group(msg('Chests'),c.list(()=>{const all=Object.entries(H().stores||{});return all.length?all.map(([k,q])=>h('li',null,h('div',null,k==='egg'?'The chest in the Egg':'Chest at '+k.split(',').map(v=>Math.round(v*B)).filter((v,i)=>i!==1).join(', '),h('small',null,[...Object.entries(q.blocks).map(([b,n])=>n+' '+b),...q.things].join(', ')||'empty')))):h('li.empty',null,msg('Nothing is stored yet.'))},()=>JSON.stringify(H().stores||{}))),
      group(msg('Pantry'),h('div.two',null,...Object.keys(foods).filter(k=>!['apple','orange','water','salt','sugar','pepper'].includes(k)).map(k=>c.line(cap(k),()=>H().pantry?.[k]||0,v=>send('store','pantry',null,k,v),{type:'number',min:0,max:99}))))]
  }

  make.animals=c=>animalPanel(c,room)

  // ---------- Sky, land and places ----------
  make.world=c=>{
    const sky=()=>s().sky||{},stay={on:true}
    const jump=(name,l)=>button(cap(name),()=>app.goToLandmark(l.x,l.z,name==='pitch'?24:12))
    const valley=c.list(()=>(s().world||[]).length?[...s().world].reverse().map(w=>h('li',null,h('div',null,w.name,h('small',null,'by '+w.by+(w.ask?', for '+w.ask:''))),small('eye',()=>app.goTo(lots[w.lot].x,lots[w.lot].z,14),msg('Show')))):h('li.empty',null,msg('Models from the building table move here when they are finished.')),()=>(s().world||[]).map(w=>w.id).join())
    return [h('h2',null,msg('World')),
      group(msg('Door of the Egg'),h('p.note',null,(()=>{const t=h('span');c.bind(()=>text(t,s().locked?'Locked. Nobody can go in or out.':'Open. They come and go as they like.'));return t})()),row(button(msg('Call everybody in and lock'),()=>send('lock',true,true)),button(msg('Lock now'),()=>send('lock',true)),button(msg('Open'),()=>send('lock',false)))),
      group(msg('Time'),c.toggle(msg('Same time as my PC'),()=>!!sky().sync,v=>send('sky',{sync:v}),msg('They know your real date and time. Setting an hour below switches this off')),c.slider(msg('Time of day'),{min:0,max:23.9,step:.1,get:()=>sky().hour,set:v=>send('sky',{hour:v}),show:clock}),
        c.pick(msg('Length of a day'),[['0',msg('The clock stands still')],['.25',msg('96 minutes')],['.5',msg('48 minutes')],['1',msg('24 minutes')],['3',msg('8 minutes')],['12',msg('2 minutes')],['40',msg('36 seconds')]],()=>[0,.25,.5,1,3,12,40].reduce((a,b)=>Math.abs(b-(sky().rate??1))<Math.abs(a-(sky().rate??1))?b:a,1).toString().replace(/^0\./,'.'),v=>send('sky',{rate:Number(v)})),
        c.slider(msg('Speed of everything'),{min:.1,max:10,step:.1,get:()=>S().speed,set:v=>set('speed',v),show:v=>v.toFixed(1)+'×',note:msg('They think at the speed of the model, so above 3× they act less often per hour of their day.')})),
      group(msg('Where your PC is'),c.line(msg('Town and country'),()=>H().place?.name,v=>send('place',{name:v}),{maxLength:60,placeholder:msg('For example: Springfield, Country')}),h('div.two',null,c.line(msg('Latitude'),()=>H().place?.lat,v=>send('place',{lat:v}),{type:'number',step:.01,min:-89,max:89}),c.line(msg('Longitude'),()=>H().place?.lon,v=>send('place',{lon:v}),{type:'number',step:.01,min:-180,max:180})),
        c.toggle(msg('Never show the town on the stream'),()=>S().hidePlace!==false,v=>set('hidePlace',v),msg('They know it, but say “here” instead')),(()=>{const t=h('p.note');c.bind(()=>text(t,H().sky||''));return t})(),c.toggle(msg('Lines of the constellations'),()=>S().figures,v=>set('figures',v),msg('Drawn between the real stars at night'))),
      group(msg('Weather'),c.chips(weathers.map(w=>[w,msg(w==='clear'?'Clear sky':cap(w))]),()=>sky().weather,w=>send('sky',{weather:w,stay:stay.on})),c.toggle(msg('Keep it until I change it'),()=>(sky().until||0)-s().time>1e8,v=>{stay.on=v;send('sky',{weather:sky().weather||'clear',stay:v})})),
      group(msg('Lights in the Egg'),c.chips(moods.map(w=>[w,msg(cap(w))]),()=>sky().lights,w=>send('sky',{lights:w}))),
      group(msg('Go to'),h('div.chips',null,button(msg('The Egg'),()=>app.goToLandmark(0,0,11.4)),Object.entries(landmarks).filter(([k])=>!['door','terrace'].includes(k)).map(([k,l])=>jump(k,l)),(()=>{const b=button(msg('Arena'),()=>{const a=s().arenaSite;if(a)app.goToLandmark(a.x,a.z,12)});c.bind(()=>{b.hidden=!s().arenaSite});return b})(),jump('garden board',{x:-6.2,z:11.4}))),
      group(msg('Flag'),note(msg('Put a flag anywhere and say things like “everyone, meet at the flag” or “build a house at the flag”.')),row(button(msg('Put up the flag'),()=>app.arm({kind:'flag'})),button(msg('Take it away'),()=>send('flag',null),'quiet'))),
      group(msg('Land'),c.toggle(msg('Show the landscape'),()=>s().scenery!==false,v=>send('scenery',v)),row(button(msg('Let all trees grow back'),()=>send('sky',{trees:'back'})))),
      group(msg('The valley'),valley)]
  }

  // ---------- Boards and drawings ----------
  const board={id:'wall',color:'#2b2f36',width:.012,style:'marker',opacity:1,layer:'main'}
  make.boards=c=>{
    const paper=h('canvas.paper'),who=h('p.note'),picker=h('select')
    const chooser=h('label.board-surface',null,h('span',null,msg('Drawing surface')),picker)
    const surfaceText={board:()=>board.id==='garden'?msg('Garden board'):msg('Big board'),easel:()=>msg('Easel'),table:()=>msg('Table'),floor:()=>msg('Floor'),tablet:()=>msg('Pen tablet')}
    const layerText={background:msg('Background'),main:msg('Main'),details:msg('Details'),guide:msg('Guide')}
    const empty=[]
    let seen=null,drawing=null,mine=[],sent=[],lastSend=0,cached,selected,offered,arrived={}
    function view(){
      const rows=lines(),last=rows.at(-1)
      if(cached?.id===board.id&&cached.rows===rows&&cached.length===rows.length&&cached.last===last&&cached.selected===selected)return cached.view
      const previous=cached?.id===board.id&&cached.rows===rows&&cached.length===rows.length&&cached.last===last?cached.view:undefined
      const view=boardView(rows,board.id,selected,previous)
      if(!previous){
        // An open list stays open while somebody draws: its options change only with the surfaces.
        const keys=view.groups.size>1?[...new Set(['board',...view.groups.keys()])]:[...view.groups.keys()],offer=board.id+' '+keys.slice().sort()
        if(offer!==offered){offered=offer;picker.replaceChildren(...keys.map(k=>h('option',{value:k},surfaceText[k]())))}
        chooser.hidden=view.groups.size<2
      }
      picker.value=view.place
      cached={id:board.id,rows,length:rows.length,last,selected,view};return view
    }
    picker.onchange=()=>{selected=picker.value;draw();app.refresh()}
    const size=()=>{const w=Math.max(300,paper.clientWidth*2),tall=Math.round(w/2);if(paper.width!==w||paper.height!==tall){paper.width=w;paper.height=tall;seen=''}}
    const lines=()=>s().sheets?.[board.id]||empty
    // A sent piece stays in the preview until the board holds as many new marks of the host.
    const arrive=()=>{
      if(performance.now()-lastSend>5000)sent=[]  // It was refused or got lost.
      const rows=lines(),old=arrived;if(old.id===board.id&&old.rows===rows&&old.length===rows.length)return
      arrived={id:board.id,rows,length:rows.length}
      if(old.id!==board.id||rows.length<old.length)sent=[]
      else sent=sent.slice(rows.slice(old.length).filter(l=>!l[7]?.by||l[7].by==='You').length)
    }
    const draw=()=>{size();arrive();const v=view(),all=v.groups.size>1?v.rows:lines(),preview=v.place!=='board'&&v.groups.size>1?[]:[...sent,...drawing?.brush.id===board.id?mine:[]];if(seen?.view===v&&seen.tail===preview.at(-1)&&seen.count===preview.length)return;seen={view:v,tail:preview.at(-1),count:preview.length};paintBoard(paper,[...all,...preview])}
    c.bind(()=>{
      draw()
      const rows=lines(),t=board.id==='garden'?s().gardenTitle:s().boardTitle
      const {groups,place}=view(),labels=[...groups.keys()].map(k=>String(surfaceText[k]())),slide=board.id==='wall'&&(s().desk?.ui?.slide||s().pcs?.nia?.desk?.ui?.slide)
      text(who,(t?.title?'“'+t.title+'” by '+(t.by||'somebody'):rows.some(visibleInk)?'A drawing in progress.':'This board is empty.')+
        (labels.length?' '+msg('On the {surfaces}.',{surfaces:labels.reduce((first,second)=>String(msg('{first} and {second}',{first,second})),labels.shift())}):'')+(groups.size>1?' '+msg('Look at it goes to the {surface}.',{surface:String(surfaceText[place]())}):'')+
        (slide&&place==='board'?' '+msg('The Big board is showing slides.'):'')+(s().artShow?' '+msg('The stream is showing an album piece.'):''))
    })
    const at=e=>{const b=paper.getBoundingClientRect();return [Math.round(Math.max(0,Math.min(1,(e.clientX-b.left)/b.width))*1000)/1000,Math.round(Math.max(0,Math.min(1,(e.clientY-b.top)/b.height))*1000)/1000]}
    const flush=()=>{const p=drawing?.points;if(!p||p.length<2)return;drawing.points=[p.at(-1)];drawing.sent=true;arrive();sent=[...sent,...mine];mine=[];lastSend=performance.now();send('board','ink',drawing.brush.id,p,drawing.brush)}
    paper.onpointerdown=e=>{if(drawing)return;if(view().groups.size>1){selected='board';draw()}paper.setPointerCapture(e.pointerId);drawing={id:e.pointerId,brush:{...board},points:[at(e)]};lastSend=performance.now()}
    paper.onpointermove=e=>{if(drawing?.id!==e.pointerId||drawing.brush.id!==board.id)return;for(const q of e.getCoalescedEvents?.().length?e.getCoalescedEvents():[e]){const p=at(q),l=drawing.points.at(-1);if(Math.hypot(p[0]-l[0],p[1]-l[1])<.003)continue;mine.push(boardSegment(l,p,drawing.brush));drawing.points.push(p);if(drawing.points.length>40)flush()}draw();if(performance.now()-lastSend>140)flush()}
    paper.onpointerup=paper.onpointercancel=e=>{if(drawing?.id!==e.pointerId)return;if(!drawing.sent&&drawing.points.length===1&&e.type!=='pointercancel'){const [[x,y]]=drawing.points;const end=[x===1?.999:x+.001,y];mine.push(boardSegment([x,y],end,drawing.brush));drawing.points.push(end)}flush();drawing=null}
    c.onClose(()=>{flush();drawing=null;mine=[];sent=[]})
    const save=(rows,name)=>{if(!rows.wide)return savePNG(rows.lines,name);const k=h('canvas',{width:4096,height:2048});if(rows.wide){const q=k.getContext('2d');q.fillStyle='#fff';q.fillRect(0,0,k.width,k.height);paintBoard(k,rows.lines)}else paintPiece(k,rows.lines);const a=h('a',{href:k.toDataURL('image/png'),download:name.replace(/[^\p{L}\p{N} -]/gu,'')+'.png'});a.click()}
    const album=h('div.album');album.style.maxHeight='68vh';album.style.overflow='auto';let albumDrawn=''
    const drawAlbum=()=>{
      const all=[...H().album||[]].reverse(),wall=new Set((s().gallery||[]).map(g=>g.id)),stickBottom=album.scrollHeight-album.scrollTop-album.clientHeight<90
      const range=gridRange(all.length,album.scrollTop,album.clientHeight,300,2,2,stickBottom),id=all.length+'/'+all[0]?.id+'/'+all.at(-1)?.id+'/'+[...wall].join()+range.start+range.end
      if(id===albumDrawn)return;albumDrawn=id
      const cards=all.slice(range.start,range.end).map(g=>{const k=h('canvas',{width:340,height:212});paintPiece(k,g.lines);return h('figure',null,k,h('figcaption',null,g.title,h('small',{style:{display:'block'}},'by '+(g.by==='You'?'you':g.by)+(wall.has(g.id)?', on the wall':''))),row(button(msg('Show'),()=>send('board','show',board.id,g.id),'',{title:msg('Put it back on the board above')}),wall.has(g.id)?button(msg('Take off'),()=>send('album','unhang',g.id)):button(msg('Hang up'),()=>send('album','hang',g.id)),button('PNG',()=>save({lines:g.lines},g.title)),button(msg('On stream'),()=>send('board','feature',board.id,g.id)),button(msg('Delete'),()=>send('album','drop',g.id))))})
      album.replaceChildren(...all.length?[range.before?h('div.virtual-space',{style:{height:range.before+'px','grid-column':'1/-1'}}):null,...cards,range.after?h('div.virtual-space',{style:{height:range.after+'px','grid-column':'1/-1'}}):null].filter(Boolean):[h('p.empty',null,msg('Every finished drawing is kept here.'))])
      if(stickBottom)album.scrollTop=Number.MAX_SAFE_INTEGER
    }
    album.onscroll=drawAlbum;c.bind(drawAlbum)
    const colors=['#2b2f36','#c8402f','#e8862e','#f0c02e','#4c9a4f','#1f8a86','#2f74c9','#7e58b5','#e58fb0','#7c5335']
    const inks=h('div.chips',null,colors.map(k=>{const b=button('',()=>{board.color=k;app.refresh()},'',{title:k,style:{background:k,width:'24px',height:'24px',padding:'0'}});c.bind(()=>{b.style.outline=board.color===k?'2px solid var(--ink)':'';if(b.style.outlineOffset!=='2px')b.style.outlineOffset='2px'});return b}),c.color(msg('Own'),()=>board.color,v=>{board.color=v;app.refresh()}))
    const opacity=h('input',{type:'range',min:5,max:100,step:1,value:Math.round(board.opacity*100)}),percent=h('b',null,opacity.value+'%')
    opacity.oninput=()=>{board.opacity=Number(opacity.value)/100;text(percent,opacity.value+'%')}
    return [h('h2',null,msg('Boards')),c.segments([['wall',msg('Big board')],['garden',msg('Garden board')]],()=>board.id,v=>{flush();drawing=null;selected=undefined;board.id=v;app.refresh()},msg('Board')),
      group(null,paper,who,chooser,inks,c.segments([['marker',msg('Marker')],['chalk',msg('Chalk')],['spray',msg('Spray')],['neon',msg('Neon')],['eraser',msg('Eraser')]],()=>board.style,v=>{board.style=v},msg('Brush')),
        h('div.board-brush-sliders',null,c.slider(msg('Brush size'),{min:.002,max:.08,step:.002,get:()=>board.width,set:v=>{board.width=v},show:v=>Math.round(v*500)}),
          h('label.field.range.brush-opacity',null,h('span',null,msg('Brush opacity'),percent),opacity)),
        h('div',null,h('span',null,msg('Layer')),c.segments(layers.map(k=>[k,layerText[k]]),()=>board.layer,v=>{board.layer=v},msg('Layer'))),
        h('div.chips',null,button(msg('Look at it'),()=>app.goTo(...view().camera),'',{'data-board':'look'}),button(msg('Keep in the album'),()=>send('board','keep',board.id)),button(msg('Save as PNG'),()=>save({lines:lines(),wide:true},'Board')),sure(msg('Wipe'),()=>send('board','wipe',board.id)))),
      c.slider(msg('Drawing speed'),{min:.25,max:3,step:.25,get:()=>s().drawSpeed||1,set:v=>send('board','speed',board.id,v),show:v=>v+'\u00d7'}),
      group(msg('Album'),button(msg('Back to live room'),()=>send('board','feature',board.id,0)),album)]
  }
  make.boards.pick=id=>{board.id=id}

  // ---------- The model ----------
  function legacyModels(c,st,stats){
    const epoch=app.mindEpoch
    const t={engine:'studio',model:'',slots:4,share:6144,gpu:true}
    const mind={choice:t,shelf:null,asking:false}
    async function shelf(fresh){
      if(mind.asking||app.mindMode!=='legacy'||!app.status()||!room.live||app.mindEpoch!==epoch)return
      mind.asking=true;app.refresh()
      try{
        const list=await room.api('shelf',{fresh})
        if(app.mindEpoch!==epoch||!room.live||app.mindMode!=='legacy')return
        mind.shelf=list
        const now=app.status()?.current||list.pinned
        if(now&&!t.model)Object.assign(t,{...now,gpu:now.gpu!=='off'})
      }catch(e){app.toast(e.message)}
      finally{mind.asking=false;app.refresh()}
    }
    const state=h('div');c.bind(()=>text(state,st().ready?st().label+' in '+({studio:'LM Studio',private:'the Egg’s own engine'}[st().engine]||'')+' on '+(st().device==='GPU'?'the graphics card':'the processor')+', '+st().slots+' at once, '+Math.round((st().context||0)/Math.max(1,st().slots||1)).toLocaleString('en')+' tokens each':st().detail||'No model is loaded.'))
    const models=c.list(()=>{
      if(!mind.shelf)return mind.asking?h('p.empty',null,msg('Reading your LM Studio models…')):button(msg('Read the list again'),()=>shelf(true))
      const running=new Map(mind.shelf.running.map(r=>[r.key,r]))
      // What runs already comes first, then what is big enough to follow orders.
      const rank=m=>running.has(m.key)?0:m.context&&m.context<4000?3:m.size<1?2:1
      return [...mind.shelf.models].sort((a,b)=>rank(a)-rank(b)||a.size-b.size).map(m=>{const on=running.get(m.key),b=button('',()=>{mind.choice.model=m.key;if(on&&!on.ours){mind.choice.slots=on.slots;mind.choice.engine='studio'}app.refresh()});b.append(h('span',null,m.name),on?h('em',null,on.ours?'loaded by the Egg':'running'):h('em'),h('small',null,[m.params,m.quant,m.size.toFixed(1)+' GB',m.vision||m.eyes?'sees pictures':'text only',m.context<4000&&'too little context'].filter(Boolean).join(' · ')));b.disabled=m.context&&m.context<4000;b.setAttribute('aria-pressed',mind.choice.model===m.key);return b})
    },()=>JSON.stringify([mind.asking,mind.shelf?.models,mind.shelf?.running,mind.choice.model]),'div.models')
    const load=button(msg('Load this model'),async()=>{if(!t.model)return app.toast(msg('Choose a model first.'));await app.load({choice:{...mind.choice,gpu:mind.choice.gpu?'max':'off'}})},'main')
    function suggest(){
      const option=st().options?.find(r=>r.ok)
      const model=mind.shelf?.models.find(m=>m.tier===option?.id.split(':')[0])
      if(!option||!model)return app.toast(msg('No recommendation available. Choose a model from the list.'))
      Object.assign(t,{model:model.key,engine:'private',gpu:option.id.endsWith(':GPU')})
      app.refresh()
    }
    const live=()=>mind.shelf?.running.find(r=>r.key===mind.choice.model&&!r.ours)
    const hint=h('p.note');c.bind(()=>{const q=live(),n=mind.choice;text(hint,q&&n.engine==='studio'?'You already run this model in LM Studio with '+q.slots+' places. The Egg uses it as it is and leaves it loaded.':'Total context '+(n.slots*n.share).toLocaleString('en')+' tokens. More places let more residents think at the same time and need more memory.');load.disabled=app.loading()})
    return [h('h2',null,msg('Mind')),
      group(null,state,stats,
        c.toggle(msg('Remember this model'),()=>!!st().pinned,async on=>{try{await room.api('pin',{on})}catch(e){app.toast(e.message)}app.poll()},msg('Models only load when you click Load this model.')),
        row(button(msg('Select best fit'),suggest),button(msg('Unload'),()=>app.load(null),'quiet'))),
      group(['Your LM Studio models',small('again',()=>shelf(true),msg('Read the list again'))],models,
        c.segments([['studio','LM Studio'],['private',msg('Own engine')]],()=>mind.choice.engine,v=>{mind.choice.engine=v;app.refresh()},msg('Engine')),
        c.slider(msg('Think at the same time'),{min:1,max:32,get:()=>mind.choice.slots,set:v=>{mind.choice.slots=v;app.refresh()},show:v=>v+(v===1?' resident':' residents')}),
        c.pick(msg('Memory for each thought'),[[4096,msg('4,096 tokens, tight')],[6144,msg('6,144 tokens, good')],[8192,msg('8,192 tokens, roomy')],[12288,msg('12,288 tokens')],[16384,msg('16,384 tokens')],[32768,msg('32,768 tokens')],[65536,msg('65,536 tokens')],[131072,msg('131,072 tokens')]],()=>mind.choice.share,v=>{mind.choice.share=Number(v);app.refresh()}),
        c.toggle(msg('Run on the graphics card'),()=>mind.choice.gpu,v=>{mind.choice.gpu=v}),hint,load)]
  }
  make.mind=c=>{
    if(app.mindMode==='pending')return [h('h2',null,msg('Mind')),note(msg('Waiting for room status…'))]
    const st=()=>app.status()||{}
    const stat=(label,get)=>{const b=h('b');c.bind(()=>text(b,get()));return h('div',null,b,h('small',null,label))}
    const stats=h('div.stats',null,stat('thoughts a minute',()=>st().minute||0),stat('tokens a second',()=>Math.round(st().speed||0)),stat('at work',()=>(st().busy||0)+' of '+(st().slots||0)),stat('per answer',()=>(H().load?.wait||0).toFixed(1)+' s'))
    const controls=app.mindMode==='providers'?[...mindPicker(c,app),group(null,stats)]:legacyModels(c,st,stats)
    const limits=()=>st().memory||{},cage=(k,label,max)=>{
      const field=c.slider(label,{min:4,max,step:.5,get:()=>limits()[k+'Limit'],set:async v=>{const m=limits();try{await room.api('limits',{vram:m.vramLimit,ram:m.ramLimit,[k]:v})}catch(e){app.toast(e.message)}app.poll()},show:v=>v+' GB'})
      if(k==='vram')c.onOpen(()=>assign(field.querySelector('input'),'max',String(Math.ceil(limits().gpu?.total||24))))
      return field
    }
    return [...controls,
      group(msg('Free will'),c.pick(msg('Your words are'),[['order',msg('Orders. They do what I say')],['ask',msg('Wishes. They decide and may say no')]],()=>S().manner||'order',app.setManner),
        c.slider(msg('How much of their life they carry'),{min:0,max:100,step:5,get:()=>S().memory||0,set:v=>set('memory',v),show:v=>v?v+',000 tokens':msg('automatic'),note:msg('Uses the context that the model was loaded with. More makes them remember more and answer a little later.')})),
      motionPanel(c),
      group(msg('How they think'),c.slider(msg('Imagination of everybody'),{min:.3,max:2,step:.05,get:()=>S().heat,set:v=>set('heat',v),show:v=>msg(v<.8?'calm':v<1.25?'normal':v<1.6?'wild':'chaotic')}),
        c.slider(msg('How much they comment'),{min:0,max:3,step:.1,get:()=>S().chatty,set:v=>set('chatty',v),show:v=>v<.05?'never':v<.7?'rarely':v<1.4?'normal':v<2.2?'often':'all the time'}),
        c.slider(msg('Size of a notebook'),{min:300,max:12000,step:100,get:()=>S().book,set:v=>set('book',v),show:v=>msg('{count} characters',{count:v.toLocaleString('en')}),note:msg('They read their whole notebook before every decision.')}),
        c.line(msg('Language they speak'),()=>S().language,v=>set('language',v),{placeholder:msg('English, or the one they are spoken to in'),maxLength:24}),
        row(button(msg('Everybody gets free time'),()=>crew().forEach(n=>send('resident','edit',n,{initiative:true}))),button(msg('Only my orders'),()=>crew().forEach(n=>send('resident','edit',n,{initiative:false})),'quiet'))),
      group(msg('Memory limits'),cage('vram','Whole graphics card',Math.ceil(limits().gpu?.total||24)),cage('ram','This app',64),note(app.mindMode==='providers'?'Borrowed models stay loaded when disconnected.':msg('Above the limit the Egg may unload its model. Choose and load a model to resume.')))]
  }

  // ---------- Streaming ----------
  make.stream=c=>{
    const st=()=>app.status()||{},a=()=>st().audience||{state:'off'}
    const url=note(msg('Local viewer link')),copy=button(msg('Copy link'),()=>app.copyStream(), 'main')
    c.bind(()=>{copy.disabled=!st().liveUrl})
    const seen=h('p.note');c.bind(()=>{const n=st().windows?.stream||0;text(seen,n?msg({one:'{count} stream window is connected.',other:'{count} stream windows are connected.'},{count:n}):msg('No stream window is connected yet.'))})
    const channel=h('input',{placeholder:msg('Your channel name'),autocomplete:'off','aria-label':msg('Twitch channel')}),join=h('button',null,msg('Connect')),form=h('form.row',null,channel,join),state=h('p.note')
    form.onsubmit=async e=>{e.preventDefault();try{await room.api('chat',{channel:a().state!=='off'?'':channel.value})}catch(x){app.toast(x.message)}app.poll()}
    c.bind(()=>{const q=a(),on=q.state!=='off';text(join,msg(on?'Disconnect':'Connect'));channel.disabled=on;if(on)channel.value=q.channel;text(state,{off:msg('Read only. No password or login is used.'),connecting:msg('Connecting to {channel}…',{channel:q.channel}),reconnecting:msg('Lost the connection. Trying again…'),live:msg('Reading {channel}. Chatting in the last 10 minutes: {active}. Requests: {requests}. Blocked: {blocked}.',{channel:q.channel,active:q.active||0,requests:q.requests||0,blocked:q.blocked||0})}[q.state]||'')})
    const requestKind=r=>r.kind==='arena'?/^!game\b/i.test(r.idea)?msg('Game vote'):msg('Cheer'):r.kind==='weather'?msg('Weather'):activityText(catalog[r.kind]?.label||'Question')
    const queue=c.list(()=>{const rows=[...H().requests||[]].sort((x,y)=>(x.status==='held'?0:1)-(y.status==='held'?0:1)||y.weight-x.weight||x.at-y.at);return rows.length?rows.map(r=>h('li',null,h('div',null,r.idea||activityText(catalog[r.kind]?.label)||r.kind,h('small',null,r.user?msg('{activity} for {request}',{activity:requestKind(r),request:r.user}):requestKind(r)),r.status==='held'&&h('small',{'data-held':''},msg('Held until you allow it.'))),r.status==='held'&&button(msg('Allow'),()=>send('approve',r.id),'main'),small('close',()=>send('drop',r.id),msg('Remove')))):h('li.empty',null,msg('Requests from your viewers appear here.'))},()=>JSON.stringify((H().requests||[]).map(r=>[r.id,r.status,r.idea,r.user])))
    // The explanation is a line of its own that may wrap. Inside the field only two words have to fit.
    const test=h('input',{placeholder:msg('Test message'),'aria-label':msg('Test message')}),trying=h('form.row.try',null,test,h('button',null,msg('Try'))),tryHint=note(msg('Try a viewer message, like !draw a fox'))
    trying.onsubmit=async e=>{e.preventDefault();const v=test.value.trim();if(!v)return;const say={cooldown:msg('Too soon after the last one from the same viewer.'),blocked:msg('The filter stopped that message.'),vote:msg('Vote counted.')};try{const {result}=await room.api('try',{user:'Test viewer '+Math.ceil(Math.random()*900),text:v});app.toast(result?say[result]||(result.includes(' ')?result:msg('Added to the requests.')):msg('That is not a command, so nothing happens.'));test.value=''}catch(x){app.toast(x.message)}}
    const goal=()=>S().goal||{},put=o=>set('goal',{...goal(),...o}),now=c.line(msg('Now'),()=>goal().mode==='builds'?s().show?.goal.now:goal().now,v=>put({now:v}),{type:'number',min:0})
    c.bind(()=>{now.querySelector('input').disabled=goal().mode==='builds'})
    const vote=button(msg('Start a vote now'),()=>{send('poll');app.toast(msg('Viewers can vote with 1, 2 or 3 for one minute.'))});c.bind(()=>{vote.disabled=!!s().poll})
    return [h('h2',null,msg('Stream')),group(msg('Put it in OBS'),note(msg('Add a Browser source, paste this link and set the size to 1920 × 1080.')),row(url,copy),seen),
      group(msg('On screen'),c.line(msg('Title'),()=>S().title,v=>set('title',v),{maxLength:60}),c.toggle(msg('Captions'),()=>S().captions!==false,v=>set('captions',v),msg('What they say, at the bottom of the picture')),c.toggle(msg('Speech bubbles'),()=>S().bubbles,v=>set('bubbles',v),msg('On the stream they appear when captions are off')),c.toggle(msg('Realistic bodies'),()=>S().bodies!=='simple',v=>set('bodies',v?'real':'simple'),msg('Off shows the simple figures, which need less of the graphics card')),c.toggle(msg('Name tags'),()=>S().names,v=>set('names',v)),c.toggle(msg('Show longer thoughts in Director'),()=>!!S().thoughts,v=>set('thoughts',v),msg('The stream never shows thoughts, because they can touch on private talks')),c.toggle(msg('Speak out loud'),()=>S().voice,v=>set('voice',v),msg('Local voices, one for each resident'))),
      group(msg('Twitch chat'),form,state),group(msg('Requests'),c.toggle(msg('Hold requests until I allow them'),()=>S().approve,v=>set('approve',v)),queue,tryHint,trying),
      group(msg('Votes'),c.pick(msg('Start one every'),[[0,msg('Never')],[5,msg('5 minutes')],[10,msg('10 minutes')],[20,msg('20 minutes')],[30,msg('30 minutes')]],()=>S().poll,v=>set('poll',Number(v))),row(vote)),
      group(msg('Goal'),c.line(msg('What for'),()=>goal().label,v=>put({label:v}),{maxLength:60,placeholder:msg('Leave empty to hide')}),c.pick(msg('Counts'),[['builds',msg('Finished buildings')],['manual',msg('My own number')]],()=>goal().mode,v=>put({mode:v})),h('div.two',null,now,c.line(msg('Target'),()=>goal().target,v=>put({target:v}),{type:'number',min:1})))]
  }

  // ---------- Everything else ----------
  make.settings=c=>{
    const p=app.prefs,keep=(k,v)=>{p[k]=v;app.keep()}
    const volume=(k,label)=>c.slider(msg(label),{min:0,max:1,step:.05,get:()=>p[k],set:v=>{keep(k,v);app.volumes()},show:v=>Math.round(v*100)+'%'})
    const saved=h('p.note');c.bind(()=>text(saved,saveMessage(H().saveError)||(H().saved?msg('{status}. {note}',{status:msg(H().saved),note:msg('The world saves itself every 15 seconds.')}):'')))
    const reset=(id,label,what)=>h('li',null,h('div',null,msg(label),h('small',null,msg(what))),sure(msg('Clear'),()=>{send('reset',id);app.toast(msg('{section} cleared.',{section:msg(label)}))},msg('Really?')))
    const key=(k,v)=>[h('dt',null,k),h('dd',null,msg(v))]
    return [h('h2',null,msg('Settings')),
      group(msg('Graphics'),button(msg('Graphics settings'),app.openGraphics,'quiet')),
      group(msg('Language'),languagePicker()),
      motionPanel(c),
      group(msg('This window'),c.pick(msg('Picture quality'),[['low',msg('Light, for streaming and gaming')],['mid',msg('Good')],['high',msg('Best')]],()=>p.quality,v=>{keep('quality',v);app.quality()}),c.toggle(msg('Name tags here'),()=>p.tags,v=>{keep('tags',v);app.quality()}),(()=>{
        // The HUD draws its own names, so this switch shows nothing until its Labels layer is off.
        const n=note(msg('Turn off the HUD Labels layer to show the saved name tag setting.'));n.id='tags-hud-note'
        c.bind(()=>{n.hidden=!app.hudNames?.()});return n})(),Object.assign(c.toggle(msg('Repaired layout'),()=>p.guiRepair,v=>{p.guiRepair=v;app.layoutRepair()},msg('Bigger buttons, and small windows without overlaps. New, off until you choose it.')),{id:'layout-repair'})),
      group(msg('Speaking to them'),c.pick(msg('My language'),[['',msg('Find out by itself')],['en',msg('English')],['sq',msg('Albanian')],['de',msg('German')],['it',msg('Italian')],['es',msg('Spanish')],['fr',msg('French')],['pt',msg('Portuguese')],['tr',msg('Turkish')],['pl',msg('Polish')],['ru',msg('Russian')],['zh',msg('Chinese')],['ja',msg('Japanese')],['ko',msg('Korean')],['ar',msg('Arabic')],['hi',msg('Hindi')],['nl',msg('Dutch')],['ro',msg('Romanian')],['el',msg('Greek')],['uk',msg('Ukrainian')],['id',msg('Indonesian')],['vi',msg('Vietnamese')]],()=>p.speech||'',v=>{keep('speech',v);room.speech=v}),c.toggle(msg('Send at once'),()=>p.sayNow,v=>keep('sayNow',v),msg('Off: the words wait in the message box, so that you can change them')),note(msg('Click the microphone next to the message box, or hold V while you speak. The recording stays on this PC.'))),
      group(msg('Energy and focus'),note(msg('These meters never limit ordinary life. Turn off an extra to make it unavailable; Free body energy skips energy costs.')),c.toggle(msg('Free body energy'),()=>S().freeEnergy,v=>set('freeEnergy',v)),...Object.entries({run:'Running',jump:'Jumping',highJump:'High jumps',fly:'Flight',teleport:'Teleport',carry:'Heavy carrying',thought:'Longer thought',search:'Internet search',read:'Reading'}).map(([key,label])=>c.toggle(msg(label),()=>S().powers?.[key]!==false,v=>set('powers',{...S().powers,[key]:v})))),
      group(msg('Sound in this window'),volume('master','Everything'),volume('voice','Voices'),volume('piano','Piano'),volume('effects','World sounds'),volume('music','Background music'),
        button(msg('Resident voices'),app.openVoices,'quiet'),
        c.toggle(msg('Live microphone'),()=>p.liveMic,app.liveMicrophone,msg('Transcribes into the message box on this PC.')),
        c.pick(app.liveMicSends?msg('Live microphone auto-send'):msg('Review'),[...(app.liveMicSends?[[0,msg('Send at once')]]:[]),...Array.from({length:10},(_,i)=>[(i+1)*1000,(i+1)+' s']),['never',msg('Never')]],
          ()=>p.liveMicDelay,v=>app.liveMicDelay(v==='never'?v:Number(v)),app.liveMicSends?undefined:msg('In this window the live microphone never sends by itself.'))),
      group(msg('Keys'),h('dl.keys',null,key('1 to 6','Tools'),key('W A S D','Move over the land, or walk when you are inside'),key('Q E','Turn the view'),key('R','Turn the block you are placing'),key('Ctrl Z','Take back your last building step'),key('F','Follow the chosen resident'),key('Enter','Type a message'),key('V','Hold it to speak'),key('Space','Pause, or jump when you are inside'),key('H','Hide all panels'),key('Esc','Put the tool away, or leave mouse look'))),
      group(msg('Save'),saved,row(button(msg('Save now'),()=>app.toast(send('save')?msg('Saving…'):msg('Not connected right now.'))))),
      group(msg('Start over'),note(msg('Each one clears only what it names. A copy of the save from the last half hour stays in the backups folder.')),h('ul.rows',null,reset('Environment','Places','Everybody and everything goes home, both boards are empty, clear sky'),reset('Creations','Creations','Buildings, blocks, gadgets, drawings, songs and the garden'),reset('Minds','Minds','Chats, memories, notebooks and orders'),reset('Skills','Skill counts','What the numbers say about practice'),reset('Everything','Everything','A new world. Whoever lives here stays, without memories')))]
  }

  // ---------- The computer ----------
  const desks=Object.fromEntries(['leo','nia'].map(pc=>[pc,{text:'',name:'',out:'',bad:false}]))
  make.code=c=>{
    const pc=app.eggPc||'leo',desk=desks[pc],read=()=>eggDesk(s(),pc)
    const area=h('textarea.code',{rows:15,maxLength:32000,value:desk.text,'aria-label':msg('Program')}),name=h('input',{value:desk.name,maxLength:40,'aria-label':msg('Name')}),paper=h('pre.out');area.spellcheck=false
    area.oninput=()=>{desk.text=area.value};name.oninput=()=>{desk.name=name.value}
    area.onkeydown=e=>{if(e.key==='Tab'){e.preventDefault();area.setRangeText('    ',area.selectionStart,area.selectionEnd,'end');desk.text=area.value}if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();go('run')}}
    const show=()=>{text(paper,desk.out);assign(paper,'hidden',!desk.out);paper.classList.toggle('bad',desk.bad)},go=what=>send('program',what,desk.text,desk.name,null,pc)
    c.onOpen(()=>{desk.show=show;show()});c.onClose(()=>{desk.show=null})
    const open=(t,n)=>{desk.text=area.value=t;desk.name=name.value=n}
    const files=c.list(()=>{const all=Object.entries(H().files||{});return all.length?all.map(([k,q])=>h('li',null,h('div',null,k,h('small',null,'by '+(q.by==='You'?'you':q.by))),button(msg('Open'),()=>open(q.text,k)),small('close',()=>send('program','forget','',k,null,pc),msg('Delete')))):h('li.empty',null,msg('Programs that they or you save appear here.'))},()=>Object.entries(H().files||{}).map(([k,q])=>k+q.at).join())
    const chips=c.list(()=>{const all=Object.entries(H().code||{});return all.length?all.map(([k,q])=>h('li',null,h('div',null,q.name,h('small',null,'by '+(q.by==='You'?'you':q.by||'somebody')+(q.error?', error in '+q.error:', running'))),button(msg('Open'),()=>open(q.src,q.name)),small('eye',()=>{const [x,,z]=k.split(',').map(Number);app.goTo(x*B,z*B,6)},msg('Show')))):h('li.empty',null,msg('Chips are blocks that run a program ten times a second. None stands in the world yet.'))},()=>Object.entries(H().code||{}).map(([k,q])=>k+q.name+q.error).join())
    const screen=h('p.note');c.bind(()=>{const q=read().screen;text(screen,q?(q.by==='You'?'You':q.by)+' last worked on “'+q.title+'”. Look at the screen in the Egg, or open it here.':'Nobody has used the computer yet.')});show()
    return [h('h2',null,msg('Egg tools')),c.segments([['leo','Leo'],['nia','Nia']],()=>pc,v=>app.pickEggPc(v),'Computer'),computerPanel(c,room,desk,open,pc),group(null,note(msg('It speaks Python, calculates, and what you design with place, fill or shape can be built outside by the flying printer.')),name,area,row(button(msg('Run'),()=>go('run'),'main'),button(msg('Build it'),()=>go('build')),button(msg('Save'),()=>go('save'))),paper),
      group(msg('On the screen'),screen,row(button(msg('Open what is on the screen'),()=>{const q=read().screen;if(q?.program)open(q.program,q.title);else app.toast(msg('The screen is empty.'))}))),group(msg('Files'),files),group(msg('Chips in the world'),chips),group(msg('Commands'),h('p.note',null,HELP))]
  }
  const list=[['chat','Chat','chat'],['person','Resident','person'],['stage','Stage','flag'],['recorder','Recorder','camera'],['build','Build','build'],['code','Egg tools','code'],['things','Things','things'],['animals','Animals','animal'],['world','World','world'],['boards','Boards','board'],['mind','Mind','mind'],['stream','Stream','stream'],['settings','Settings','settings']]
  const pages=panelPages(id=>{
    const refreshers=[],start=[],stop=[]
    const c={...controls(refreshers),onOpen:f=>start.push(f),onClose:f=>stop.push(f)}
    const run=tasks=>{for(const f of tasks)try{f()}catch(e){console.error(e)}}
    return {nodes:subpages(id,make[id](c).flat(2),app.prefs?app.prefs.subpages??={}:{}),enter:()=>run(start),leave:()=>run(stop),refresh:()=>run(refreshers)}
  },id=>id==='mind'?app.mindMode+':'+app.mindEpoch:id==='person'?(H().minds?.[app.who]?app.who:null):id==='code'?(app.eggPc||'leo'):null,
  {available:()=>room.live&&!document.hidden&&!navigator.scheduling?.isInputPending?.()})
  // Every control of every panel, for the search. Panels that were never opened are built for it.
  const allControls=(names={})=>{
    const labels={...Object.fromEntries([...list,...api.extra||[]].map(([id,label])=>[id,label])),...names}
    return Object.keys(make).filter(id=>!['phone','materials','more'].includes(id)).flatMap(id=>{
      try{return findControls(pages.nodes(id),id,String(id==='person'&&app.who||msg(labels[id]||cap(id))))}
      catch(e){console.error(e);return []}
    })
  }
  // A panel may have been rebuilt since the search, so the control is looked up again by its name.
  const openControl=(entry,show)=>{
    show(entry.panel)
    const now=entry.node.isConnected?entry:findControls(pages.nodes(entry.panel),entry.panel,entry.panelLabel)
      .find(other=>other.label===entry.label&&other.section===entry.section)
    if(now)reveal(now.node)
  }
  const api={list,make,consoleChoices:consoles.receive,installConsole:consoles.ask,
    instrumentChoices:meters.receive,installMeter:meters.ask,resetMeter:meters.reset,...pages,controls:allControls,openControl,
    ran(r){const pc=r.pc==='nia'?'nia':'leo',desk=desks[pc];desk.out=r.text||'It ran without printing anything.';desk.bad=!!r.bad;desk.show?.();if(r.at)app.goTo(r.at.x,r.at.z,26)}}
  return api
}
