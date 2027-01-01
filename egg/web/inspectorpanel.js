import {mindState,orderHelp} from './mind-picker.js'
import {msg,msg as localeMessage} from './lang.js'
import {h,text,group,note,button,row,icon,sure} from './ui.js'
import {uncover} from './subpages.js'
import {glyph,portrait} from './studiopanel.js'
import {residentInspector} from './residentpanel.js'
import {dressingRoom} from './wearpanel.js'
import {carKey} from './vehiclehost.js'
import {mountEditor} from './worldeditor.js'
import {arenaPanel} from './arenaPanel.js'
import {recorderPanel} from './recorderpanel.js'
import {importModel,exportGLB,exportSTL} from './modellerIO.js'
import {screens,themes} from './studiowire.js'
import {gridRange} from './panels.js'
import {catalogColumns,catalogRowHeight,catalogRowGap} from './catalog-layout.js'
import {eggDesk} from './deskstations.js'
import {deskSender} from './deskpanel.js'
import {voicePanel} from './voicepanel.js'

function models(c,app,show){
  const {room}=app,desk=()=>eggDesk(room.s,app.eggPc).desk,doc=()=>desk()?.app==='model'?desk().doc:null
  const msg=note(),send=cmd=>deskSender(room,app.eggPc||'leo')('modelEdit',cmd)
  const file=h('input',{type:'file',accept:'.glb,.stl','aria-label':localeMessage('Local GLB or binary STL')})
  const bring=sure(localeMessage('Import into draft'),async()=>{
    const f=file.files[0]
    if(!f||f.size>4000000)return app.toast(localeMessage('Choose a GLB or binary STL under 4 MB.'))
    try{
      const dispatch=deskSender(room,app.eggPc||'leo'),parts=importModel(await f.arrayBuffer())
      dispatch('modelEdit',{op:'import',name:f.name.replace(/\.[^.]*$/,''),parts})
    }catch(e){app.toast(e.message)}
  },localeMessage('Replace draft?'))
  function download(ext){
    const model=doc()?.model
    if(!model)return app.toast(localeMessage('Open a model on the computer first.'))
    try{
      const data=ext==='glb'?exportGLB(model):exportSTL(model)
      const url=URL.createObjectURL(new Blob([data],{type:'application/octet-stream'}))
      h('a',{href:url,download:'model.'+ext}).click()
      setTimeout(()=>URL.revokeObjectURL(url),5000)
    }catch(e){app.toast(e.message)}
  }
  const exports=['glb','stl'].map(k=>button('Export '+k.toUpperCase(),()=>download(k)))
  const library=c.list(()=>doc()?.library?.length?doc().library.map(q=>h('li',null,h('div',null,q.name,h('small',null,q.by)),button(localeMessage('Load'),()=>send({op:'load',ref:q.ref})))):h('li.empty',null,localeMessage('Open your draft to browse saved models.')),()=>JSON.stringify(doc()?.library||[]))
  c.bind(()=>{
    const d=doc()
    text(msg,d?[d.name,d.notice].filter(Boolean).join(' · '):'Open the model app to see your current draft.')
    for(const b of exports){const off=!d?.model;if(b.disabled!==off)b.disabled=off}
  })
  return [group(localeMessage('Computer draft'),msg,row(button(localeMessage('Open my draft'),()=>send({op:'open'}),'main'),button(localeMessage('View computer'),()=>show('code'))),row(...exports)),
    group(localeMessage('Import a local model'),note(localeMessage('GLB or binary STL under 4 MB. Import replaces your draft. Save your work first.')),file,bring),group(localeMessage('Library'),library)]
}

function streamControls(c,app){
  const program=()=>app.room.s.show?.production||{},send=patch=>app.room.send('broadcast',patch)
  const pick=(title,key,values)=>c.segments(values.map(v=>[v,localeMessage(v[0].toUpperCase()+v.slice(1))]),()=>program()[key]||values[0],v=>send({[key]:v}),title)
  return group(localeMessage('On air'),pick(localeMessage('Screen'),'screen',screens),pick(localeMessage('Theme'),'theme',themes),
    row(button(localeMessage('Replay last 8 s'),()=>send({screen:'live',replay:true})),button(localeMessage('Copy upright link'),()=>app.copyStream({shape:'upright'}))),
    note(localeMessage('Start, break and end mute the stream. Replay shows recent movement without audio against the current scenery.')))
}

