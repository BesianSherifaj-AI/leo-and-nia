import {openDesk,profile,notify} from './deskstate.js'
import {saveFile,checkSource,runComputer,programInfo,deskInput,endProgram,connectDisplay,tapMouse} from './deskprogram.js'
import {store,pathFor} from './deskdrive.js'
import {openApp,isMusicRequest} from './deskapps.js'
import {activeDesk,seatPC} from './deskstations.js'
import {seatedKeyLead,seatedTyping,typingLength,typingLimit} from './deskkeys.js'
export {openApp}

export function editSource(src,r){
  const text=String(r.program??'')
  if(r.do==='edit lines'){
    const m=/^(?:lines?\s*)?(\d+)(?:\s*(?:-|–|to|and|,)\s*(\d+))?$/i.exec(String(r.name||'').trim())
    const a=Number(m?.[1]),b=Number(m?.[2]??a),rows=src?src.split('\n'):[]
    if(!m||a<1||b<a||a>rows.length+1||b>Math.max(rows.length,a))throw Error('Give a line or range, 1 to '+rows.length+', or '+(rows.length+1)+' to append.')
    rows.splice(a-1,b-a+1,...(text?text.split('\n'):[]))
    return checkSource(rows.join('\n'))
  }
  if(r.do==='replace'){
    const [before,after,...rest]=text.split('\n---\n')
    if(!before||after===undefined||rest.length||src.split(before).length!==2)throw Error('Give one unique old piece, a line containing --- and the replacement.')
    return checkSource(src.replace(before,()=>after))
  }
  return checkSource(text.trim()?text:src)
}
function change(a,text){
  if(text!==a.program){
    a.revisions=[...(a.revisions||[]),a.program||''].slice(-8)
    a.program=text
  }
}
// Show only the new span. Opening a file is instantaneous.
export function startTyping(s,n,a,r){
  const pc=s.pcs?.[activeDesk(s)]
  if(pc)pc.input='egg'
  const person=s.people?.[n],seated=person?.seated==='computer'&&seatPC(person)===activeDesk(s)
  if(r.do==='open app'||r.do==='mouse'||r.do==='key'){
    const text=r.do==='open app'?r.program||r.name:r.name
    const keys=seated&&text&&r.do!=='mouse'?seatedTyping(s,n,text,r.do==='key'?text:undefined):null
    const seconds=keys?seatedKeyLead+typingLength(keys)/keys.rate:Math.min(typingLimit,Math.max(.38,(text?.length||1)/16))
    if((s.desk||keys&&!a.secret)&&text&&!(a.secret&&r.do==='open app'&&isMusicRequest(r.name,r.program))){
      const desk=s.desk||openDesk(s,'home',{},n)
      desk.input={by:n,text,mouse:r.do==='mouse',at:s.time,rate:text.length/seconds,until:s.time+seconds,
        ...(keys?{...keys,at:s.time+seatedKeyLead}:{})}
      desk.rev++
    }
    return seconds
  }
  if(!['run','test','save it','edit lines','replace','build it','put it on the chip'].includes(r.do)||!r.program)return .32
  const old=a.program||''
  let next
  try{next=r.do==='test'?old+'\n'+r.program:editSource(old,r)}catch{return .32}
  let i=0,j=0
  while(i<old.length&&old[i]===next[i])i++
  while(j<Math.min(old.length,next.length)-i&&old.at(-1-j)===next.at(-1-j))j++
  const text=next.slice(i,next.length-j)
  if(!text)return .32
  const keys=seated?seatedTyping(s,n,text):{text,rate:text.length/Math.min(typingLimit,Math.max(.35,text.length/16))}
  const seconds=typingLength(keys)/keys.rate,ready=seated?seatedKeyLead:0
  const desk=openDesk(s,'code',{typing:{head:next.slice(0,i),...keys,tail:next.slice(next.length-j)}},n,a.name||'Program')
  desk.at+=ready
  return seconds+ready
}
export function hostDesk(s,what,src,name){
  try{
    if(what==='app'&&name==='files'&&src?.kind==='handoff'){
      const {to,name:file,text}=src
      if(!Object.hasOwn(s.people||{},to)||typeof file!=='string'||/[\\/]/.test(file)||typeof text!=='string'||text.includes('\0'))throw Error('Choose a recipient and a text file.')
      if(/\.py$/i.test(file)){
        if(Object.hasOwn(s.files||{},file))throw Error('Choose a new Python file name.')
        saveFile(s,file,text,'You')
      }else{
        const p=profile(s,to)
        store(p,pathFor(p,'/'+file),'text',text,s.time)
      }
      notify(profile(s,to),'You shared '+file)
      return {text:'Handed '+file+' to '+to+'.'}
    }
    if(what==='open'){
      if(!Object.hasOwn(s.files||{},name))throw Error('No such file.')
      recordScreen(s,{name,program:s.files[name].text},'You','Opened '+name+'.','',false)
      return {text:'Opened '+name+'.'}
    }
    if(what==='page'&&s.desk?.app==='files'){openDesk(s,'files',{offset:Math.max(0,Math.floor(+src)||0)},'You','Files');return}
    if(what==='input'){deskInput(s,src);return}
    if(what==='stop'){endProgram(s);return {text:'Stopped.'}}
    if(what==='app')return {text:openApp(s,'You',name,src||'')}
    if(what==='display')return {text:connectDisplay(s,name)}
    if(what==='save')return {text:saveFile(s,name,src,'You')}
    if(what==='undo'){
      const old=s.files?.[name]?.history?.at(-1)
      if(!old)throw Error('No earlier saved version.')
      return {text:saveFile(s,name,old.text,'You')}
    }
  }catch(e){return {text:e.message,bad:true}}
}
export function takePhoto(s,n,title,eyes){
  if(!eyes||s.minds?.[n]?.vision===false)return 'Camera unavailable.'
  try{
    const src=eyes(n)
    if(!src?.startsWith('data:image/jpeg')||src.length>360000)return 'No usable camera picture.'
    s.deskPhotos=[...(s.deskPhotos||[]),{src,by:n,title:title||n,at:s.time}].slice(-6)
    openDesk(s,'camera',{},n,'Camera')
    return 'Saved picture '+(title||n)+' to Camera. It keeps the last six public pictures.'
  }catch(e){return 'Camera failed. '+e.message}
}
export function deskAction(s,n,a,r,say){
  const log=msg=>{a.told=msg;a.log=[...(a.log||[]),msg].slice(-5)},before=a.program
  try{
    switch(r.do){
      case 'take picture':log(r.photoResult||'Camera unavailable.');break
      case 'edit lines':case 'replace':change(a,editSource(a.program||'',r));say(a.program===before?'Nothing changed. '+(r.do==='edit lines'?'Line '+String(r.name).replace(/^lines?\s*/i,'')+' of the program already reads':'The text already reads')+' exactly like this.':'Edited. '+a.program.split('\n').length+' lines. Not run since.');break
      case 'undo':{
        const old=a.revisions?.pop()??s.files?.[a.name]?.history?.at(-1)?.text
        if(old===undefined)throw Error('No earlier revision.')
        a.program=old;say('Restored the previous text in the editor.');break
      }
      case 'save it':{
        const text=editSource(a.program||'',r)
        if(!text.trim())throw Error('There is no program yet.')
        const name=r.name||a.name||'Program '+(Object.keys(s.files||{}).length+1)
        const msg=saveFile(s,name,text,n);change(a,text);a.name=name;say(msg);break
      }
      case 'test':{
        if(!r.program?.trim())throw Error('Put test statements in program.')
        const res=runComputer(s,n,(a.program||'')+'\n'+r.program,{title:a.name||'Test'})
        if(res.ok)endProgram(s,'Test finished.')
        say(res.error||'Test completed.',res.out);break
      }
      case 'key':{
        if(!r.name||!deskInput(s,{type:'key',key:r.name,down:true,seconds:.35}))throw Error('Run a frame program and give a key name.')
        a.pressed={key:r.name,visual:s.monitor.visual,frames:s.monitor.frames};log('Pressed '+r.name+'. '+programInfo(s));break
      }
      case 'mouse':{
        const [x,y,click]=String(r.name).split(/\s+/)
        tapMouse(s,+x,+y,click==='click');log('Mouse sent. '+programInfo(s));break
      }
      case 'stop':endProgram(s);log('Stopped.');break
      case 'display':log(connectDisplay(s,r.name));break
      case 'open app':{
        log(openApp(s,n,r.name,r.program,a.secret))
        if(['code','games'].includes(s.desk?.app)&&s.screen?.program!==undefined&&r.program){
          change(a,s.screen.program);a.name=s.screen.title
        }
        break
      }
      default:
        if(['run','build it','put it on the chip'].includes(r.do)&&r.program?.trim())change(a,checkSource(r.program))
        return false
    }
  }catch(e){a.computerError=e.message;if(r.do==='open app')log(e.message);else say(e.message)}
  return true
}
export function recordScreen(s,a,by,head,body,run){
  const title=a.name||a.title||'Program',text=(head+'\n'+body).slice(0,3000)
  s.screen={id:(s.screen?.id||0)+1,by,title,program:a.program||'',text,at:s.time}
  s.heavy=(s.heavy||0)+1
  const app=run&&s.monitor?.graphic&&!s.monitor.error?'games':'code'
  openDesk(s,app,{},by,title,run&&app==='code'?{x:1470,y:51}:null)
}
export function fileIndex(s){
  return Object.entries(s.files||{}).map(([name,q])=>({name,by:q.by,version:q.version||1,lines:q.text?.split('\n').length||0,at:q.at,graphic:/\bscreen\.|\bpc\.(?:window|size|clear|pixel|line|rect|circle|text|sprite|button)\(|def frame\(/.test(q.text),preview:q.text?.slice(0,100)}))
}
