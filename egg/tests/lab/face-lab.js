import {faceMuscles,createFaceMuscles} from '../../web/facemuscle.js'
import {start,step} from '../../web/express.js'
import {mouthAt} from '../../web/voiceplay.js'
import {DefaultLoadingManager} from '../../web/vendor/three.module.min.js'

const q=new URLSearchParams(location.search),$=selector=>document.querySelector(selector)
const decode=k=>JSON.parse(decodeURIComponent((q.get(k)||'null').replaceAll('+',' ')))
const capture=q.has('capture'),sheet=q.has('sheet')
if(!q.has('cam')){q.set('cam','face');history.replaceState(null,'','?'+q)}
if(capture)document.body.classList.add('capture')
const preview=q.get('preview')
if(/^face-preview-[a-z0-9_]+$/.test(preview)){
  DefaultLoadingManager.setURLModifier(url=>{
    const head=url.match(/\/models\/(head-(?:leo|nia)\.glb)(?:\?.*)?$/)
    return head?new URL('./'+preview+'/'+head[1],import.meta.url).href:url
  })
}
await import('./lab.js')
const {s,people,picture,camera,scene}=window.lab
const canvas=$('canvas'),hero=people[0],p=s.people[hero.n]
const motor=createFaceMuscles(hero.n),line=decode('line'),cues=decode('cues')
let elapsed=0,paused=false,previous=0,w=0,h=0
if(cues)for(const {n} of people)start(s,n,cues)
function advance(dt,render=true){
  elapsed+=dt
  if(cues)step(s,dt)
  else p.face={...p.face,pulls:motor.update(dt),blink:$('#blink').checked}
  for(const o of people){
    const info={dt,t:elapsed,alive:true,name:o.n,s,mouth:line&&mouthAt(line,elapsed+Number(q.get('seek')))}
    o.motion.update(s.people[o.n],info)
    o.face.update(s.people[o.n],info)
    if(render){
      o.soft.update(dt,s.people[o.n],info)
      o.body.update?.(dt,s.people[o.n],info)
    }
  }
  if(render)picture.render(scene,camera,dt)
}
function resize(x,y){
  if(w===x&&h===y)return
  w=x;h=y;picture.resize(w,h,1)
  camera.aspect=w/h;camera.updateProjectionMatrix()
}
function frame(t){
  const box=$('article')
  resize(box.clientWidth,box.clientHeight)
  if(!paused)advance(Math.min(.05,(t-previous)/1000))
  previous=t
  requestAnimationFrame(frame)
}
function ui(){
  const pose={}
  for(const name of Object.keys(faceMuscles)){
    const value=q.get(name)?.split(',').map(Number)
    pose[name]=[0,1].map(i=>Math.max(0,Math.min(1,value?.[i]||0)))
  }
  $('#link').checked=q.has('linked')
  $('#blink').checked=!q.has('still')
  for(const key of ['who','cam','light']){
    const el=$('#'+key)
    if(q.has(key))el.value=q.get(key)
    el.onchange=()=>{
      for(const [name,values] of Object.entries(pose)){
        if(values.some(Boolean))q.set(name,values.join(','))
        else q.delete(name)
      }
      if($('#link').checked)q.set('linked',1);else q.delete('linked')
      if($('#blink').checked)q.delete('still');else q.set('still',1)
      q.set(key,el.value);location.search=q
    }
  }
  const values=[]
  for(const [name,m] of Object.entries(faceMuscles)){
    const el=document.createElement('div'),label=name.replace(/[A-Z]/g,c=>' '+c.toLowerCase())
    el.className='row'
    el.innerHTML='<div>'+m.plain+'<small>'+label+'</small></div>'
    const pair=[]
    for(const side of ['left','right']){
      const input=document.createElement('input')
      const index=pair.length
      Object.assign(input,{type:'range',min:0,max:1,step:.01,value:pose[name][index]})
      motor.set(name,side,pose[name][index])
      input.setAttribute('aria-label',side+' '+label)
      input.oninput=()=>{
        const linked=$('#link').checked
        if(linked)for(const other of pair)other.value=input.value
        pose[name]=pair.map(control=>Number(control.value))
        motor.set(name,linked?'both':side,Number(input.value))
        $('output').textContent=(linked?'Both sides':side)+' · '+label+' · '+Math.round(100*input.value)+'%'
      }
      pair.push(input);values.push(input);el.append(input)
    }
    $('#controls').append(el)
  }
  $('#reset').onclick=()=>{
    motor.relax()
    for(const v of Object.values(pose))v.fill(0)
    for(const input of values)input.value=0
    $('output').textContent='Relaxed'
  }
  $('#pause').onclick=()=>{$('#pause').textContent=(paused=!paused)?'Resume':'Pause'}
  $('output').textContent='Drag a slider to contract a muscle'
  frame(performance.now())
}

// Keep 25 Hz independent of display rate. Each cell comes from a complete
// 3D pass, with the same worker playback and absolute voice sampling as live.
if(sheet){
  const page=document.createElement('canvas')
  page.width=innerWidth;page.height=innerHeight
  const ctx=page.getContext('2d'),x=innerWidth/4,y=innerHeight/3
  resize(1024,1024)
  for(let i=0;i<12;i++){
    advance(.02,false);advance(.02)
    ctx.drawImage(canvas,x*(i%4),y*Math.floor(i/4),x,y)
  }
  canvas.replaceWith(page)
}else if(capture){
  const frames=Math.round(60*Number(q.get('t')||.46))
  for(let i=0;i<frames;i++)advance(1/60,i===frames-1)
}else ui()

window.lab.muscles=motor
window.lab.benchmark=(iterations=750)=>{
  const costs=[],info={dt:1/60,alive:true,s,mouth:{shapes:{viseme_aa:.38,jawOpen:.06}}}
  for(let i=-200;i<iterations;i++){
    const t=performance.now()
    step(s,info.dt)
    for(const o of people)o.face.update(s.people[o.n],info)
    if(i>=0)costs.push(performance.now()-t)
  }
  costs.sort((a,b)=>a-b)
  return {people:people.length,mean:costs.reduce((a,b)=>a+b,0)/iterations,p95:costs[Math.floor(.95*iterations)]}
}
document.title='ready'
