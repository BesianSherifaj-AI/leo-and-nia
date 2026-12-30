// One compositor for the physical monitor, studio and eyes. Measure time on the world clock.
import {frameKit,bounds,windowMenu,appName,appLabel} from './deskframe.js'
import text from './apps/text.js'
import table from './apps/table.js'
import wiki from './apps/wiki.js'
import diary from './apps/diary.js'
import database from './apps/database.js'
import slides from './apps/slides.js'
import calendar from './apps/calendar.js'
import pictures from './apps/pictures.js'
import terminal from './apps/terminal.js'
import maker from './apps/maker.js'
import map from './apps/map.js'
import messages from './apps/messages.js'
import monitor from './apps/monitor.js'
import home from './apps/home.js'
import settings from './apps/settings.js'
import {drawingKit,colors} from './deskui.js'
import {view} from './workshop.js'
import {clockText,dateText} from './clock.js'
import modelApp from './apps/model.js'
import code from './apps/code.js'
import {typedLength} from './deskkeys.js'
import games from './apps/games.js'
import music from './apps/music.js'
import paint from './apps/paint.js'
import blocks from './apps/blocks.js'
import files from './apps/files.js'
import workshop from './apps/workshop.js'
import {sky,calculator,notes,camera,printer} from './apps/utilities.js'
import {t,getLanguage} from './lang.js'
import {localizeDeskglance,printerDocument,printerSummary} from './deskglance.js'
export {drawingKit,colors,openDesk}
import {openDesk} from './deskstate.js'
import {activeDesk} from './deskstations.js'
import {encodePicture} from './picture-encoder.js'
const programs=new Map(),W=1920,H=938,top=70
export function registerApp(app){
  if(!app?.id||typeof app.draw!=='function')throw Error('Desktop app needs id and draw().')
  programs.set(app.id,app)
}
for(const app of [home,settings,terminal,maker,map,messages,monitor,modelApp,text,table,wiki,diary,database,slides,calendar,pictures,code,workshop,files,notes,calculator,games,music,paint,blocks,camera,sky,printer])registerApp(app)
export const apps=()=>[...programs.values()]
export const clock=s=>s.sky?clockText(s):'--:--'
export function activity(s){
  const count=s.deskLoad??Object.values(s.minds||{}).filter(p=>p.thinking).length
  return count?t('{count} thinking',{count}):s.monitor?.running?t('Frame  ·  {ms} ms',{ms:(s.monitor.ms??0).toFixed(1)}):t('Idle')
}
function current(s){
  if(s.desk&&(!s.screen||s.desk.screen===s.screen.id||s.desk.at>=s.screen.at))return s.desk
  const q=s.screen
  return q&&!q.off?{...q,app:q.work||s.work?.screen?'workshop':'code',rev:q.id}: {app:'sky',doc:{}}
}
function documentFor(s,d,app,invalidate){
  const q=s.screen||{},m=s.monitor,files=s.fileIndex||Object.entries(s.files||{}).map(([name,f])=>({name,by:f.by,version:f.version||1,preview:f.text?.slice(0,130)}))
  const doc=d.doc||{}
  switch(app.id){
    case 'model':return {...doc,invalidate}
    case 'code':{
      const same=m?.title===q.title&&!doc.typing&&!doc.edited
      return {...doc,at:d.at,title:d.title||q.title||'Untitled',program:q.program||'',output:doc.typing?'':q.text,
        vars:same?m?.vars:{},error:same?m?.error:'',files}
    }
    case 'games':return {monitor:m,files,league:s.arena?.league}
    case 'workshop':return {view:s.work?view(s):null}
    case 'home':case 'settings':return {...doc,...d.ui,by:d.by,date:s.sky?dateText(s):''}
    case 'files':return {...doc,full:d.ui?.max,items:[...(doc.items||[]),...(!doc.folder&&!doc.recent?[...files,...(s.gallery||[]).map(f=>({...f,kind:'Drawing'})),...(s.things||[]).map(t=>({...t,kind:'Machine'})),...(s.makes||s.grid?.makes||[]).map(t=>({...t,kind:'Building'})),...(s.libraryIndex||[]),...(s.tune?[{...s.tune,kind:'Music'}]:[])].filter(f=>!doc.search||String(f.name||f.title).toLowerCase().includes(doc.search.toLowerCase())):[])]}
    case 'notes':return doc.notes?doc:{...doc,notes:s.notes2||[]}
    case 'wiki':case 'pictures':return {...doc,images:[...(doc.feeds||[]),...(s.deskPhotos||[]),...(s.gallery||[]),...(s.album||[]),...(s.photos||[]),...(s.camera?.photos||[])],invalidate}
    case 'camera':return {photos:[...(s.deskPhotos||s.photos||s.camera?.photos||doc.photos||[]),...(doc.feeds||[])],invalidate}
    case 'paint':return {...doc,...app.read(s)}
    case 'printer':return printerDocument(s)
    case 'sky':return {sky:s.sky,clock:clock(s),date:s.sky?dateText(s):''}
    default:return Object.keys(doc).length?doc:app.read?.(s)||doc
  }
}
// Public snapshots omit document contents. Keep the window and its controls
// without calling an app's draw or input handlers on a redacted document.
function canDraw(id,doc){
  switch(id){
    case 'calendar':return Array.isArray(doc.events)
    case 'database':return Array.isArray(doc.fields)&&doc.fields.length>0&&Array.isArray(doc.result)
    case 'maker':return typeof doc.text==='string'
    case 'map':return Array.isArray(doc.points)
    case 'messages':return Array.isArray(doc.messages)
    case 'monitor':return Number.isFinite(doc.wh)&&Array.isArray(doc.machines)&&Array.isArray(doc.radio)
    case 'slides':return Array.isArray(doc.pages)&&typeof doc.text==='string'
    case 'terminal':return Array.isArray(doc.lines)
    case 'wiki':return Array.isArray(doc.articles)
    default:return true
  }
}
function yHitSearch(e,b){const x=(e.x-b.x)/b.k,y=(e.y-b.y)/b.k;return x>=1220&&x<1440&&y>=40&&y<=138}
function arrow(g,x,y){
  g.save();g.translate(x,y);g.beginPath()
  for(const p of [[0,0],[2,32],[10,24],[17,39],[24,35],[16,21],[29,21]])g.lineTo(...p)
  g.closePath();g.strokeStyle='#0e202e';g.lineWidth=4;g.stroke();g.fillStyle='white';g.fill();g.restore()
}
export function createDesktop(canvas){
  canvas.width=W;canvas.height=1080
  const g=canvas.getContext('2d',{alpha:false}),ui=drawingKit(g),c=colors
  let key,app,doc,lastStroke,dirty=true,stamp=0,d,b,dock,menu='',query='',choices=[],drag,oldBar,layout,viewport,off=false
  const invalidate=()=>{dirty=true}
  ui.invalidate=invalidate
  const kit=frameKit(g,ui,invalidate)
  function update(s){
    d=current(s)
    if(d.ui?.off){
      if(off&&!dirty)return false
      off=true;dirty=false;key=layout=null;menu='';app=home
      g.fillStyle='#030707';g.fillRect(0,0,W,1080);stamp++;return true
    }
    // Keep the frame, input and cache key on the same fallback as the rendered app.
    if(!programs.has(d.app))d={...d,app:sky.id}
    const id=d.app,t=s.time||0,m=s.monitor,typing=d.doc?.typing
    app=programs.get(id)
    const q=s.screen,now=clock(s),load=activity(s)
    const part=typing?typedLength(typing,t-d.at):0
    const anim=app.fps&&id==='music'&&(d.doc?.playing||s.tune&&!s.tune.over)?Math.floor(t*Math.min(app.fps,30)):0
    const ink=id==='paint'&&(s.sheets?.wall||s.lines)
    if(ink&&(doc?.lines!==ink||ink.at(-1)!==lastStroke)){dirty=true;lastStroke=ink.at(-1)}
    const frame=id==='paint'?ink?.length:id==='games'?m?.visual??(s.arena?.league?JSON.stringify(s.arena.league.rows):m?.serial):id==='workshop'&&s.work?.screen?.thing?Math.floor(t*8):id==='sky'?now+s.sky?.weather:id==='printer'?printerSummary(s):id==='files'?s.fileIndex?.length+'/'+s.gallery?.length+'/'+s.things?.length:id==='code'?m?.error:app.frame?.(s)
    const input=d.input,count=input&&t>=input.at&&t<input.until&&!input.mouse?typedLength(input,t-input.at):0
    const typed=count?(input.key??input.text.slice(0,count)).slice(-32):''
    const body=[id,d.rev,q?.id,frame,part,anim,getLanguage(),id==='files'?s.fileIndex?.at(-1)?.at:''].join('/')
    const notice=typed|| (d.ui?.quiet?'':d.notice&&t-d.noticeAt<4?d.notice:q?.text&&t>=q.at&&t-q.at<3.5&&!typing&&q.id===d.screen?String(q.text).split('\n')[0].slice(0,42):'')
    const bar=[id,d.by,now,load,notice].join('/')
    if(!dirty&&body===key&&oldBar===bar&&!off)return false
    off=false;b=bounds(d)
    const shape=[id,id==='home'?d.rev:'',d.doc?.folder,d.doc?.recent,d.doc?.list,d.title,b.x,b.y,b.k,d.ui?.theme,d.ui?.pins,d.windows,programs.size].join('/')
    const redraw=dirty||shape!==layout
    if(redraw){
      if(!b.full)kit.background(d,b)
      dock=kit.dock(d,b);layout=shape
    }
    if(redraw||oldBar!==bar){kit.bar(d,b,now,load,notice);oldBar=bar}
    if(redraw||body!==key){
      doc=documentFor(s,d,app,invalidate)
      if(!canDraw(id,doc))doc=null
      g.save();g.translate(b.x,b.y);g.scale(b.k,b.k);g.beginPath()
      g.roundRect(0,0,W,H,b.full?0:[0,0,18,18]);g.clip()
      // An opaque game paints its whole viewport. Keep untouched letterbox bars.
      const area=id==='games'&&m?.graphic&&!m.error&&!m.mouse&&!d.caret&&!menu&&/^#[0-9a-f]{6}$/i.test(m.bg)?m.w+'/'+m.h:null
      if(id!=='home'&&(redraw||!area||area!==viewport)){g.fillStyle=c.bg;g.fillRect(0,0,W,H)}
      viewport=area
      try{
        if(doc){
          const point=app.draw(g,{w:W,h:H,t,active:true},doc,ui)||d.caret
          if(point&&Number.isFinite(point.x)&&Number.isFinite(point.y))arrow(g,point.x,point.y)
        }else ui.text(appLabel(id),W/2,H/2,48,c.muted,{align:'center'})
      }finally{g.restore()}
      key=body
      if(menu){
        const installed=(d.ui?.installed||[]).map(title=>({id:'code',title,action:'launch '+title}))
        choices=[...apps(),...(menu==='windows'?[]:installed)].filter(a=>(menu!=='windows'||d.windows?.includes(a.id))&&(a.id+' '+a.title).toLowerCase().includes(query.toLowerCase()))
        kit.launcher(choices,query,menu==='windows')
      }
    }
    dirty=false;stamp++;return true
  }
  function input(e,send){
    const open=(id,action='')=>{menu=query='';invalidate();send('program','app',action,id)}
    const command=action=>open(app.id,'/'+action)
    if(off){if(e.type==='pointerdown'||e.key==='Enter')open('home','power on');return}
    if(!b)return
    if(app.id==='paint'&&(e.type==='wheel'||e.type==='pointerdown'))invalidate()
    const down=e.type==='pointerdown',key=e.type==='keydown'
    if(menu){
      if(key){
        if(e.key==='Escape')menu=query=''
        else if(e.key==='Enter')choices.length&&menu!=='search'?open(choices[0].id,choices[0].action):open('files','search '+query)
        else if(e.key==='Backspace')query=query.slice(0,-1)
        else if(e.key.length===1&&query.length<48)query+=e.key
        invalidate()
      }else if(down){
        const i=Math.floor((e.x-313)/261)+5*Math.floor((e.y-224)/110)
        if(e.x>=313&&e.x<1618&&e.y>=224&&e.y<884&&choices[i])open(choices[i].id,choices[i].action)
        else if(e.x<269||e.x>1651||e.y<91||e.y>922){menu=query='';invalidate()}
      }
      return
    }
    if(drag&&e.type==='pointerup'){
      const x=e.x-drag.x,y=e.y-drag.y;drag=null;command('position '+x+' '+y);return
    }
    if(down&&app.id==='files'&&b.full&&yHitSearch(e,b)){menu='search';query='';invalidate();return}
    if(down&&e.y<=60&&e.x<windowMenu(app.id)+261){menu=e.x>=windowMenu(app.id)+132?'search':e.x>163?'windows':'start';invalidate();return}
    if(down&&e.y<=60&&!b.full&&e.x>1820)return open('settings')
    if(down&&e.y>=dock.y&&e.x>=dock.x){
      const id=dock.ids[Math.floor((e.x-dock.x)/dock.size)]
      if(id)return open(id)
    }
    if(down&&app.id!=='home'&&e.y<b.y&&e.y>=b.y-(b.caption||62)&&e.x>=b.x&&e.x<b.x+W*b.k){
      const gap=b.x+W*b.k-e.x
      if(app.id==='files'&&!b.full){
        const left=e.x-b.x
        if(left<122)return command(left<52?'close':left<86?'minimize':'maximize')
        if(left>328&&left<465)return open('files',left<390?'back':'up')
        if(gap<86){menu='start';invalidate();return}
        if(gap<156){menu='search';invalidate();return}
        if(gap<290)return open('files',gap<230?'view list':'view grid')
        drag={x:left,y:e.y-b.y+b.caption};return
      }
      if(gap<178)return command(gap<60?'close':gap<119?b.full?'restore':'maximize':'minimize')
      if(!b.full)drag={x:e.x-b.x,y:e.y-b.y+b.caption}
      return
    }
    const x=(e.x-b.x)/b.k,y=(e.y-b.y)/b.k
    if((x<0||x>W||y<0||y>=H)&&e.type!=='pointerup')return
    const kind=e.type.startsWith('key')?'key':e.type==='wheel'?'wheel':'pointer'
    if(doc)app?.host?.[kind]?.({...e,x,y},doc,send)
  }
  return {canvas,update,input,invalidate,get stamp(){return stamp},get app(){return app?.id},get menu(){return menu}}
}
// A compact second screen uses the same facts as the main window.
export function portrait(canvas,s){
  const g=canvas.getContext('2d'),{panel,text,colors:c,code}=drawingKit(g)
  const q=s.screen||{},m=s.monitor,side=s.desk?.ui
  if(side?.off){g.fillStyle='#030707';g.fillRect(0,0,540,960);return}
  if(side?.side==='Alerts'||side?.side==='Notes'){
    panel(0,0,540,960,c.bg,0)
    text(t(side.side),35,79,44,c.accent)
    const entries=side.side==='Alerts'?side.notices:side.notes
    ;(entries||[]).slice(-6).reverse().forEach((v,i)=>String(v).match(/.{1,30}/g)?.slice(0,3).forEach((line,j)=>text(line,35,155+i*130+j*34,26,c.ink,{max:470})))
    return
  }
  g.fillStyle='#111e2b';g.fillRect(0,0,540,960)
  panel(0,0,540,102,'#1c3041',0)
  text('Egg · '+t('Workspace'),30,65,32,c.ink,{weight:650})
  text(clock(s),506,65,32,c.accent,{align:'right'})
  text(activity(s),32,164,30,c.accent)
  const title=s.desk?.title,label=s.desk?appName(programs.has(s.desk.app)?s.desk.app:sky.id):'Files'
  const appTitle=title===label?t(label):title||q.title||t(label)
  text(appTitle,32,249,46,c.ink,{max:470})
  const files=s.fileIndex||[],vars=Object.entries(m?.vars||{})
  if(vars.length&&(!s.desk||['code','games'].includes(s.desk.app))){
    text(t('LIVE VALUES'),32,316,23,c.muted,{weight:700})
    vars.slice(0,6).forEach(([name,value],i)=>{
      const y=370+53*i,n=Number(value)
      text(name,32,y,28,c.blue,{mono:true,max:175})
      text(Number.isFinite(n)?String(+n.toPrecision(6)):value.length>16?value.slice(0,15)+'…':value,504,y,28,c.ink,{mono:true,align:'right',max:280})
    })
  }else if(files.length){
    files.slice(0,7).forEach((f,i)=>text(f.name,32,321+i*52,28,c.blue,{max:465}))
  }else{
    text(s.sky?.weather||t('Clear'),32,355,42,c.warm)
    text(s.sky?dateText(s):'',32,407,26,c.muted,{max:460})
  }
  panel(0,720,540,240,'#0a1521',0)
  const printing=s.desk?.app==='printer'
  text(printing?t('PRINTER'):m?.error?t('ERROR'):s.printer?t('PRINTER'):t('CONSOLE'),30,779,25,m?.error?c.error:c.muted,{weight:700})
  const message=printing?printerSummary(s).replace(/\. (?=Fabricator)/g,'.\n'):m?.error||s.printer?.name||s.desk?.summary||m?.out||q.text||t('Ready')
  localizeDeskglance(message).split('\n').slice(0,4).forEach((str,i)=>text(str,30,819+i*35,27,c.accent,{mono:true,max:476}))
}
let crop,cropDesk
// Drawn at once. The promise is only for packing the finished picture.
export function desktopImage(s){
  if(typeof document==='undefined')return ''
  // The same app and revision can be open on both monitors.
  const pc=activeDesk(s)
  // Linux pixels travel only through the public resident shot route.
  if(s.pcs?.[pc]?.input==='linux')return ''
  crop??=createDesktop(document.createElement('canvas'))
  if(pc!==cropDesk){crop.invalidate();cropDesk=pc}
  crop.update(s)
  const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=576
  canvas.getContext('2d').drawImage(crop.canvas,0,0,1024,576)
  return encodePicture(canvas,.91)
}
