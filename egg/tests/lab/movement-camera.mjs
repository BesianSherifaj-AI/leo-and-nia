// node egg/tests/lab/movement-camera.mjs [--hour] [--before=work/before4] [job ...]
// Both directors consume the same tick. The old copy must keep its own
// shots and framing imports. The independent observer uses today's geometry.
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {Vector3} from '../../web/vendor/three.module.min.js'
import {body,eyesClear} from '../../web/framing.js'
import {createDirector} from '../../web/director.js'
import {tick} from '../../web/engine.js'
import {activity,jobs} from './movement-live.mjs'
import {scenario} from './movement-scenes.mjs'
import {streamWorld} from './stream-world.mjs'

const args=process.argv.slice(2),before=args.find(k=>k.startsWith('--before='))?.slice(9)
const editions={after:createDirector}
if(before)editions.before=(await import(pathToFileURL(resolve(before,'director.js')))).createDirector
const extras=['crouch','bow','fall','balance','twist','side','jump']
const choices=args.filter(k=>!k.startsWith('--'))
const all=[...jobs,...extras,'lie','walk','run','turn','hug','high five','shoulder touch','idle']
const make=()=>({frames:0,face:0,low:0,readable:0,blocked:0,down:0,steep:0,missing:0,
  cuts:0,short:0,spoken:0,speaker:0,front:0,level:0,top:0,clipped:0})
const percent=(n,d)=>Math.round(1000*n/(d||1))/10
function result(r){
  return {frames:r.frames,cast:r.face,low:percent(r.low,r.face),readableLow:percent(r.readable,r.face),
    front:percent(r.front,r.face),level:percent(r.level,r.face),upper:percent(r.top,r.face),clipped:r.clipped,blocked:r.blocked,meanDown:Math.round(r.down/(r.face||1)*10)/10,steep:percent(r.steep,r.face),
    shotSeconds:Math.round(r.frames/3/(r.cuts||1))/10,shots:r.cuts,under5:r.short,
    speaker:percent(r.speaker,r.spoken),missing:r.missing}
}
function record(s,v,r,id){
  if(!v){r.missing++;return}
  if(s.caption){r.spoken++;if(v.cast.includes(s.caption.who))r.speaker++}
  if(!v.cast.length)return
  r.face++
  const a=v.pos.toArray(),u=v.target.clone().sub(v.pos).normalize()
  const down=-Math.asin(u.y)*180/Math.PI
  r.down+=Math.max(0,down)
  if(down>12)r.steep++
  const right=new Vector3(-u.z,0,u.x).normalize(),up=right.clone().cross(u)
  const h=Math.min(Math.tan(v.fov*1.082*Math.PI/360),id==='after'&&v.mm>=35?10.125/35:Infinity)
  let low=false,clear=true,readable=false,front=false,level=false,top=false,clipped=false
  for(const n of v.cast){
    const b=body(s,n),dir=new Vector3(...b.eye).sub(v.pos)
    const within=a[1]-(b.p.y||0)<1.7
    const ok=eyesClear(s,b,a)
    low||=within;clear&&=ok
    const yaw=Math.atan2(-dir.x,dir.z)
    const pitch=Math.atan2(-dir.y,Math.hypot(dir.x,dir.z))
    const dot=Math.sin(pitch)*Math.sin(b.pitch)+Math.cos(b.pitch)*Math.cos(pitch)*Math.cos(yaw-b.yaw)
    const seen=b.eyes.every(pt=>{
      const q=new Vector3(...pt).sub(v.pos),d=q.dot(u)
      return d>.04&&Math.abs(q.dot(right))<h*16/9*d&&Math.abs(q.dot(up))<h*d
    })
    // Count front through three quarters. Two-shots need one readable face.
    readable||=seen&&within&&ok&&dot>=.5
    front||=seen&&within&&ok&&Math.cos(yaw-b.yaw)>=.5
    const y=.5-dir.dot(up)/dir.dot(u)/h*.5
    top||=seen&&y>=.2&&y<.43
    level||=a[1]-(b.p.y||0)>=1.25&&a[1]-(b.p.y||0)<=1.65&&down<=12
    clipped||=!seen
  }
  if(low)r.low++
  if(level)r.level++
  if(front)r.front++
  if(top)r.top++
  if(clipped)r.clipped++
  if(readable)r.readable++
  if(!clear)r.blocked++
}
function fixture(k){
  if(['day','evening','hour'].includes(k))return streamWorld(k)
  if(!extras.includes(k))return activity(k)
  const {s}=scenario(k,'Leo')
  return {s,step:()=>tick(s,1/30)}
}
const totals=Object.fromEntries(Object.keys(editions).map(k=>[k,make()]))
for(const k of args.includes('--hour')?['hour']:choices.length?choices:all){
  // Mirror the public snapshot's blocks field without touching worker state.
  const a=fixture(k),s=Object.create(a.s)
  const runs=Object.entries(editions).map(([id,create])=>({id,d:create({aspect:16/9,focus:false}),r:make(),lastCut:-1e6}))
  const seconds=k==='hour'?3600:['day','evening'].includes(k)?64:20
  for(let frame=1;frame<=seconds*30;frame++){
    a.step(2)
    s.blocks=a.s.grid?.cells||a.s.blocks
    if(k==='hour'&&frame%2700===0)console.log('time',Math.round(s.time),...['Leo','Nia'].map(n=>s.people[n].action?.op||s.people[n].seated||'-'))
    for(const run of runs){
      const {id,d,r}=run
      r.frames++
      if(id==='before'&&s.caption&&s.caption.who!==run.talking){
        run.talking=s.caption.who
        if(frame-run.lastCut>84&&d.subject!==run.talking){d.next();run.lastCut=frame}
      }
      let shot
      d.update(s,1/30,v=>shot=v,Vector3)
      if(shot&&shot.cut!==run.cut){
        if(run.at&&frame-run.at<150)r.short++
        r.cuts++;run.cut=shot.cut;run.at=frame
        if(args.includes('--marks'))console.log(k,id,(frame/30).toFixed(2),shot.subject,shot.type,shot.mm,
          shot.pos.toArray().map(x=>+x.toFixed(2)),shot.target.toArray().map(x=>+x.toFixed(2)))
      }
      record(s,shot,r,id)
    }
  }
  for(const {id,r} of runs){
    console.log(k,id,JSON.stringify(result(r)))
    for(const key of Object.keys(r))if(typeof r[key]==='number')totals[id][key]+=r[key]
  }
}
for(const [id,r] of Object.entries(totals))console.log('TOTAL',id,JSON.stringify(result(r)))
