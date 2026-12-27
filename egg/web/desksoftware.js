import {profile,notify,openDesk} from './deskstate.js'
import {checkSource,runComputer,debugStep,saveFile,showProgram} from './deskprogram.js'
import {compile} from './code.js'
import {split} from './deskdrive.js'
import {gameSource} from './apps/maker.js'

export function software(s,by,input){
  const p=profile(s,by),[op,arg]=split(input),files=s.files||{},installed=p.installed??=[]
  let name=s.screen?.title||'Untitled.py',src=s.screen?.program||'',message=''
  const item=id=>installed.find(x=>x.name===id)
  if(op==='write'){src=checkSource(arg);message='Edited.'}
  else if(op==='new'){name=arg||'Untitled.py';src='';message='New program.'}
  else if(op==='copy'){p.clip=src;p.clipType='text';message='Code copied.'}
  else if(op==='paste'){src=checkSource(src+p.clip);message='Pasted.'}
  else if(op==='save'){
    name=arg||name;message=saveFile(s,name,src,by)
  }else if(op==='install'||op==='update'){
    const old=item(arg)
    if(!Object.hasOwn(files,arg))throw Error('Save the program first.')
    if(old&&op==='install')throw Error('Already installed. Use update '+arg+'.')
    if(!old&&(op==='update'||installed.length>=12))throw Error('Install first. Up to 12 programs.')
    const {text,version}=files[arg],valid=compile(checkSource(text))
    if(!valid.ok)throw Error('line '+valid.line+': '+valid.message+' Check the syntax before installing.')
    const next={name:arg,source:text,version:version||1}
    if(old)Object.assign(old,next)
    else installed.push(next)
    message='Installed '+arg+' · v'+next.version+'.'
  }else if(op==='share'){
    const [id,who]=arg.split(/\s*\|\s*/),pkg=item(id)
    if(!pkg||!Object.hasOwn(s.people||{},who))throw Error('Use share installed name | resident.')
    const other=profile(s,who)
    const inbox=other.packages??=[]
    if(inbox.length>=12)throw Error('Their package inbox is full.')
    inbox.push({...pkg,from:by});notify(other,by+' sent '+id+' · use code accept '+id)
    message='Shared '+id+' with '+who+'.'
  }else if(op==='accept'){
    const i=p.packages?.findIndex(x=>x.name===arg)??-1
    if(i<0)throw Error('No such package.')
    const old=item(arg)
    if(!old&&installed.length>=12)throw Error('Remove a program first.')
    const pkg=p.packages.splice(i,1)[0]
    if(old)Object.assign(old,pkg)
    else installed.push(pkg)
    message='Installed '+arg+' from '+pkg.from+'.'
  }else if(op==='uninstall'){
    const i=installed.findIndex(x=>x.name===arg)
    if(i<0)throw Error('Program not installed.')
    installed.splice(i,1);message='Uninstalled '+arg+'.'
  }else if(op==='step'){
    message=debugStep(s,by,src,name)
  }else if(['run','launch','play'].includes(op)){
    if(op==='play'){src=gameSource(p.tabs.maker?.text||'');name='Game maker'}
    else if(op==='launch'){
      const pkg=item(arg)
      if(!pkg)throw Error('Install '+arg+' first.')
      src=pkg.source;name=arg
    }else if(arg){
      if(!Object.hasOwn(files,arg))throw Error('No such Python file.')
      src=files[arg].text;name=arg
    }
    if(!src.trim())throw Error('Open or write a program first.')
    const result=runComputer(s,by,src,{title:name})
    message=result.error||result.out||s.monitor.status
    showProgram(s,by,name,src,message)
    if(!result.ok)throw Error(message)
    return message
  }else if(op==='list')message=installed.map(x=>x.name+' v'+x.version).join(', ')||'No installed programs.'
  else throw Error('Use write, save, step, run, install, launch, share, accept, update, uninstall or list.')
  s.screen={id:(s.screen?.id||0)+1,by,title:name,program:src,text:message,at:s.time}
  const d=openDesk(s,'code',{edited:op==='write'||op==='new'||op==='paste',debug:op==='step'?s.monitor.line:0,installed:installed.map(x=>x.name)},by,name)
  d.summary=(message+'\n'+src).slice(0,1000)
  return message
}
