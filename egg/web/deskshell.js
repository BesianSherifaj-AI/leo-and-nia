// Commands are passed through the same "open app" channel by hands and studio.
import {deskPower,profile,notify,chrome} from './deskstate.js'
import {pathFor,leaf,parent,find,store,move,listing,split} from './deskdrive.js'
import {msg} from './lang.js'
export const musicHelp=()=>msg('Type play, stop or pause here, or use Play and Stop inside the Music screen. Pause stops playback without saving its position.')
export const menu={
  home:'Desktop',files:'Files',text:'Writer',table:'Tables',notes:'Notes',calculator:'Calculator',code:'Code',terminal:'Terminal',
  calendar:'Calendar',paint:'Paint',pictures:'Pictures',music:'Music',model:'Model',workshop:'Workshop',blocks:'Block studio',messages:'Messages',
  camera:'Camera',sky:'Sky',map:'Map',wiki:'Wiki',diary:'Diary',database:'Database',maker:'Game maker',games:'Games',slides:'Slides',monitor:'Monitor',printer:'Printer',settings:'Settings'
}
export const help={
  files:'mkdir name · cd folder · up · recent · pin folder · view list/grid · open name · move old | new · search words · share name | who · copy name · paste name',
  home:'open app · search words · minimize · close · maximize · side Overview/Notes/Alerts · shutdown · power on',
  settings:'theme Forest/Ocean/Dusk · side Overview/Notes/Alerts · quiet on/off · pin app · shutdown',
  code:'step · run · save name · install name · share name | who · launch name · update name',
  text:'write text · append text · save name · open name · copy · paste · new · # Heading, > Quote, - List',
  notes:'Write a note, or use /open name, /copy, /paste, /new, /save name',
  map:'find pond · find field · find a resident',
  monitor:'Live machine signals, radio channels and estimated PC power.',
  camera:'Browse public camera pictures. Use show title for a larger view.',
  sky:'Local date, weather, temperature and sky.',
  games:'Open a saved screen program and use its keys or pointer.',
  model:'Use the mouse and the buttons, or write code for your own 3D objects.',
  printer:'Live print queue. Send designs using the build tools.',
  paint:'Draw with the pointer. Use the palette and brush controls.',
  get music(){return String(musicHelp())},
  workshop:'Use the workshop sheet to edit mechanical designs.',
  blocks:'Browse the block library and building plans.',
  messages:'send Name message · open again to refresh the inbox',
  maker:'write rectangular maze, # walls . floor S start G goal · save name · play · arrow keys',
  table:'A1 5 · B1 =A1*2 · C1 =SUM(A1:B1) · AVG MIN MAX · save name · open name · page 0–4',
  database:'write Name | Count · add wood | 4 · find word · sort Count · save name',
  wiki:'read pond · write text with [[links]] and ![picture] · save title · copy · paste',
  slides:'write title and lines, separate slides with a line --- · present · next · back · stop · save name',
  calendar:'15m message · 2h message · 14:30 message · cancel 1',
  diary:'entry text · open name · page 0 · copy · paste · save name',
  pictures:'show title · select any camera picture or drawing',
  calculator:'Expression in x, or 5 km to m',terminal:'help · ls · cat name · whoami · time · echo text · open app · run name · clear'
}
export function publish(s,by,app,doc,title,message){
  const p=profile(s,by)
  const d=s.desk
  d.ui=chrome(s,p);d.summary=(doc.summary||doc.text||doc.answer||doc.items?.map(f=>f.name).join(', ')||message||'').slice(0,1100)
  d.help=help[app]||''
  if(message&&message!=='Opened '+app+'.'){
    d.notice=message.slice(0,105);d.noticeAt=s.time
  }
  return message||'Opened '+app+'.'
}
export function shellCommand(s,by,app,input){
  const p=profile(s,by),[cmd,arg]=split(input),pc=deskPower(s,true)
  const [a,b]=arg.split(/\s*\|\s*/)
  const valid=id=>Object.hasOwn(menu,id)
  const reply=(message,next=app)=>({message,next})
  if(cmd==='power'&&arg==='on'){pc.off=false;return reply('Power on.','home')}
  if(pc.off)throw Error('Computer off. Use home → power on.')
  if(cmd==='shutdown'){pc.off=true;delete pc.slide;return reply('Power off.','home')}
  if(cmd==='open'&&app==='home'&&valid(arg))return reply('',arg)
  if(cmd==='maximize'||cmd==='restore'||cmd==='position'){
    const windows=p.layout??={},layout=windows[app]??={}
    if(cmd!=='position'){layout.max=cmd==='maximize';return reply('')}
    const [x,y]=arg.split(' ').map(Number)
    if(![x,y].every(Number.isFinite))throw Error('Give x y.')
    layout.position=[Math.max(0,Math.min(app==='files'?470:336,x)),Math.max(60,Math.min(app==='files'?152:110,y))]
    return reply('')
  }
  if(cmd==='close'||cmd==='minimize'){
    if(cmd==='close')p.windows=p.windows.filter(id=>id!==app)
    return reply('',cmd==='close'?p.windows.at(-1)||'home':'home')
  }
  if(cmd==='theme'||cmd==='side'||cmd==='quiet'){
    const set={theme:['Forest','Ocean','Dusk'],side:['Overview','Notes','Alerts'],quiet:['on','off']}[cmd]
    const value=set.find(v=>v.toLowerCase()===arg.toLowerCase())
    if(!value)throw Error('Choose '+set.join(', ')+'.')
    p[cmd]=cmd==='quiet'?value==='on':value
    return reply(cmd+' · '+value)
  }
  if(cmd==='pin'&&arg==='folder'){
    if(!p.folder)throw Error('Open a folder to pin it.')
    const pins=favorites(p),on=pins.includes(p.folder)
    p.favorites=on?pins.filter(v=>v!==p.folder):[p.folder,...pins].slice(0,3)
    return reply(on?'Unpinned.':'Pinned '+p.folder+'.')
  }
  if(cmd==='pin'&&valid(arg)){p.pins=[arg,...p.pins.filter(k=>k!==arg)].slice(0,5);return reply('Pinned '+arg+'.')}
  if(cmd==='alerts'){p.notices=[];return reply('Alerts cleared.')}
  if(cmd==='search'||cmd==='recent'){p.recent=cmd==='recent';p.search=arg.slice(0,80);p.offset=0;return reply('','files')}
  if(cmd==='mkdir'){store(p,pathFor(p,arg),'folder','',s.time);return reply('Created '+arg+'.','files')}
  if(cmd==='view'&&app==='files'&&['list','grid'].includes(arg)){p.list=arg==='list';p.offset=0;return reply('')}
  if(cmd==='back'&&app==='files'){
    const last=p.back?.pop()||''
    p.folder=find(p,last)?.type==='folder'?last:'';p.recent=false;p.search='';p.offset=0;return reply('')
  }
  if(cmd==='up'||cmd==='cd'){
    const path=cmd==='up'?parent(p.folder):arg==='/'?'':pathFor(p,arg)
    if(path&&find(p,path)?.type!=='folder')throw Error('No such folder.')
    p.back=[...(p.back||[]),p.folder].slice(-15);p.folder=path;p.recent=false;p.search='';p.offset=0;return reply('','files')
  }
  if(cmd==='page'){p.offset=Math.max(0,Math.floor(+arg||0));return reply('','files')}
  if(cmd==='move'){move(p,find(p,pathFor(p,a)),pathFor(p,b||''));return reply('Moved to '+b+'.','files')}
  if(cmd==='share'&&app!=='code'){
    const f=find(p,pathFor(p,a))
    if(!f||f.type==='folder'||!Object.hasOwn(s.people||{},b)&&b!=='You')throw Error('Use share file | resident.')
    const other=profile(s,b),dest=leaf(f.path)
    store(other,dest,f.type,f.text,s.time);notify(other,by+' shared '+dest)
    return reply('Gave '+dest+' to '+b+'.')
  }
  if(cmd==='open'&&app!=='home'){
    const f=find(p,pathFor(p,arg))
    if(!f)throw Error('No such document.')
    if(f.type==='folder')return shellCommand(s,by,'files','cd '+arg)
    p.tabs[f.type]={path:f.path,text:f.text}
    return reply('Opened '+leaf(f.path)+'.',f.type)
  }
  if(app==='files'&&cmd==='copy'){
    const f=find(p,pathFor(p,arg))
    if(!f||f.type==='folder')throw Error('Choose a document.')
    p.clip=f.text;p.clipType=f.type;return reply('Copied '+arg+'.')
  }
  if(app==='files'&&cmd==='paste'){
    if(!p.clip)throw Error('Clipboard empty.')
    store(p,pathFor(p,arg),p.clipType||'text',p.clip,s.time)
    return reply('Pasted '+arg+'.')
  }
  if(cmd==='delete'&&app==='files'){
    const f=find(p,pathFor(p,arg))
    if(!f||p.files.some(x=>parent(x.path)===f.path))throw Error('Choose an existing file or empty folder.')
    p.files.splice(p.files.indexOf(f),1);return reply('Deleted '+arg+'.')
  }
  if(input&&['settings','home','files'].includes(app))throw Error(help[app])
}
function favorites(p){return (p.favorites||[p.pin]).filter(v=>v&&find(p,v)?.type==='folder')}
export function shellDoc(p,app){
  if(app==='files'){
    const items=p.recent?p.files.filter(f=>f.type!=='folder').sort((a,b)=>b.at-a.at).slice(0,24)
      .map(f=>({path:f.path,name:leaf(f.path),kind:f.type,version:f.version,preview:f.text.slice(0,100)})):listing(p,p.search)
    return {favorites:favorites(p),list:p.list,items,recent:p.recent,folder:p.folder,search:p.search,offset:p.offset||0,folders:p.files.filter(f=>f.type==='folder'&&!parent(f.path)).slice(0,7).map(f=>f.path)}
  }
  if(app==='home'||app==='settings')return {theme:p.theme,side:p.side,quiet:p.quiet,notices:p.notices,pins:p.pins,windows:p.windows}
  return {}
}
