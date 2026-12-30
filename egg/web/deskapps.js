import {documentAction,writers} from './deskdocs.js'
import {musicCommand,musicDoc,privateMusicNotice} from './band.js'
import {msg} from './lang.js'
import {calendarAction} from './apps/calendar.js'
import {calculate} from './deskcalc.js'
import {software} from './desksoftware.js'
import {mapDoc} from './apps/map.js'
import {readings} from './apps/monitor.js'
import {terminal} from './apps/terminal.js'
import {sendMessage,inbox,cameras} from './deskdevices.js'
import {endProgram} from './deskprogram.js'
import {deskPower,profile,openDesk} from './deskstate.js'
import {openModel} from './modeller.js'
import {menu,help,publish,shellCommand,shellDoc} from './deskshell.js'
import {split,find} from './deskdrive.js'
import {workshopHelp} from './workshopHelp.js'
import {guide,glance,games,titles,skyNow,jobs,appList,recipients,workshopStatus,brief} from './deskglance.js'

const guides=/^(?:help|tools?|docs?|ops|actions?|commands?|api|\?)$/i
const shellApps=['home','settings','files']
const bareShell=['up','back','recent','minimize','maximize','restore','close','alerts','shutdown']
const shellArgs=['mkdir','open','cd','search','move','share','delete','page','pin','view','theme','side','quiet','power','position']
const bareDocs=['new','copy','paste','present','next','back','stop']
const docArgs=['write','append','entry','line','read','show','page','focus','add','find','sort']
const bareTerminal=['ls','pwd','files','machines','radio','time','whoami','clear']

// Reject malformed requests before a handler can clear a tab, run code, move
// files, change the layout or append command text to a journal.
function validate(p,app,op,arg,system,literal){
  if(!op)throw Error('Missing command.')
  if(app==='notes'&&!literal)return // Unprefixed input is the note itself.
  if(guides.test(op))throw Error(op+' takes no argument.')
  const bare=words=>{if(arg&&words.includes(op))throw Error(op+' takes no argument.')}
  const needs=words=>{if(!arg.trim()&&words.includes(op))throw Error(op+' needs an argument.')}
  if(system){
    bare(bareShell);needs(shellArgs)
    if(app==='files')needs(['copy','paste'])
    if(op==='position'&&!/^-?\d{1,6}(?:\.\d+)? -?\d{1,6}(?:\.\d+)?$/.test(arg))throw Error('position takes x y.')
    if(op==='page'&&!/^\d{1,5}$/.test(arg))throw Error('page takes a nonnegative offset.')
    if(op==='search'&&arg.length>80)throw Error('search takes up to 80 characters.')
  }else if(writers.includes(app)){
    bare(bareDocs);needs(docArgs)
    if(app==='maker')bare(['play'])
    if(app==='diary'&&!['new','copy','paste','write','append','entry','line','page','save'].includes(op))throw Error('Unknown diary command.')
    if(app==='notes'&&op==='show'&&!/^\d+$/.test(arg))throw Error('show takes a note index.')
    if(app==='database'&&op==='add'&&!p.tabs.database?.text)throw Error('No fields yet. Write field names first.')
    if(app==='slides'&&op==='show'&&!/^\d+$/.test(arg))throw Error('show takes a slide number.')
  }else if(app==='terminal'){
    bare(bareTerminal);needs(['cat','echo','open','run'])
  }else if(app==='code'){
    bare(['copy','paste','step','play','list']);needs(['write','install','update','launch','share','accept','uninstall'])
    if(op==='paste'&&!p.clip)throw Error('Clipboard empty.')
  }else if(app==='calendar'&&!arg.trim())throw Error(op==='cancel'?'cancel takes a reminder number.':'Give a time and reminder text.')
  else if(app==='map')needs(['find'])
  else if(app==='camera'||app==='pictures')needs(['show'])
  else if(app==='messages'&&op==='send'&&!/^\S+\s+\S/.test(arg))throw Error('send takes a recipient and text.')
  if((system&&op==='move'||op==='share'&&(system||app==='code'))&&!/^[^|]+\|[^|]+$/.test(arg))throw Error(op+' needs two values separated by |.')
}

