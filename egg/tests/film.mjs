// node egg/tests/film.mjs [style]. One real-time edit at 60 fps.
// Measure through a separate Three camera. No 'visible' flags from the editor.
import {PerspectiveCamera,Vector3} from '../web/vendor/three.module.min.js'
import {createDirector,barred,hidden} from '../web/director.js'
import {body,within} from '../web/framing.js'
import {scenes,fixture,activities} from './lab/film-state.mjs'
const aspect=process.argv.includes('--upright')?9/16:16/9
const cam=new PerspectiveCamera(40,aspect,.04,320),project=(x,y,z)=>new Vector3(x,y,z).project(cam)
const pct=n=>(n*100/frames).toFixed(1)+'%',cuts=[],costs=[],ordinary=[],searches=[]
let frames=0,human=0,faces=0,repeats=0,crossings=0,blocked=0,inside=0,missed=0,bars=0
function behindHead(s,name,a,b){
  const d=b.map((x,i)=>x-a[i]),len=d[0]**2+d[1]**2+d[2]**2
  for(const other in s.people){
    const p=s.people[other]
    if(other===name||p.away)continue
    const x=p.x-a[0],y=1.6-(p.crouch||0)-a[1],z=p.z-a[2]
    const u=(x*d[0]+y*d[1]+z*d[2])/len
    if(u>0&&u<1&&(x-d[0]*u)**2+(y-d[1]*u)**2+(z-d[2]*u)**2<.13**2)return true
  }
  return false
}
const log={},lengths=[]
const reel=process.argv.includes('--all')?Object.fromEntries(activities.map(k=>[k,90])):scenes
for(const [k,seconds] of Object.entries(reel)){
  const d=createDirector({aspect,style:process.argv[2]}),step=fixture(k),recent=new Map()
  let current,sign,from=0,v
  log[k]=[];const startFaces=faces
  for(let i=0;i<seconds*60;i++){
    const t=i/60,s=step(t)
    const before=performance.now()
    const mode=d.update(s,1/60,x=>v=x,Vector3)
    const cost=performance.now()-before
    costs.push(cost);frames++
    if(mode!=='Live'){missed++;continue}
    const a=v.pos.toArray(),q=v.target.toArray(),hit=within(s.people[v.subject])?hidden:barred
    if(v.cut===current){
      ordinary.push(cost)
      if(cost>.3&&process.argv.includes('--trace'))console.log('slow',k,t.toFixed(3),v.type,cost.toFixed(3))
    }
    if(v.cut!==current){
      if(current){cuts.push(t-from);lengths.push(t-from)}
      searches.push(cost)
      current=v.cut;from=t
      log[k].push([+t.toFixed(2),v.type])
      const c=s.caption
      if(c?.words.some(w=>w.start<c.elapsed&&c.elapsed<w.end))inside++
      const tune=s.tune
      if(tune&&!tune.over&&t<tune.at+tune.length&&(t-tune.at)%((tune.beatsPerBar||4)*60/tune.bpm)>.06)bars++
      const u=v.pos.clone().sub(v.target),dir=Math.atan2(u.x,-u.z)
      const key=[v.subject,Math.round((dir+Math.PI)*12/Math.PI)%24,Math.round(u.y/u.length()*5),Math.round(Math.log2(u.length()/v.mm)*2)].join('/')
      if(t-recent.get(key)<180){repeats++;console.log('repeat',k,t,v.type,key,recent.get(key))}
      recent.set(key,t)
    }
    if(k==='talk'||k==='group'||k==='outside'){
      const l=s.people.Leo,r=s.people.Nia
      const now=Math.sign((r.x-l.x)*(a[2]-l.z)-(r.z-l.z)*(a[0]-l.x))
      if(sign&&sign!==now)crossings++
      sign=now
    }
    cam.position.copy(v.pos);cam.lookAt(v.target);cam.fov=v.fov;cam.updateProjectionMatrix();cam.updateMatrixWorld()
    let man=false,read=false,obscured=false
    for(const [n,p] of Object.entries(s.people)){
      const {eye,yaw}=body(s,n),y=eye[1]
      const e=project(...eye),chin=project(eye[0],y-.12,eye[2]),top=project(eye[0],y+.12,eye[2])
      const covers=hit(s,a,eye)||behindHead(s,n,a,eye)
      if(v.cast.includes(n)&&covers)obscured=true
      if(covers)continue
      const inFrame=p=>Math.max(Math.abs(p.x),Math.abs(p.y),Math.abs(p.z))<1
      if(inFrame(e)||inFrame(project(p.x,y-.34,p.z)))man=true
      const angle=Math.acos(Math.cos(Math.atan2(a[0]-eye[0],eye[2]-a[2])-yaw))*180/Math.PI
      const eyes=[-.034,.034].every(u=>{
        const at=[eye[0]+u*Math.cos(yaw),y,eye[2]+u*Math.sin(yaw)]
        return inFrame(project(...at))&&!hit(s,a,at)&&!behindHead(s,n,a,at)
      })
      if(inFrame(e)&&inFrame(chin)&&inFrame(top)&&eyes&&angle>=15&&angle<=55&&top.y-chin.y>=.36)read=true
    }
    if(!v.cast.length&&hit(s,a,q,({music:'piano',print:'fabricator',computer:'computer'})[k]))obscured=true
    if(obscured)blocked++
    if(man)human++
    if(read)faces++
  }
  // Include the visible tail of every recording in the duration statistics.
  cuts.push(seconds-from)
  console.log(k,((faces-startFaces)/seconds/60*100).toFixed(1),log[k].map(([t,type])=>type+'@'+t).join(' '))
}
const mean=a=>a.reduce((s,c)=>s+c,0)/a.length
const p99=a=>a.slice().sort((a,b)=>a-b)[Math.floor(.99*a.length)]
console.log(JSON.stringify({frames,human:pct(human),readable:pct(faces),shots:searches.length,mean:+mean(cuts).toFixed(2),shortestCut:+Math.min(...lengths).toFixed(2),minWithTails:+Math.min(...cuts).toFixed(2),max:+Math.max(...cuts).toFixed(2),repeats,crossings,blocked,inside,missed,offBar:bars,ms:{mean:+mean(costs).toFixed(4),p99:+p99(costs).toFixed(4),maxNonCut:+Math.max(...ordinary).toFixed(3),overBudget:ordinary.filter(t=>t>.3).length,maxCut:+Math.max(...searches).toFixed(3)}}))
