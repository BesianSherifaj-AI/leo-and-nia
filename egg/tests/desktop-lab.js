// Measure Canvas submission separately from frame execution and the room renderer.
import {createWorld} from '../web/engine.js'
import {createDesktop,apps} from '../web/desktop.js'
import {computerPanel} from '../web/deskpanel.js'
import {hostDesk,startTyping,openApp} from '../web/deskedit.js'
import {runComputer,showProgram,stepProgram} from '../web/deskprogram.js'
import {apply} from '../web/workshop.js'
import {batches,carData} from './rig.js'
import fixture from './lab/desk-shot.mjs'
const s=createWorld(),query=new URLSearchParams(location.search)
const desktop=createDesktop(document.querySelector('canvas')),report={apps:[],errors:[]}
const draw=()=>desktop.update(s)
const check=(v,msg)=>{if(!v)report.errors.push(msg)}
const stats=a=>{
  a.sort((x,y)=>x-y)
  return {mean:+(a.reduce((x,y)=>x+y,0)/a.length).toFixed(3),p95:+a[Math.ceil(.95*a.length)-1].toFixed(3),max:+a.at(-1).toFixed(3)}
}
function machine(){
  for(const ops of [...batches('Cart',carData()).slice(0,-1),[{op:'look',mode:query.get('mode')||'exploded'}]]){
    const r=apply(s,'You',{rev:s.work.drafts.You?.rev||0,ops})
    check(r.ok,r.text)
  }
  draw()
}
function test(){
  fixture(s,{query});draw()
  const src=s.screen.program
  for(const a of apps()){
    if(a.id==='workshop')continue
    openApp(s,'You',a.id,a.id==='calculator'?'x*x':a.id==='notes'?'Test note':'')
    draw();report.apps.push(a.id)
  }
  startTyping(s,'Nia',{name:'Octagon.py',program:''},{do:'run',program:src})
  const times=[]
  for(let i=0;i<32;i++){
    s.time+=.075;const t=performance.now();check(draw(),'Missed typing redraw');times.push(performance.now()-t)
  }
  report.typingMs=stats(times)
  const begin=performance.now()
  for(let i=0;i<60;i++)check(!draw(),'Unchanged frame redrawn')
  report.idleMs=(performance.now()-begin)/60
  const program='screen.size(320,180)\nx=80\ndef frame(dt):\n    global x\n    screen.clear("navy")\n    if key("right"):\n        x+=1\n    screen.circle(x,90,16,"gold")\n    screen.text(30,15,str(mouse()["x"]))'
  const result=runComputer(s,'You',program,{title:'Controls'})
  check(result.ok,result.error)
  showProgram(s,'You','Controls',program,result.out)
  const room={s,h:{},send:(cmd,what,value,name)=>hostDesk(s,what,value,name)}
  const panel=computerPanel({bind:f=>f()},room,{},()=>{}),canvas=panel.querySelector('canvas')
  canvas.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight'}))
  draw();desktop.input({type:'pointermove',x:960,y:480,buttons:0},room.send)
  const frames=[]
  for(let i=0;i<20;i++){
    s.time+=1/30;stepProgram(s,1/30)
    const t=performance.now();draw();frames.push(performance.now()-t)
  }
  report.frameMs=stats(frames)
  report.controlX=s.monitor.ops[0]?.[1];report.mouse=s.monitor.ops[1]?.[3]
  check(report.controlX===100&&report.mouse==='160',s.monitor.error||'Input failed')
  canvas.dispatchEvent(new KeyboardEvent('keyup',{key:'ArrowRight'}))
  stepProgram(s,1/30);check(s.monitor.ops[0]?.[1]===100,'Release failed')
  draw();const visual=s.monitor.visual;stepProgram(s,1/30)
  check(s.monitor.visual===visual,'Static picture changed on an idle frame')
  fixture(s,{query});draw()
}
try{if(query.has('machine'))machine();else test()}catch(e){report.errors.push(e.stack)}
window.lab={info:()=>report,step(){}}
document.title='ready'
