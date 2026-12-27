import {documentAction,writers} from './deskdocs.js'
import {calendarAction} from './apps/calendar.js'
import {calculate} from './deskcalc.js'
import {software} from './desksoftware.js'
import {mapDoc} from './apps/map.js'
import {readings} from './apps/monitor.js'
import {terminal} from './apps/terminal.js'
import {sendMessage,inbox,cameras} from './deskdevices.js'
import {clockText,skyText,airTemperature} from './clock.js'
import {endProgram} from './deskprogram.js'
import {profile,openDesk} from './deskstate.js'
import {openModel} from './modeller.js'
import {menu,publish,shellCommand,shellDoc} from './deskshell.js'
import {split} from './deskdrive.js'

// These windows have no commands of their own. Asking for help opens the guide.
const guides=/^(?:help|tools?|docs?|ops|actions?|commands?|api|\?)$/i
export function openApp(s,by,app,body=''){
  if(['games','workshop','monitor','printer','sky','home'].includes(app)&&guides.test(String(body).trim()))body=''
  if(!Object.hasOwn(menu,app))throw Error('Unknown app '+app+'.')
  if(typeof body!=='string'||body.length>32400)throw Error('Give at most 32,400 characters.')
  const p=profile(s,by),literal=body.startsWith('/'),input=literal?body.slice(1):body
  const [op,arg]=split(input)
  const system=literal||['home','settings','files'].includes(app)||['open','share'].includes(op)&&!['notes','terminal','code'].includes(app)
  let message=''
  if(s.pc.off&&input!=='power on')throw Error('Computer off. Use home → power on.')
  if(system){
    const result=shellCommand(s,by,app,input)
    if(result){app=result.next;message=result.message;body=''}
    else body=input
  }
  if(s.pc.off)endProgram(s,'Powered off.')
  if(body&&['monitor','home','sky','printer'].includes(app))throw Error(menu[app]+' is a viewer. Open it without an action.')
  const saved=s.deskWindows?.[app]
  if(saved&&['code','workshop'].includes(app)&&s.screen?.title!==saved.title){
    s.screen={...saved,id:(s.screen?.id||0)+1,at:s.time,off:false}
  }
  if(app==='model'){
    if(body)throw Error('Use the model steps here, such as model build.')
    openModel(s,by);publish(s,by,app,{},menu.model,message);return message||'Opened Model.'
  }
  let doc=!body&&['calculator','music','paint','blocks'].includes(app)&&saved||shellDoc(p,app)
  let title=app==='code'&&s.screen?.title||menu[app]
  if(app==='code'&&body)return software(s,by,body)
  if(app==='maker'&&body==='play')return software(s,by,'play')
  if(app==='terminal'){
    if(body&&op==='open')return openApp(s,by,arg)
    if(body&&op==='run')return software(s,by,body)
    doc=terminal(s,p,by,body);message=doc.summary
  }else if(app==='monitor')doc=readings(s)
  else if(app==='map'){doc=mapDoc(s,body?(op==='find'?arg:body):'');message=body?doc.summary:''}
  else if(app==='messages'){
    if(body){
      const [to,...words]=body.replace(/^send /,'').split(' ')
      message=sendMessage(s,by,to,words.join(' '))
    }
    doc={by,messages:inbox(s,by),summary:inbox(s,by).map(m=>m.from+' · '+m.text).join('\n')}
  }else if(writers.includes(app)){
    const res=documentAction(s,p,app,body,by,literal)
    doc=res.doc;title=res.title;message=res.message||message
  }else if(app==='calendar'){doc=calendarAction(s,p,body);message=doc.summary}
  else if(app==='sky'&&s.sky)doc={summary:clockText(s)+' · '+s.sky.weather+' · '+airTemperature(s)+' °C. '+skyText(s)}
  else if(app==='pictures'||app==='camera'){
    if(body&&op!=='show')throw Error('Use show picture name.')
    const feeds=cameras(s,by),items=[...feeds,...(s.deskPhotos||[]),...(s.gallery||[]),...(s.album||[]),...(s.camera?.photos||[]),...(s.photos||[])]
    if(body){
      if(!items.some(f=>(f.title||f.name)===arg))throw Error('No picture with that title.')
      p.picture=arg;app='pictures';title=menu[app]
    }
    doc={show:p.picture,feeds,feedKey:feeds.map(f=>f.title+'/'+f.at).join('|'),summary:items.map(f=>f.title||f.name).join(', ')}
  }else if(app==='calculator'&&body){
    doc.expression=body
    Object.assign(doc,calculate(body));message=doc.answer||'Graph of '+body+'.'
  }else if(body)throw Error('No such action in '+app+'.')
  if(app==='files'&&!doc.folder&&!doc.recent)doc.summary=[...doc.items.map(f=>f.name),...Object.keys(s.files||{}).filter(name=>!doc.search||name.toLowerCase().includes(doc.search.toLowerCase()))].join(', ')||(doc.search?'Nothing here is called “'+doc.search+'”.':'No files yet.'+((s.things||[]).length?'':' No machine or gadget has been built yet either.'))
  if(app==='workshop'&&!doc.summary){
    const names=(rows,none,some)=>rows.length?some+' '+[...new Set(rows)].slice(-12).join(', ')+'.':none
    doc.summary=names(Object.values(s.work?.shelf||{}).map(r=>r.name||r.ref),'No design saved yet.','Saved designs:')+' '+
      names((s.things||[]).map(t=>t.name+' ('+t.id+')'),'No device or machine exists yet.','Built:')
  }
  if(app==='printer')doc.summary=(s.prints||[]).map(f=>f.name+' '+f.i+'/'+f.total).join(', ')||'No pending jobs.'
  openDesk(s,app,doc,by,title)
  return publish(s,by,app,doc,title,message)
}
