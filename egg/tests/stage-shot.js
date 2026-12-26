// ../tools/shot.py . work/full.jpg "cam=full" --page tests/stage-shot.html --size 1920x1080 --js window.metrics
import {createWorld} from '../web/engine.js'
import {createScene} from '../web/scene.js'
import {createStageRoom} from '../web/stageroom.js'
import {createStageCast} from '../web/stagecast.js'

const q=new URLSearchParams(location.search)
// shot.py serves egg/ as its root. Production serves egg/web/ instead.
const get=window.fetch
window.fetch=(url,...args)=>get(typeof url==='string'&&url.startsWith('/models/')?new URL('../web'+url,import.meta.url):url,...args)
const s=createWorld(),stage=createStageRoom(s,{},null,()=>false,()=>{})
const scene=createScene(document.querySelector('canvas'),()=>{},false,null,{ratio:1,pixels:2100000})
scene.setQuality(1,2100000,1536)
const camera=createStageCast('full')
s.people.You.away=true
s.sky.hour=Number(q.get('hour')||14);s.sky.sync=false
stage.command('set',{camera:q.get('cam')||'full',backdrop:q.get('set')||'dusk',beat:true})
stage.command('bring',{who:q.get('who')||'both'})
Object.assign(s,{blocks:s.grid.cells,news:{n:1,all:true},notes:{},gear:{},shots:[],sheets:{wall:s.lines,garden:s.boards.garden.lines}})
const chat={enabled:true,current:{who:'both',user:'Aria',mode:'ask',text:'Act like a pair of wind-up robots'},
  poll:{left:23,options:[{who:'Nia',text:'Spin',votes:34},{who:'Leo',text:'Wave',votes:15},{who:'both',text:'Dance',votes:51}]}}
function step(dt){
  stage.advance(dt)
  const view={...s,stage:{...stage.public(),chat:q.has('empty')?{}:chat}}
  camera.update(view,dt,scene.setShot,'stage')
  scene.render(view,'Live',dt)
}
const next=()=>new Promise(done=>requestAnimationFrame(done))
for(let i=0;i<32;i++){step(1/60);await next()}
const metrics=window.metrics={calls:scene.info().render.calls,triangles:scene.info().render.triangles,textures:scene.info().memory.textures}
if(q.has('measure')){
  const frame=[]
  for(let i=0;i<120;i++){
    const t=performance.now()
    step(1/60);await next()
    frame.push(performance.now()-t)
  }
  metrics.fps=+(120000/frame.reduce((a,b)=>a+b)).toFixed(1)
  metrics.p95=+frame.sort((a,b)=>a-b)[113].toFixed(1)
}
window.lab={step}
document.title='ready'