export function extendPanels(base,app,actions){
  const {room}=app,{make}=base,{show}=actions
  const extra=[
    ['dressing','Dressing room','dress','Clothes and hair','outfit wardrobe hair'],
    ['phone','Phone','phone','Private messages','messages'],
    ['materials','Materials','samples','Surface library','finish textures'],
    ['editor','World editor','move','Move, copy and restore','bin undo redo lock plans'],
    ['models','Models','build','Import and export','3d GLB STL model'],
    ['machines','Machines','settings','Workshop and radio','motor radio pipes'],
    ['vehicles','Vehicles','things','Garage and roads','car drive roads'],
    ['arena','Arena','arena','Games and sports','football match invite votes camera'],
    ['computers','Computers','code','Linux screens and drives','Arch terminal'],
    ['code','Egg tools','code','Apps and programs','desktop'],
    ['voices','Voices','mic','Speech and sound','pitch speech'],
    ['music','Music','music','Songs and instruments','playback'],
    ['recorder','Recorder','clock','Diagnose recent simulation events','flight recorder diagnosis']
  ]
  base.list.splice(2,0,['more','All tools','more'])
  base.extra=extra.filter(([id])=>id!=='code'&&id!=='computers')
  base.list.find(t=>t[0]==='build')[1]='Blocks'
  // Keep the main rail equally reachable on a laptop. The catalog and search
  // expose the same panel IDs, including tools which already have a top shortcut.
  const secondary={build:'Blocks and printer',things:'Workbench and pantry',mind:'Model and memory',boards:'Draw and save'}
  base.nested=Object.keys(secondary)
  const catalog=[...base.list.filter(([id])=>id in secondary).map(([id,label,pic])=>[id,label,pic,secondary[id]]),...extra]
  let editor,resident
  const pickPerson=(n,section)=>{app.select(n);resident?.pick(section)}
  const selectList=(c,section)=>group(localeMessage('Choose a resident'),c.list(()=>{
    const people=Object.keys(room.h.minds||room.s.minds||{})
    return people.length?people.map(n=>button([portrait(n),n,icon('down')],()=>pickPerson(n,section),'person-link')):note(localeMessage('Add a resident to begin.'))
  },()=>Object.keys(room.h.minds||room.s.minds||{}).join(),'div.person-list'))
  const garage=()=>carKey({code:'KeyG'},room,app.toast)
  const pages={
    dressing:c=>{
      const dressing=dressingRoom(room,app.who,true,false)
      c.onOpen(()=>dressing.setActive(true))
      c.onClose(()=>dressing.setActive(false))
      c.bind(dressing.refresh)
      return dressing.root
    },
    voices:c=>{
      const voices=voicePanel(c,app)
      c.onClose(()=>voices.stop())
      return [voices.body,group(localeMessage('Studio sound'),button(localeMessage('Volume controls'),()=>{show('settings');const range=document.querySelector('#panel .range');if(range){uncover(range);range.scrollIntoView({block:'center'})}}))]
    },
    editor:c=>{
      app.editorReplay=op=>editor?.replay(op)
      const root=h('div.editor-host')
      c.onOpen(()=>{if(editor)editor.setActive(true);else editor=mountEditor(root,{read:()=>({...room.s,plans:room.h.plans,locks:room.h.locks,bin:room.h.bin,editorRev:room.h.editorRev,editorResult:room.h.editorResult}),send:cmd=>room.send('editor',cmd)})})
      c.onClose(()=>editor?.setActive(false))
      c.bind(()=>editor?.update())
      return root
    },
    recorder:c=>recorderPanel(c,room),
    phone:()=>group(localeMessage('Messages'),button(localeMessage('Open phone'),actions.phone,'main')),
    materials:()=>group(localeMessage('Surface library'),button(localeMessage('Open materials'),actions.materials,'main')),
    machines:()=>[group(localeMessage('Workshop'),note(localeMessage('Connect parts and test machines on the workbench.')),row(button(localeMessage('Open workbench'),()=>show('things'),'main'),button(localeMessage('Ready machines'),()=>{show('build');const ready=document.querySelector('#panel h3[data-panel-id="ready-machines"]');if(ready){uncover(ready);ready.scrollIntoView()}}))),
      group(localeMessage('Radio'),note(localeMessage('No radio controls are connected to this studio yet.')))],
    arena:c=>[...arenaPanel(c,app,()=>{
      show('editor')
      if(room.s.arenaSite)editor?.select(['arena'])
      else editor?.world()
    }),row(button(localeMessage('Show football pitch'),()=>app.goTo(0,20,19)),button(localeMessage('Computer games'),()=>{room.send('program','app','','games',null,app.eggPc||'leo');show('code')}))],
    models:c=>models(c,app,show),
    vehicles:c=>[group(localeMessage('Garage and roads'),button(localeMessage('Place a vehicle or road'),garage,'main'),note(localeMessage('Press G for the garage. Step in and use the vehicle. Drive with W A S D, change camera with C and get out with X.'))),
      group(localeMessage('In the world'),c.list(()=>{
        const cars=room.s.things.filter(t=>t.vehicle)
        return cars.length?cars.map(t=>h('li',null,h('div',{title:t.name||t.id},t.name||t.id),button(localeMessage('Show'),()=>{const p=room.s.gear[t.id]||t;app.goTo(p.x,p.z,9)}),button(localeMessage('Drive'),()=>room.h.inside?room.send('body','ride',t.id):app.toast(localeMessage('Step in and approach the vehicle first.'))))):h('li.empty',null,localeMessage('No vehicles placed yet.'))
      },()=>room.s.things.filter(t=>t.vehicle).map(t=>t.id).join(),'ul.rows.vehicle-roster'))],
    music:c=>[group(localeMessage('Music desk'),note(localeMessage('Play a saved score or open the computer to write and arrange music.')),row(button(localeMessage('Open music'),()=>{room.send('program','app','','music',null,app.eggPc||'leo');show('code')}),button(localeMessage('Stop playback'),()=>room.send('music',{action:'stop'},app.eggPc||'leo')))),
      group(localeMessage('Saved songs'),c.list(()=>{
        const songs=room.s.musicIndex?.songs||[]
        return songs.length?songs.map(t=>h('li',null,h('div',null,t.title,h('small',null,t.author)),button(localeMessage('Play'),()=>room.send('music',{action:'studio',title:t.title},app.eggPc||'leo')))):h('li.empty',null,localeMessage('No saved songs yet.'))
      },()=>room.s.musicIndex?.rev??0))]
  }
  make.more=c=>{
    const root=h('div.catalog');root.style.maxHeight='70vh';let drawn='',lastColumns
    const draw=()=>{
      const width=root.clientWidth,columns=catalogColumns(width)
      if(columns!==lastColumns){lastColumns=columns;root.style.gridTemplateColumns=`repeat(${columns},minmax(0,1fr))`}
      const height=root.clientHeight,offset=root.scrollTop,rows=Math.ceil(catalog.length/columns)
      const scrollTop=Math.min(offset,Math.max(0,rows*catalogRowHeight-catalogRowGap-height))
      // A list that has no measured size yet shows every tool: an unknown size is never a reason to hide one.
      const range=width>0&&height>0?gridRange(catalog.length,scrollTop,height,catalogRowHeight,columns,3):{start:0,end:catalog.length,before:0,after:0},id=columns+'/'+range.start+'/'+range.end+'/'+catalog.length
      if(id===drawn)return;drawn=id
      root.replaceChildren(...[range.before?h('div.virtual-space',{style:{height:Math.max(0,range.before-catalogRowGap)+'px','grid-column':'1/-1'}}):null,...catalog.slice(range.start,range.end).map(([id,label,pic,sub])=>button([glyph(pic),h('span',null,h('b',{title:localeMessage(label)},localeMessage(label)),h('small',null,localeMessage(sub)))],()=>id==='materials'||id==='phone'?actions[id]():show(id),'',{value:id,title:localeMessage(sub)})),range.after?h('div.virtual-space',{style:{height:Math.max(0,range.after-catalogRowGap)+'px','grid-column':'1/-1'}}):null].filter(Boolean))
      if(scrollTop!==offset)root.scrollTop=scrollTop
    }
    const resize=new ResizeObserver(draw);c.onOpen(()=>resize.observe(root));c.onClose(()=>resize.disconnect())
    // The undo row exists only where the page asks for it. An empty slot here would be drawn as the word "null".
    const history=actions.editorHistory?[row(...[[msg('Undo world edit'),'undo'],[msg('Redo world edit'),'redo']].map(([label,op])=>button(label,()=>{show('editor');app.editorReplay?.(op)})))]:[]
    root.onscroll=draw;c.bind(draw);return [h('h2',null,localeMessage('All tools')),...history,root]
  }
  for(const [id,label] of base.extra)make[id]=c=>[h('h2',null,button(icon('again'),()=>show('more'),'icon',{title:localeMessage('Back to all tools')}),localeMessage(label)),pages[id](c)]
  const stream=make.stream
  make.stream=c=>{const items=stream(c);items.splice(1,0,streamControls(c,app));return items}
  const person=make.person,chat=make.chat
  make.person=c=>{
    const nodes=person(c)
    if(!room.h.minds?.[app.who])return nodes
    const root=h('div',null,nodes),detail=residentInspector(app,root)
    c.onOpen(()=>{resident=detail;detail.setActive(true)})
    c.onClose(()=>{resident=null;detail.setActive(false)})
    c.bind(detail.refresh)
    return [...root.children]
  }
  make.chat=c=>{
      const root=h('div',null,chat(c))
      const g=root.querySelector('.group'),fold=h('details.quick',null,h('summary',null,localeMessage('Quick orders')),g)
      g.querySelector('h3').remove()
      root.append(fold)
      const log=root.querySelector('.talk'),said=root.querySelector('[value=talk]'),filter=root.querySelector('select')
      filter.before(h('small.history-label',null,localeMessage('Show')))
      c.bind(()=>{
        const empty=log.firstElementChild
        if(!empty?.classList.contains('empty')||said.getAttribute('aria-pressed')!=='true')return
        const names=filter.value==='all'?Object.keys(room.s.minds||{}):[filter.value]
        const providers=app.mindMode==='providers'
        const key=JSON.stringify([names,providers])
        if(providers&&empty.dataset.names===key){
          text(empty.firstElementChild,mindState(app.status()).title)
          text(empty.querySelector('.note'),orderHelp(app.status()))
        }
        if(empty.dataset.names===key)return
        empty.dataset.names=key
        const people=names.map(n=>button([portrait(n),h('span',null,n),icon('lock')],()=>app.draft(n),'recipient',{value:n,title:'Write privately to '+n,'aria-pressed':String(document.getElementById('private').checked&&document.getElementById('to').value===n)}))
        empty.replaceChildren(h('strong',null,providers?mindState(app.status()).title:localeMessage('Start a conversation')),note(providers?orderHelp(app.status()):localeMessage('Choose who can hear you, then type below the world.')),
          button([icon('crew'),h('span',null,localeMessage('Message everyone'))],()=>app.draft(null),'public-draft'),
          ...(people.length?[h('small',null,localeMessage('Private messages')),h('div.contacts',null,people)]:[]),
          note(providers?'Private messages stay off the stream. The active model can receive private context.':localeMessage('Ask lets them decide. Order gives a direct instruction.')))
      })
      return [...root.children]
  }
  base.residentSection=title=>{if(!resident)show('person');resident?.pick(title)}
  base.preview=s=>resident?resident.preview(s):s
  base.clearPreview=()=>{
    resident?.clearPreview()
    voices?.stop()
  }
  return base
}
