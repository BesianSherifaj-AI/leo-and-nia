// py -3.11 ../tools/shot.py . work/check.jpg "case=performance" --page tests/workshop.html --size 768 --js window.metrics
import * as T from '../web/vendor/three.module.min.js'
import * as blocks from '../web/blocks.js'
import {plot} from '../web/places.js'

const canvas=document.querySelector('canvas')
const which=new URLSearchParams(location.search).get('case')||'inspect'
const metrics=window.metrics={which}
const keep=x=>x
function texture(w,h,draw){
  const c=document.createElement('canvas')
  c.width=w;c.height=h;draw(c.getContext('2d'),w,h)
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace
  return map
}
function studio(){
  const gl=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true})
  gl.setSize(innerWidth,innerHeight,false)
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(40,innerWidth/innerHeight,.01,100)
  const sky=new T.HemisphereLight(0xfafaff,0xfbd9c4,1.7),key=new T.DirectionalLight(0xfff8ea,2.3)
  key.position.set(5,7,2)
  scene.background=new T.Color(0xd6e2e6);scene.add(sky,key)
  return {gl,scene,camera}
}
async function blocksCase(){
  const {gl,scene,camera}=studio()
  const stage=blocks.createBlocks(scene,{texture,keep}),s={blocks:{},news:{n:1,all:true}}
  for(let i=0;i<2000;i++){
    const x=i%40-20,z=Math.floor(i/40)-50
    s.blocks[[x,0,z]]=[['wood','plank','brick','cream','teal'][Math.floor((x+20)/2)%5]]
  }
  // Match decor.js's live rug, including its gap, material, transform and per-instance tint.
  const geo=new T.BoxGeometry()
  const rug=new T.InstancedMesh(geo,new T.MeshStandardMaterial({roughness:.66}),430)
  const dummy=new T.Object3D(),u=plot.size
  for(let i=0;i<430;i++){
    const x=i%10,z=Math.floor(i/10)%10,y=Math.floor(i/100)
    dummy.position.set((x-4.5)*u,(y+.5)*u,(z+.5)*u+.1)
    dummy.scale.setScalar(.985*u);dummy.updateMatrix()
    rug.setMatrixAt(i,dummy.matrix)
    rug.setColorAt(i,new T.Color(['#c87749','#ecb34c','#428888','#edd8ae'][(x+y+z)%4]))
  }
  rug.frustumCulled=false;scene.add(rug)
  const detail=blocks.detailPieces?.(rug,blocks.blockGeometry('rug'))
  camera.position.set(3.8,3.85,5.3);camera.lookAt(0,.3,-1.5)
  if(which==='near'){camera.position.set(1.4,1.48,-1.7);camera.lookAt(.35,.28,.17)}
  if(which==='far'){camera.position.set(15,13,27);camera.lookAt(0,0,-9)}
  const frame=()=>{
    stage.animate(s,1/60,0,camera)
    detail?.(camera)
    gl.render(scene,camera)
  }
  frame()
  Object.assign(metrics,{grid:stage.size,rug:rug.count,rugTris:rug.geometry.index.count/3,
    calls:gl.info.render.calls,triangles:gl.info.render.triangles})
  if(which==='performance'){
    const next=()=>new Promise(done=>requestAnimationFrame(done))
    metrics.runs=[]
    for(let run=0;run<3;run++){
      const times=[]
      let last=performance.now()
      for(let i=-60;i<300;i++){
        await next()
        frame()
        const now=performance.now()
        if(i>=0)times.push(now-last)
        last=now
      }
      times.sort((a,b)=>a-b)
      metrics.runs.push([times[149],times[284]].map(t=>+t.toFixed(2)))
    }
    metrics.medianP95=[0,1].map(i=>metrics.runs.map(r=>r[i]).sort((a,b)=>a-b)[1])
  }
}
async function inspection(){
  const {drawWork,machineView}=await import('../web/workview.js')
  const {workImage}=await import('../web/own.js')
  const {makeRig}=await import('./rig.js')
  const {runDevices}=await import('../web/circuits.js')
  const s=makeRig(),t=s.things[which==='remote'?1:0],d=s.work.devices[t.id]
  const initial=t.links
  if(which==='fault'||which==='repaired'){
    t.links=t.links.filter(q=>q.b!=='u.minus');runDevices(s,.1,{})
    metrics.open=d.faults.some(f=>f.part==='u'&&f.port==='minus'&&f.code==='open')
    if(which==='repaired'){
      t.links=initial
      for(let i=0;i<5;i++)runDevices(s,.1,{})
    }
  }
  const view={kind:'assembly',name:'Bench cart',thing:t.id,parts:t.parts,links:t.links,
    signals:d.signals,faults:d.faults,controls:d.controls,damage:d.damage,mode:'orbit'}
  if(which==='inspect'||which==='solid'){
    view.kind='solid';view.name='Offset bracket';view.by='Nia';view.mode=which==='inspect'?'four':'orbit'
    view.ref='draft';view.parts=[];view.links=[];delete view.thing
    view.solids={draft:{nodes:[
      {id:'foot',op:'box',size:[.27,.045,.16]},
      {id:'ear',op:'box',size:[.126,.147,.06],at:[-.044,.082,-.034]},
      {id:'blank',op:'join',a:'foot',b:'ear'},
      {id:'body',op:'round',a:'blank',r:.009},
      {id:'hole',op:'turn',profile:[[0,-.14],[.033,-.14],[.033,.14],[0,.14]],at:[-.044,.094,0],rot:[90,0,0]},
      {id:'final',op:'cut',a:'body',b:'hole'}
    ],root:'final'}}
  }else if(which==='fault'||which==='repaired'){
    view.mode='pins';view.focus='u.minus'
    metrics.volts=d.signals.u.plus;metrics.out=d.signals.u.out
    metrics.faults=d.faults.map(f=>f.part+'.'+f.port)
  }else if(which==='profile'){
    view.mode='profile';view.name='Spindle section';delete view.thing
    view.profile=[[.013,0],[.03,0],[.03,.008],[.021,.013],[.021,.045],[.013,.045]]
  }else if(which==='list'){
    view.mode='list';view.name='Guide';delete view.thing
    view.text=t.parts.slice(0,10).map(p=>p.id+' '+p.kind+' at '+p.at.join(', ')).join(' · ')
  }else if(which==='exploded')view.mode='exploded'
  else if(which==='remote'){view.name='Hand control';view.mode='pins';view.focus='joy.y'}
  if(which==='machine'){
    const {gl,scene,camera}=studio()
    const m=machineView(scene,t)
    camera.position.set(.68,.48,-.79);camera.lookAt(0,.049,0)
    m.update({x:0,y:0,z:0,signals:d.signals,controls:d.controls})
    gl.render(scene,camera)
    metrics.parts=m.records.size;metrics.calls=gl.info.render.calls;metrics.errors=m.errors
    m.update({pose:{fl:{x:1,y:2,z:3,qx:.2,qy:0,qz:0,qw:.9}},done:t.parts.length})
    const wheel=m.records.get('fl').node
    metrics.pose=wheel.position.toArray();metrics.quaternion=wheel.quaternion.length()
    m.dispose();metrics.disposed=!scene.children.includes(m.root)
  }else{
    const ctx=canvas.getContext('2d',{willReadFrequently:which==='inspect'})
    metrics.rendered=drawWork(ctx,view)
    metrics.blind=workImage({...view,vision:false})===''
    metrics.crop=workImage(view).startsWith('data:image/jpeg;base64,')
    if(which==='inspect'){
      const pixels=()=>ctx.getImageData(38,113,398,176).data
      const before=pixels()
      view.solids.draft.nodes[0].size[0]=.33
      const revised=drawWork(ctx,view),after=pixels()
      metrics.changedPixels=after.reduce((n,c,i)=>n+Number(i%4===0&&Math.abs(c-before[i])>15),0)
      if(!revised.ok||metrics.changedPixels<100)throw Error('The same draft ID kept its old geometry.')
      view.solids.draft.nodes[0].size[0]=.27
      drawWork(ctx,view)
      metrics.restored=pixels().every((c,i)=>c===before[i])
    }
  }
}
try{
  if(['near','far','performance'].includes(which))await blocksCase()
  else await inspection()
}catch(e){metrics.error=e.stack;console.error(e)}
document.title='ready'
