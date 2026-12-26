// Render via ../tools/shot.py . work/views.jpg --page tests/lab/join4-views.html --js 'window.lab.info()' view=stand view=talk view=sit view=stage
// Use view=draw&who=Leo or Nia with cam=back/top, or cam=left/right/far at the board.
// JOIN5: append &light=day or &light=evening to stand, talk, laugh, sit, draw, stage and side.
// The production lighting controller reads the chosen light hour, independent of local date.
import {createWorld,enqueue,tick,snapPose} from '../../web/engine.js'
import {createScene} from '../../web/scene.js'
import {Vector3} from '../../web/vendor/three.module.min.js'
import {createStageRoom} from '../../web/stageroom.js'
import {createStageCast} from '../../web/stagecast.js'
import {start,step} from '../../web/express.js'

const get=window.fetch
window.fetch=(url,...args)=>get(typeof url==='string'&&url.startsWith('/models/')?new URL('../../web'+url,import.meta.url):url,...args)
const query=new URLSearchParams(location.search),view=query.get('view')||'stand',who=query.get('who')||'Leo'
const s=createWorld(),names=['Leo','Nia'],report={view,who}
s.people.You.away=true
const light=query.get('light'),hour=light==='evening'?20:14
Object.assign(s.sky,{hour,sync:false,rate:0,weather:'clear'})
s.show={bodies:'real'}
const outfit=query.get('outfit')
if(['casual','sporty','evening'].includes(outfit))for(const n of names)s.cast[n].look.outfit=outfit
const place=(name,x,z,yaw=Math.PI)=>{
  Object.assign(s.people[name],{x,z,yaw})
  snapPose(s,name)
}
const voices={}
let scene,stage,cast
const room=createScene(document.querySelector('canvas'),()=>{},false,ctx=>{
  scene=ctx.scene;return {draw(){},stale(){},dispose(){}}
},{ratio:1,tags:false,mouth:name=>voices[name],bubbles:()=>false})
const shot=(pos,target,fov)=>room.setShot({pos:new Vector3(...pos),target:new Vector3(...target),fov})
const advance=(until,limit=900)=>{
  for(let i=0;i<limit;i++){
    tick(s,1/60)
    if(until())return
  }
  throw Error('No '+view+' pose after '+limit+' frames')
}
function pose(){
  names.forEach((n,i)=>place(n,i?.49:-.49,1.6))
  shot([-.36,1.22,4.77],[0,.89,1.6],36)
  if(view==='stage'){
    stage=createStageRoom(s,{},null,()=>false,()=>{})
    stage.command('set',{camera:'full',backdrop:light==='day'?'open':'dusk',beat:true})
    stage.command('bring',{who:'both'})
    cast=createStageCast('none')
  }else if(view==='sit'){
    names.forEach((n,i)=>{
      place(n,i?-2.35:-3.65,-.55)
      enqueue(s,n,[{op:'sit',target:'bench'}])
    })
    advance(()=>names.every(n=>s.people[n].seated==='bench'))
    shot([-2.37,1.13,1.83],[-3,.68,-1.17],36)
  }else if(view==='side'){
    names.forEach((n,i)=>place(n,i?.58:-.58,1.6,Math.PI+(i?-.98:.98)))
    advance(()=>s.time>=.5)
    shot([0,1.14,4.1],[0,1.11,1.6],35)
  }else if(view==='talk'||view==='laugh'){
    // Same muscle weights as the resident's [laugh] cue in express.py.
    const laugh={'mouth corners up':.9,'cheeks up':.8,'jaw open':.45,squint:.45,'upper lip up':.3,'eye corners tightened':.7,'lower lids up':.55,laugh:1}
    const moves=Object.entries(view==='laugh'?laugh:{'mouth corners up':.42}).map(([part,amount])=>({part,amount}))
    names.forEach((n,i)=>{
      place(n,i?.36:-.36,1.6,Math.PI+(i?.79:-.79))
      start(s,n,[{at:'start',moves}])
      if(view==='talk'){
        s.people[n].speaking=true
        voices[n]={shapes:i?{viseme_oh:.7}:{viseme_aa:.75}}
      }
    })
    for(let i=0;i<33;i++){step(s,1/60);tick(s,1/60)}
    shot([0,1.56,3.4],[0,1.45,1.6],27)
  }else if(view==='draw'){
    const p=s.people[who]
    enqueue(s,who,[{op:'look',target:'tray'},{op:'approach',target:'pen'},{op:'take',target:'pen'},
      {op:'approach',target:'board'},{op:'draw',target:'board',points:[[.39,.47],[.5,.38],[.6,.49],[.61,.58]]}])
    advance(()=>s.lines.length>=9)
    Object.assign(report,{lines:s.lines.length,tool:p.held,action:p.action?.op})
    shot([p.x+1.18,1.83,p.z+1.76],[p.x+.14,1.41,p.z-.19],32)
  }
  const p=s.people[who],cam=query.get('cam')
  if(cam==='back'||cam==='top'){
    const side=view==='draw'?1:-1,target=[p.x,1.6,p.z-.055*side]
    shot(cam==='top'?[p.x,2.23,p.z+.03*side]:[p.x+.033,1.565,p.z+.57*side],target,31)
  }
  if(cam==='left'||cam==='right')shot([p.x+(cam==='left'?-.36:.36),1.39,p.z+.63],[p.x,1.57,p.z],25)
}
function render(){
  if(stage){stage.advance(1/60);cast.update({...s,stage:stage.public()},1/60,room.setShot,'stage')}
  if(light)s.sky.light=hour
  room.render(stage?{...s,stage:stage.public()}:s,'Live',1/60)
}
async function run(){
  pose()
  Object.assign(s,{blocks:s.grid.cells,news:{n:1,all:true},notes:{},gear:{},shots:[],sheets:{wall:s.lines,garden:s.boards.garden.lines}})
  const until=performance.now()+15000,faces={}
  do{
    render()
    scene.traverseVisible(m=>{if(m.isSkinnedMesh&&m.material.name==='Head'&&m.morphTargetDictionary?.jawOpen!=null)faces[m.userData.name]=m})
    if(performance.now()>until)throw Error('Models missing')
    await new Promise(requestAnimationFrame)
  }while(!names.every(n=>faces[n]))
  if(query.get('cam')==='far'){
    const p=s.people[who]
    shot([p.x+.82,1.85,p.z+8.35],[p.x,1.6,p.z],2.6)
  }
  for(let i=0;i<10;i++)render()
  scene.traverseVisible(m=>{
    if(m.isSkinnedMesh&&m.userData.name===who&&/^Hair/.test(m.material.name))report.hair=m.name
  })
  report.faces=names.map(n=>{const m=faces[n],v=n==='Nia'?'viseme_oh':'viseme_aa'
    return [n,m.morphTargetInfluences[m.morphTargetDictionary[v]],s.people[n].seated||'']})
  report.light=s.sky.light??s.sky.hour
  report.outfit=s.cast[who].look.outfit
  report.triangles=room.info().render.triangles
  if(view==='laugh'){
    report.laugh=names.map(n=>{
      const m=faces[n],value=k=>m.morphTargetInfluences[m.morphTargetDictionary[k]]
      return [n,s.people[n].face.laugh,value('jawOpen'),value('mouthSmileLeft')]
    })
    if(report.laugh.some(([,cue,jaw,smile])=>!(cue>.5&&jaw>.05&&smile>.1)))throw Error('Laugh cue missing')
  }
  if(view==='sit'&&report.faces.some(([,v,seat])=>seat!=='bench'))throw Error('Bench contact missing')
  report.stage=!!stage?.public().active
  if(!report.hair)throw Error('Hair missing on '+who)
  if(view==='stage'&&!report.stage)throw Error('Stage missing')
  if(view==='talk'&&report.faces.some(([,v])=>!(v>.5)))throw Error('Visemes missing')
  if(view==='draw'&&(report.tool!=='pen'||report.action!=='draw'))throw Error('Missing pen contact')
}
try{await run()}catch(e){report.error=String(e.stack||e).slice(0,450)}
window.lab={info:()=>report,step:()=>{if(!report.error)render()}}
document.title='ready'
