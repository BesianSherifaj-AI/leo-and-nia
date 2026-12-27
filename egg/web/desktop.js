// One compositor for the physical monitor, studio and eyes. Measure time on the world clock.
import {drawingKit,colors} from './deskui.js'
import {view} from './workshop.js'
import {clockText,dateText} from './clock.js'
import modelApp from './apps/model.js'
import code from './apps/code.js'
import games from './apps/games.js'
import music from './apps/music.js'
import paint from './apps/paint.js'
import blocks from './apps/blocks.js'
import files from './apps/files.js'
import workshop from './apps/workshop.js'
import {sky,calculator,notes,camera,printer} from './apps/utilities.js'
export {drawingKit,colors,openDesk}
import {openDesk} from './deskstate.js'
const programs=new Map(),W=1920,H=938,top=70
export function registerApp(app){
  if(!app?.id||typeof app.draw!=='function')throw Error('Desktop app needs id and draw().')
  programs.set(app.id,app)
}
for(const app of [code,workshop,files,notes,calculator,games,music,paint,blocks,camera,sky,printer,modelApp])registerApp(app)
export const apps=()=>[...programs.values()]
export const clock=s=>s.sky?clockText(s):'--:--'
export function activity(s){
  const count=s.deskLoad??Object.values(s.minds||{}).filter(p=>p.thinking).length
  return count?count+' thinking':s.monitor?.running?'Frame  ·  '+(s.monitor.ms??0).toFixed(1)+' ms':'Idle'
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
      const same=m?.title===q.title&&!doc.typing
      return {...doc,at:d.at,title:d.title||q.title||'Untitled',program:q.program||'',output:doc.typing?'':q.text,
        vars:same?m?.vars:{},error:same?m?.error:'',files}
    }
    case 'games':return {monitor:m,files,league:s.arena?.league}
    case 'workshop':return {view:view(s)}
    case 'files':return {...doc,items:[...files,...(s.gallery||[]).map(f=>({...f,kind:'Drawing'})),...(s.things||[]).map(t=>({...t,kind:'Machine'})),...(s.makes||s.grid?.makes||[]).map(t=>({...t,kind:'Building'})),...(s.libraryIndex||[]),...(s.tune?[{...s.tune,kind:'Music'}]:[])]}
    case 'notes':return {notes:[...(s.notes2||[]),...(doc.notes||[])]}
    case 'camera':return {photos:s.deskPhotos||s.photos||s.camera?.photos||doc.photos||[],invalidate}
    case 'printer':return {jobs:s.deskQueue||s.prints?.map(p=>({name:p.name,by:p.by,done:p.i,total:p.total}))||(s.printer?[s.printer]:[])}
    case 'sky':return {sky:s.sky,clock:clock(s),date:s.sky?dateText(s):''}
    default:return Object.keys(doc).length?doc:app.read?.(s)||doc
  }
}
function arrow(g,x,y){
  g.save();g.translate(x,y);g.beginPath()
  for(const p of [[0,0],[2,32],[10,24],[17,39],[24,35],[16,21],[29,21]])g.lineTo(...p)
  g.closePath();g.strokeStyle='#0e202e';g.lineWidth=4;g.stroke();g.fillStyle='white';g.fill();g.restore()
}
export function createDesktop(canvas){
  canvas.width=W;canvas.height=1080
  const g=canvas.getContext('2d',{alpha:false}),ui=drawingKit(g),c=colors
  let bodyKey,barKey,dockKey,app,doc,dirty=true,panes=[],stamp=0,viewport
  const invalidate=()=>{dirty=true}
  function update(s){
    const d=current(s),id=d.app,t=s.time||0,m=s.monitor,typing=d.doc?.typing
    app=programs.get(id)||sky
    const q=s.screen,now=clock(s),who=d.by||'',load=activity(s)
    const part=typing?Math.min(typing.text.length,Math.floor((t-d.at)*typing.rate)):0
    const anim=app.fps?Math.floor(t*Math.min(app.fps,30)):0
    const frame=id==='games'?m?.visual??(s.arena?.league?JSON.stringify(s.arena.league.rows):m?.serial):id==='workshop'&&s.work?.screen?.thing?Math.floor(t*8):id==='sky'?now+s.sky?.weather:id==='printer'?s.printer?.done:id==='files'?s.fileIndex?.length+'/'+s.gallery?.length+'/'+s.things?.length:id==='code'?m?.error:''
    const body=[id,d.rev,q?.id,frame,part,anim,id==='files'?s.fileIndex?.at(-1)?.at:''].join('/')
    const notice=q?.text&&t>=q.at&&t-q.at<3.5&&!typing&&q.id===d.screen?String(q.text).split('\n')[0].slice(0,42):''
    const bar=[id,who,d.title,now,load,m?.running,notice].join('/')
    const dock=id+'/'+programs.size+'/'+d.windows?.join()
    const changed=dirty||body!==bodyKey||bar!==barKey||dock!==dockKey
    if(!changed)return false
    if(bar!==barKey||dirty){
      g.fillStyle='#0a1420';g.fillRect(0,0,W,top)
      for(let i=0;i<3;i++)ui.panel(30+i*12,24-i*4,7,25+i*4,c.accent,3)
      ui.text(app.title,90,48,35,c.ink,{weight:650})
      ui.text(d.title&&d.title!==app.title?d.title:'',321,47,30,c.muted,{max:notice?316:690})
      if(notice){ui.panel(671,11,430,47,'#243548',10);ui.text(notice,695,44,25,m?.error?c.error:c.accent,{max:378})}
      ui.text(who,1258,47,29,c.warm,{align:'right',max:notice?123:225})
      ui.panel(1304,27,15,15,load==='Idle'?c.muted:c.accent,8)
      ui.text(load,1339,46,28,c.accent,{max:312});ui.text(now,1885,48,36,c.ink,{mono:true,align:'right'})
      barKey=bar
    }
    if(body!==bodyKey||dirty){
      doc=documentFor(s,d,app,invalidate)
      g.save();g.translate(0,top);g.beginPath();g.rect(0,0,W,H);g.clip()
      // A game paints its entire viewport. Retain its borders between frames.
      const area=id==='games'&&m?.graphic&&!m.error&&!m.mouse?d.rev+'/'+m.w+'/'+m.h:null
      const fullFrame=area&&area===viewport&&!dirty&&/^#[a-f0-9]{6}$/i.test(m.bg)
      viewport=area
      if(!fullFrame){g.fillStyle=c.bg;g.fillRect(0,0,W,H)}
      try{
        const point=app.draw(g,{w:W,h:H,t,active:true},doc,ui)||d.caret
        if(point&&Number.isFinite(point.x)&&Number.isFinite(point.y))arrow(g,point.x,point.y)
      }finally{g.restore()}
      bodyKey=body
    }
    if(dock!==dockKey||dirty){
      g.fillStyle='#0c1723';g.fillRect(0,1008,W,72);panes=[]
      const cell=W/programs.size
      for(const a of programs.values()){
        const x=panes.length*cell,on=a===app
        if(on)ui.panel(x+5,1014,cell-10,59,'#214741',12)
        ui.text(a.icon,x+cell*.15,1055,29,on?c.accent:c.blue,{align:'center',max:34})
        ui.text(a.title,x+cell*.59,1054,programs.size<11?29:24,on?c.accent:c.ink,{align:'center',weight:on?700:500,max:cell*.7})
        if(d.windows?.includes(a.id))ui.panel(x+cell*.4,1072,cell*.2,4,c.accent,2)
        panes.push(a.id)
      }
      dockKey=dock
    }
    dirty=false;stamp++;return true
  }
  function input(e,send){
    if(e.y>=1008){
      if(e.type==='pointerdown')send('program','app','',panes[Math.floor(e.x/W*panes.length)])
      return
    }
    const kind=e.type.startsWith('key')?'key':e.type==='wheel'?'wheel':'pointer'
    app?.host?.[kind]?.({...e,y:e.y-top},doc,send)
  }
  return {canvas,update,input,invalidate,get stamp(){return stamp},get app(){return app?.id}}
}
// A compact second screen uses the same facts as the main window.
export function portrait(canvas,s){
  const g=canvas.getContext('2d'),{panel,text,colors:c,code}=drawingKit(g)
  const q=s.screen||{},m=s.monitor
  g.fillStyle='#111e2b';g.fillRect(0,0,540,960)
  panel(0,0,540,102,'#1c3041',0)
  text('Workspace',30,65,37,c.ink,{weight:650})
  text(clock(s),506,65,32,c.accent,{align:'right'})
  text(activity(s),32,164,30,c.accent)
  text(q.title||'Files',32,249,46,c.ink,{max:470})
  const files=s.fileIndex||[],vars=Object.entries(m?.vars||{})
  if(vars.length){
    text('LIVE VALUES',32,316,23,c.muted,{weight:700})
    vars.slice(0,6).forEach(([name,value],i)=>{
      const y=370+53*i,n=Number(value)
      text(name,32,y,28,c.blue,{mono:true,max:175})
      text(Number.isFinite(n)?String(+n.toPrecision(6)):value.slice(0,16),504,y,28,c.ink,{mono:true,align:'right',max:280})
    })
  }else if(files.length){
    files.slice(0,7).forEach((f,i)=>text(f.name,32,321+i*52,28,c.blue,{max:465}))
  }else{
    text(s.sky?.weather||'Clear',32,355,42,c.warm)
    text(s.sky?dateText(s):'',32,407,26,c.muted,{max:460})
  }
  panel(0,720,540,240,'#0a1521',0)
  text(m?.error?'ERROR':s.printer?'PRINTER':'CONSOLE',30,779,25,m?.error?c.error:c.muted,{weight:700})
  const message=m?.error||s.printer?.name||m?.out||q.text||'Ready'
  message.split('\n').slice(0,4).forEach((str,i)=>text(str,30,819+i*35,27,c.accent,{mono:true,max:476}))
}
let crop
export function desktopImage(s){
  if(typeof document==='undefined')return ''
  crop??=createDesktop(document.createElement('canvas'))
  crop.update(s)
  const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=576
  canvas.getContext('2d').drawImage(crop.canvas,0,0,1024,576)
  return canvas.toDataURL('image/jpeg',.91)
}