export const isMusicPause=(app,body)=>app==='music'&&typeof body==='string'&&body.length<=32400&&/^\s*(?:\/\s*)?pause\s*$/i.test(body)
export const isMusicRequest=(app,body)=>app==='music'||['home','terminal'].includes(app)&&typeof body==='string'&&/^\s*(?:\/\s*)?open\s+music\s*$/i.test(body)
export function openApp(s,by,app,body='',secret=false){
  if(!Object.hasOwn(menu,app))throw Error('Unknown app '+brief(String(app),40)+'. '+appList)
  if(secret&&isMusicRequest(app,body))throw Error(privateMusicNotice())
  if(isMusicPause(app,body)){
    if(deskPower(s)?.off)throw Error('Computer off. Use home → power on.')
    return musicCommand(s,by,{action:'pause'})
  }
  const pc=s.pc,key='@'+(by||'You'),prior=pc?.users[key],p=profile(s,by)
  const installed=p.installed,desk=s.desk
  try{
    if(typeof body!=='string'||body.length>32400)throw Error('Give at most 32,400 characters.')
    return dispatch(s,by,p,app,body)
  }catch(error){
    // Merely asking for a missing item must not create a desktop or a package list.
    if(desk===s.desk){
      if(!installed&&!p.installed?.length)delete p.installed
      if(!pc)delete s.pc
      else if(!prior)delete pc.users[key]
    }
    if(deskPower(s)?.off||error.appFeedback)throw error
    const [op]=split(typeof body==='string'?body.replace(/^\//,''):'')
    const why=error.message===help[app]?'Unknown '+app+' command.':error.message
    const state=glance(s,by,p,app,null,op)
    const choices=op==='share'?' '+recipients(s):op==='open'&&app==='terminal'?' '+appList:''
    // Preserve interpreter diagnostics, including the reported line and hint.
    const reason=/^line \d+:/i.test(why)?why:brief(why,180)
    const msg=app==='games'&&op==='open'?'open takes the name of a saved game. '+state:reason+' '+state+choices+' '+guide(app)
    throw Object.assign(Error(msg),{appFeedback:true})
  }
}
function dispatch(s,by,p,app,body){
  const literal=body.startsWith('/')
  let input=literal?body.slice(1):body
  let about=app==='workshop'?workshopHelp(input):''
  if(about){
    // Help covers nothing up, the refused sheet stays readable below it.
    about+='\n'+glance(s,by,p,app,null,'help')+' '+guide(app)
    input=''
  }
  if(guides.test(input.trim())||!literal&&!input.trim())input=''
  else if(literal&&!about&&!input.trim())throw Error('Missing desktop command.')
  const [op,arg]=split(input)
  if(deskPower(s)?.off&&input!=='power on')throw Error('Computer off. Use home → power on.')
  const program=op==='open'&&(['code','games'].includes(app)||app==='files'&&Object.hasOwn(s.files||{},arg)&&!find(p,[p.folder,arg].filter(Boolean).join('/')))
  if(program){
    const game=app==='games'
    if(!arg||!Object.hasOwn(s.files||{},arg)||game&&!games(s).includes(arg))throw Error('No such saved program.')
    // Same as selecting the file in the Games window. Only Run starts it.
    s.screen={id:(s.screen?.id||0)+1,by,title:arg,program:s.files[arg].text,text:'Opened '+arg+'.',at:s.time}
    s.heavy=(s.heavy||0)+1
    app='code';input=''
  }
  const system=shellApps.includes(app)||literal&&!(writers.includes(app)&&op==='page')||
    writers.includes(app)&&app!=='notes'&&['open','share'].includes(op)
  let message=about||''
  body=input
  if(input)validate(p,app,op,arg,system,literal)
  if(system&&input){
    const result=shellCommand(s,by,app,input)
    if(result){app=result.next;message=result.message;body=''}
    else validate(p,app,op,arg,false,literal)
  }
  if(deskPower(s)?.off)endProgram(s,'Powered off.')
  const cached=s.deskWindows?.[app]
  const previous=s.screen
  if(!program&&cached&&['code','workshop'].includes(app)&&(!body||app==='code')&&s.screen?.id!==cached.id){
    s.screen={...cached,id:(s.screen?.id||0)+1,at:s.time,off:false}
  }
  let doc=!body&&['calculator','music','paint','blocks'].includes(app)&&cached||shellDoc(p,app)
  let title=app==='code'&&s.screen?.title||menu[app]
  if(app==='code'&&body){
    const restored=s.screen
    try{
      if(['step','save'].includes(op)&&!s.screen?.program?.trim())throw Error('No program in the editor.')
      if(op==='save'&&!arg&&!Object.hasOwn(s.files||{},s.screen.title))throw Error('save takes a name for this new program.')
      return software(s,by,body)
    }catch(error){
      if(s.screen===restored&&previous!==restored)s.screen=previous
      throw error
    }
  }
  if(app==='maker'&&body&&op==='play')return software(s,by,'play')
  if(app==='model'){
    if(body)throw Error('No such action in Model.')
    doc=openModel(s,by).doc
  }else if(app==='terminal'){
    if(body&&op==='open')return openApp(s,by,arg)
    if(body&&op==='run')return software(s,by,body)
    doc=terminal(s,p,by,body)
    if(body)message=doc.summary||(op==='clear'?'Cleared.':'Empty.')
  }else if(app==='monitor'&&!body)doc=readings(s)
  else if(app==='map'){doc=mapDoc(s,body?(op==='find'?arg:body):'');if(body)message=doc.summary}
  else if(app==='messages'){
    if(body){
      const [,to,text]=/^(\S+)\s+([\s\S]+)$/.exec(op==='send'?arg:body)||[]
      if(!to)throw Error('send takes a recipient and text.')
      message=sendMessage(s,by,to,text)
    }
    const messages=inbox(s,by)
    doc={by,messages,summary:messages.map(m=>m.from+' · '+m.text).join('\n')}
  }else if(writers.includes(app)){
    const res=documentAction(s,p,app,body,by,literal)
    doc=res.doc;title=res.title;message=res.message||message
  }else if(app==='calendar'){
    doc=calendarAction(s,p,body)
    if(body)message=doc.summary||'No reminders.'
  }else if(app==='sky'&&!body)doc={summary:skyNow(s)}
  else if(app==='pictures'||app==='camera'){
    if(body&&op!=='show')throw Error('Use show picture name.')
    const feeds=cameras(s,by),items=titles(s,feeds)
    if(body){
      if(!items.includes(arg))throw Error('No picture with that title.')
      p.picture=arg;app='pictures';title=menu[app];message='Showing '+arg+'.'
    }
    doc={show:p.picture,feeds,feedKey:feeds.map(f=>f.title+'/'+f.at).join('|'),summary:items.join(', ')}
  }else if(app==='music'&&body){
    if(arg||!['play','stop'].includes(op))throw Error(String(msg('No such Music action.')))
    message=op==='play'?musicCommand(s,by,{action:'studio'}):musicCommand(s,by,{action:'stop',keepScore:true})
    doc=s.desk?.app==='music'&&s.desk.doc||s.deskWindows?.music||musicDoc(s,by)
  }else if(app==='calculator'&&body){
    doc.expression=body
    Object.assign(doc,calculate(body));message=doc.answer||'Graph of '+body+'.'
  }else if(body)throw Error('No such action in '+app+'.')
  if(app==='files'&&!doc.folder&&!doc.recent)doc.summary=[...doc.items.map(f=>f.name),...Object.keys(s.files||{}).filter(name=>!doc.search||name.toLowerCase().includes(doc.search.toLowerCase()))].join(', ')||(doc.search?'Nothing here is called “'+doc.search+'”.':'No files yet.'+((s.things||[]).length?'':' No machine or gadget has been built yet either.'))
  if(app==='workshop')doc.summary=workshopStatus(s)
  if(app==='printer')doc.summary=jobs(s)
  if(app!=='model')openDesk(s,app,doc,by,title)
  publish(s,by,app,doc,title,message)
  s.desk.help=guide(app)
  if(message&&!(op==='open'&&!body))return message
  const state=glance(s,by,p,app,doc,op)
  if(!s.desk.summary&&app!=='workshop')s.desk.summary=state
  return 'Opened '+app+'. '+(program?'Not run. ':'')+state+' '+guide(app)
}
