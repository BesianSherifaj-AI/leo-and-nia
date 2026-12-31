import assert from 'node:assert/strict'
import {test} from 'node:test'
import {existsSync, readFileSync} from 'node:fs'
import * as T from '../web/vendor/three.module.min.js'
import * as sceneModule from '../web/scene.js'
import {createBodies} from '../web/bodies.js'
import {setLanguage} from '../web/lang.js'
import {loadStudio,original,sceneInput as pointer} from './fixtures/hud-studio.mjs'
import {labelDetail, placeLabels, projectHead} from '../web/hud/spatial.js'

const perspective=new T.PerspectiveCamera(90,2,.1,100)
perspective.updateMatrixWorld()

test('projection uses the last camera and the inset CSS picture',()=>{
  const box={left:100,top:40,width:800,height:400}
  const project=(head,camera=perspective,picture=box)=>projectHead({size:.25,...head},camera.matrixWorldInverse.elements,camera.projectionMatrix.elements,picture)
  const moved=new T.PerspectiveCamera(55,2,.1,30)
  moved.position.set(3,2,5);moved.lookAt(0,0,0);moved.updateMatrixWorld()
  const head={x:.3,y:-.1,z:.1}
  const ndc=new T.Vector3(head.x,head.y,head.z).project(moved),point=project(head,moved)
  assert.ok(Math.abs(point.x-(box.left+(ndc.x+1)*box.width/2))<1e-8)
  assert.ok(Math.abs(point.y-(box.top+(1-ndc.y)*box.height/2))<1e-8)
  const center=project({x:0,y:0,z:-4})
  assert.deepEqual([center.x,center.y,center.depth],[500,240,4])
  assert.ok(Math.abs(center.headPx-12.5)<1e-8)
  const ortho=new T.OrthographicCamera(-4,4,2,-2,.1,30)
  ortho.updateMatrixWorld()
  assert.equal(project({x:2,y:1,z:-4},ortho).headPx,25)
  assert.equal(project({x:2,y:1,z:-4},ortho).x,700)
  assert.equal(project({x:0,y:0,z:4},ortho),null)
  for(const [x,y,z] of [[0,0,1],[0,0,0],[0,0,-.02],[0,0,-150],[10,0,-2],[0,6,-2],[NaN,0,-3],[0,Infinity,-3]]) {
    assert.equal(project({x,y,z}),null)
  }
  assert.equal(project({x:0,y:0,z:-4},perspective,{...box,width:0}),null)
})

test('detail thresholds have hysteresis in both directions',()=>{
  let detail
  assert.deepEqual([19,20,26,27,24,20,19,60,61,53,52,51,24,19].map(size=>detail=labelDetail(size,detail)),
    ['tick','tick','tick','name','name','name','tick','name','state','state','state','name','name','tick'])
  assert.equal(labelDetail(NaN,'state'),'tick')
})

const on = {observer:{enabled:true}}
const tags = s => s.$('observer-labels').children.filter(n=>!n.hidden)
const press = (s,id) => s.hud().querySelector('[data-resident="'+id+'"]')
const pick = (s,id) => { assert.ok(press(s,id), 'roster button for '+id); press(s,id).click() }
const chosen = s => s.hud().querySelectorAll('[data-resident]').find(n=>n.getAttribute('aria-pressed')==='true')?.getAttribute('data-resident') ?? s.roster()?.value
const source = file => readFileSync(new URL('../web/'+file,import.meta.url),'utf8')
const leoHit={kind:'resident', name:'Leo', body:true, point:{x:1,y:1,z:1}}

test('1 Studio selection matches day0/pre2; roster stays local',async()=>{
  const results=[]
  for(const baseline of [true,false]){
    const s=await loadStudio(baseline?{}:on,baseline)
    const p=pointer(baseline?original('scene.js'):source('scene.js'),leoHit,s.picked)
    s.reset();p.fire('pointerdown');p.fire('pointerup')
    results.push([s.app.who,s.$('to').value,s.$('panel').dataset.id,s.sceneCalls,s.sent])
    if(!baseline){
      assert.equal(s.app.who,'Leo')
      assert.equal(chosen(s),'leo')
      pick(s,'nia')
      assert.equal(s.app.who,'Leo')
      assert.equal(s.$('to').value,'Leo')
      assert.deepEqual(s.sceneCalls,[['select','Leo']])
      assert.deepEqual(s.sent,[])
    }
  }
  assert.deepEqual(results[0],results[1])
})

test('2 observer storage migrates once, validates fields and leaves shared writes alone',async()=>{
  const legacy={enabled:true,labels:false,evil:'ignore'}
  const s=await loadStudio({quality:'low',observer:legacy})
  localStorage.setItem('egg',JSON.stringify({quality:'high',tags:true,observer:legacy}))
  s.master().click()
  assert.deepEqual(s.stored(),{quality:'high',tags:true,observer:legacy})
  s.app.keep()
  assert.deepEqual(s.stored().observer,legacy)
  assert.deepEqual(JSON.parse(s.observerStored()),{enabled:false,labels:false,inspector:true,dock:true,diagnostics:false})
  const t=await loadStudio(on,false,'{"enabled":"true","labels":false,"extra":2}')
  assert.ok(t.hud().hidden)
  t.master().click()
  assert.deepEqual(JSON.parse(t.observerStored()),{enabled:true,labels:false,inspector:true,dock:true,diagnostics:false})
})

test('3 slow draws place labels with current occlusion, even while paused',async()=>{
  const s=await loadStudio(on)
  s.frame();assert.equal(tags(s).length,2)
  s.walls.add('Leo');s.reset();s.frame(50)
  assert.equal(tags(s).length,1);assert.deepEqual(s.rays,['Leo','Nia'])
  s.frame();assert.equal(tags(s).length,1)
  let current=true
  const read=s.scene.observerPicture.bind(s.scene)
  s.scene.observerPicture=()=>({...read(),current:()=>current})
  s.frame();assert.equal(tags(s).length,1)
  current=false;s.scene.drew=false
  s.frame();assert.equal(tags(s).length,0)
  const p=await loadStudio(on)
  p.room.s.paused=true;p.reset();p.frame(65)
  assert.equal(tags(p).length,2)
  for(let i=0;i<10;i++)p.frame(50)
  assert.equal(tags(p).length,2)
  assert.deepEqual(p.rays,['Leo','Nia'])
  assert.equal(p.sceneCalls.filter(([name])=>name==='render').length,1)
})

test('4 frame and state failures disable once and keep Studio running; retry is manual',async()=>{
  const s=await loadStudio(on), picture=s.scene.observerPicture
  s.scene.observerPicture=()=>{throw Error('broken picture')}
  assert.doesNotThrow(()=>s.frame())
  assert.match(s.root.querySelector('.observer-error').textContent,/The observer stopped: broken picture/)
  s.reset();s.frame();assert.ok(s.sceneCalls.some(([op])=>op==='render'))
  s.scene.observerPicture=picture;s.master().click();s.frame()
  assert.equal(tags(s).length,2)
  let hostWork=0
  s.room.s.minds.Leo={get residentId(){throw Error('broken state')}}
  assert.doesNotThrow(()=>s.callbacks.change('host',{get stops(){hostWork++;return null}}))
  assert.equal(hostWork,1);assert.ok(s.hud().hidden)
})

test('5 heads and leaders are reserved even when a resident gets no label',()=>{
  const viewport={left:0,top:0,width:800,height:500}
  const tags=[{id:'leo',x:300,y:200,width:64,height:32},{id:'nia',x:300,y:180,width:64,height:32}]
  const placements=placeLabels(tags,'leo',viewport)
  assert.equal(placements[0].id,'leo')
  const contains=(box,x,y)=>x>=box.left&&x<=box.right&&y>=box.top&&y<=box.bottom
  for(const box of placements)for(const anchor of tags.filter(({id})=>id!==box.id))
    assert.equal(contains(box,anchor.x,anchor.y),false)
  // A direct leader from a higher displaced label would also hit the other box.
  for(const a of placements)for(const b of placements.filter(({id})=>id!==a.id)){
    const from=(a.left+a.right)/2
    for(let t=0;t<=1;t+=.02)assert.equal(contains(b,from+(a.x-from)*t,a.bottom+(a.y-a.bottom)*t),false)
  }
})

test('10 departure, session and connection changes clear selection behind Y and H',async()=>{
  for(const hide of ['KeyY','KeyH']){
    const s=await loadStudio(on)
    for(const change of ['away','session','connection']){
      s.clickBody('Nia')
      s.key(hide)
      if(change==='away'){
        s.room.s.people.Nia.away=true;s.callbacks.snapshot?.(s.room.s);s.callbacks.change('slow',{})
        s.room.s.people.Nia.away=false
      }else if(change==='session')s.room.s.session='replacement'
      else s.room.connection++
      s.callbacks.snapshot?.(s.room.s);s.callbacks.change('slow',{})
      s.key(hide)
      assert.equal(chosen(s) ?? s.roster()?.value,'')
    }
  }
})

test('11 Tab-focusable roster buttons, Escape returns to the world, H and Y work on controls',async()=>{
  const s=await loadStudio(on)
  const leo=press(s,'leo')
  assert.equal(leo?.tagName,'BUTTON')
  leo.focus();leo.click()
  s.key('Escape',leo,{key:'Escape'})
  assert.equal(document.activeElement,s.$('world'));assert.equal(chosen(s),'')
  leo.focus();s.key('KeyH',leo);assert.ok(s.hud().hidden)
  s.key('KeyH',s.$('world'));assert.ok(!s.hud().hidden)
  s.key('KeyY',s.$('help'));assert.ok(s.hud().hidden)
  s.key('KeyY',s.$('say'));assert.ok(s.hud().hidden)
  s.key('KeyY',s.$('private'));assert.equal(s.hud().hidden,false)
  s.key('KeyH',s.$('private'));assert.ok(s.hud().hidden)
})

test('12 pointer use across the HUD keeps desk focus and sends nothing',async()=>{
  const s=await loadStudio(on)
  const desk=document.createElement('canvas')
  const deskSource=source('deskpanel.js')
  const start=deskSource.indexOf('  const keys=new Set()')
  const inputStart=start<0?deskSource.indexOf('  const release='):start
  const functions=deskSource.slice(inputStart,deskSource.indexOf('  let moving='))
  const blur=deskSource.slice(deskSource.indexOf('  canvas.onblur='),deskSource.indexOf('  canvas.onkeydown='))
  const sendInput=Function('canvas','room',deskSource.slice(deskSource.indexOf('function deskSender'),deskSource.indexOf('export function computerPanel'))+
    '\nconst send=deskSender(room,"nia");\n'+functions+blur+'return typeof input==="function"?input:send')(desk,s.room)
  desk.focus();s.reset()
  for(const control of [press(s,'leo')??s.roster(),s.layers(),s.master()]){
    const e={target:control,defaultPrevented:false,preventDefault(){this.defaultPrevented=true}}
    for(let n=control;n;n=n.parentElement)n.onpointerdown?.(e)
    if(!e.defaultPrevented)control.focus()
    control.click()
    assert.ok(document.activeElement===desk,'HUD pointer press moved focus off the desk')
  }
  assert.deepEqual(s.sent,[])
  s.master().click()
  const leo=press(s,'leo')
  leo.focus()
  assert.deepEqual(s.sent,[])
  desk.focus()
  sendInput('program','input',{type:'key',key:'w',down:true})
  s.reset();leo.focus()
  assert.deepEqual(s.sent,[['program','input',{type:'release'},undefined,undefined,'nia']])
  desk.focus();s.reset();desk.blur()
  assert.deepEqual(s.sent,[['program','input',{type:'release'},undefined,undefined,'nia']])
})

test('13 integration projects in the picture rectangle supplied by the scene',async()=>{
  const s=await loadStudio(on), picture=s.scene.observerPicture.bind(s.scene)
  s.scene.observerPicture=()=>({...picture(),viewport:{left:820,top:70,width:720,height:730}})
  s.frame();s.frame()
  const left=parseFloat(tags(s)[0].style.transform.split('(')[1])
  assert.equal(left+32,1035)
  const raw=source('picture.js')
  const start=raw.indexOf('function displayRect()')
  assert.ok(start>=0,'scene picture adapter provides the displayed viewport')
  const rectangle=Function('T','gl','lastW','lastH',raw.slice(start,raw.indexOf('  function render(',start))+
    ';return displayRect()')(T,{domElement:{getBoundingClientRect:()=>({left:100,top:25,width:1440,height:800})},
    getViewport:v=>v.set(720,25,720,730)},1440,800)
  assert.deepEqual(rectangle,{left:820,top:70,width:720,height:730})
})

test('15 60 off frames have zero HUD reads and the original draw calls',async()=>{
  const base=await loadStudio({},true)
  const settled=s=>s.root.querySelectorAll('button').filter(n=>!n.classList.contains('observer-master')).map(n=>[n.id,n.textContent])
  const originals=settled(base)
  base.reset()
  for(let i=0;i<60;i++)base.frame()
  const s=await loadStudio()
  assert.deepEqual(settled(s),originals)
  s.reset();s.hud().hiddenReads=0
  for(let i=0;i<60;i++)s.frame()
  assert.deepEqual(s.sceneCalls,base.sceneCalls)
  assert.deepEqual(s.reads,[])
  assert.equal(s.hud().hiddenReads,0)
})

test('16 final disposal and page-cache suspension make retained handlers inert',async()=>{
  for(const persisted of [false,true]){
    const s=await loadStudio(on)
    const master=s.master(), layers=s.layers(), roster=press(s,'leo')??s.roster()
    const old=()=>[s.stored(),s.observerStored()]
    const before=old()
    for(const fn of [...s.listeners.pagehide])fn({persisted})
    master.click();layers.click();roster.click();s.key('KeyY')
    assert.deepEqual(old(),before)
    assert.equal(s.master(),undefined)
    if(persisted){
      for(const fn of [...s.listeners.pageshow])fn({persisted:true})
      assert.ok(s.master())
      assert.notEqual(s.master(),master)
      master.click();assert.deepEqual(old(),before)
      s.master().click();assert.notDeepEqual(old(),before)
    }
  }
})

const point={nx:0,ny:0,depth:4}
const viewport={left:720,top:15,width:720,height:420}
const sceneCamera=()=>{const cam=new T.PerspectiveCamera(52,2,.1,100);cam.updateMatrixWorld();return cam}
const item=object=>({object,material:object.material})
const mesh=(material=new T.MeshBasicMaterial())=>new T.Mesh(new T.PlaneGeometry(2,2),material)
function adapter({cam=sceneCamera(),scene=new T.Scene(),items=[],people={},bodies,eye}={},transform=source('scene.js')){
  if(sceneModule.renderedObserverPicture)
    return sceneModule.renderedObserverPicture({items,cam,scene,people,bodies,eye,viewport})
  const code=transform.slice(transform.indexOf('function observerPicture()'),transform.indexOf('  // The block cell'))
  return Function('scene','lastCam','people','bodies','sceneOcclusion','T',
    "const displayed=true,mode='Orbit',latest={people:{}},ray=new T.Raycaster(),aimNdc=(x,y)=>ray.setFromCamera(new T.Vector2(x,y),lastCam);"+
    code+';return observerPicture()')(scene,cam,people,bodies,sceneModule.sceneOcclusion,T)
}

test('6 actual scene adapter rejects an approved hidden fallback and accepts the rendered body',()=>{
  const scene=new T.Scene(),cam=sceneCamera(),bodies=createBodies(scene)
  const avatar={root:new T.Group(),head:mesh(),size:1}
  avatar.root.add(avatar.head);scene.add(avatar.root);avatar.head.position.z=-4
  scene.updateMatrixWorld(true)
  const people={Leo:avatar}
  assert.ok(adapter({scene,cam,people,items:[item(avatar.head)]}).head('Leo'))
  bodies.update('Leo',{},avatar,{on:true,waiting:true})
  assert.equal(adapter({scene,cam,people,bodies,items:[item(avatar.head)]}).head('Leo'),null)
  assert.equal(adapter({scene,cam,people,items:[]}).head('Leo'),null)
  cam.layers.enable(1)
  assert.equal(adapter({scene,cam,people,bodies,items:[item(avatar.head)]}).head('Leo'),null)
  const real=mesh()
  const realPose={x:3,y:2,z:-5,size:.24}
  const dressed={drawnRoot:()=>real,headPose:()=>realPose}
  assert.equal(adapter({scene,cam,people,bodies:dressed,items:[item(real)]}).head('Leo'),realPose)
  assert.equal(adapter({scene,cam,people,bodies:dressed,items:[item(avatar.head)]}).head('Leo'),null)
})

test('7 actual displayed list, owner inheritance, texture cutouts and see-through materials',()=>{
  const scene=new T.Scene(),body=new T.Group(),wall=mesh()
  body.userData.name='Leo';body.add(wall);scene.add(body);wall.position.z=-2
  scene.updateMatrixWorld(true)
  const query=items=>adapter({scene,items}).blocked
  assert.equal(query([item(wall)])('Leo',point),false)
  assert.equal(query([item(wall)])('Nia',point),true)
  assert.equal(query([])('Nia',point),false)
  wall.material.transparent=true;wall.material.opacity=.7
  assert.equal(query([item(wall)])('Nia',point),false)
  wall.material.transparent=false;wall.material.opacity=1
  const texture=new T.DataTexture(new Uint8Array([
    255,255,255,0, 255,255,255,255
  ]),2,1)
  wall.material.map=texture
  wall.material.alphaTest=.5
  assert.equal(query([item(wall)])('Nia',{...point,nx:-.2}),false)
  assert.equal(query([item(wall)])('Nia',{...point,nx:.2}),true)
  wall.material.alphaTest=0;wall.material.alphaHash=true
  assert.equal(query([item(wall)])('Nia',{...point,nx:-.2}),false)
  assert.equal(query([item(wall)])('Nia',{...point,nx:.2}),true)
  wall.material.alphaHash=false;wall.material.alphaTest=.5
  wall.material.map=null
  wall.material.alphaMap=new T.DataTexture(new Uint8Array([255,0,255,255]),1,1)
  assert.equal(query([item(wall)])('Nia',point),false)
  wall.material.alphaMap=null
  wall.layers.set(1)
  assert.equal(query([item(wall)])('Nia',point),false)
  wall.layers.set(0)
  // Run the real survey cull and capture the same draw-time view of the room.
  const cam=sceneCamera()
  const originalPosition=cam.position
  originalPosition.y=100;cam.fov=90;cam.updateProjectionMatrix();cam.updateMatrixWorld()
  const top=mesh()
  top.geometry=new T.PlaneGeometry(.2,.2)
  top.position.set(0,100,-2);scene.add(top);scene.updateMatrixWorld(true)
  const raw=source('scene.js')
  const reduce=Function('decor','canvas',raw.slice(raw.indexOf('const distant=[]'),raw.indexOf('const screen=viewport'))+
    'return reduceInterior')({room:scene},{height:900})
  let displayed
  reduce(cam,()=>{
    assert.equal(top.visible,false)
    displayed=adapter({scene,cam,items:top.visible?[item(top)]:[]})
  })
  assert.equal(top.visible,true)
  assert.equal(displayed.blocked('Nia',point),false)
  assert.equal(adapter({scene,cam,items:[item(top)]}).blocked('Nia',point),true)
})

test('8 a moving ordinary instance uses current bounds even when cached render bounds are stale',()=>{
  const scene=new T.Scene()
  const moving=new T.InstancedMesh(new T.BoxGeometry(1,1,1),new T.MeshBasicMaterial(),1)
  moving.frustumCulled=false
  scene.add(moving)
  scene.updateMatrixWorld(true)
  moving.setMatrixAt(0,new T.Matrix4().makeTranslation(10,0,-2));moving.computeBoundingSphere()
  const old=moving.boundingSphere
  const query=()=>adapter({scene,items:[item(moving)]}).blocked('Leo',point)
  assert.equal(query(),false)
  moving.setMatrixAt(0,new T.Matrix4().makeTranslation(0,0,-2));moving.instanceMatrix.needsUpdate=true
  assert.equal(query(),true)
  assert.equal(moving.boundingSphere,old)
})

const rect = node => {
  const {left,top,width,height}=node.style
  return {left:parseFloat(left),top:parseFloat(top),width:parseFloat(width),height:parseFloat(height)}
}
const overlap = (a,b) => a.left < b.left+b.width && b.left < a.left+a.width &&
  a.top < b.top+b.height && b.top < a.top+a.height

test('9 Studio camera, eye, toolbar and tour rectangles are reserved at all required sizes and directions',async()=>{
  for(const [w,h,cw,ch] of [[1440,900,560,42],[820,650,560,42],[360,320,336,84]]){
    const s=await loadStudio({observer:{enabled:true,diagnostics:true}})
    const size=(node,left,top,width,height)=>{node.hidden=false;node.box={left,top,width,height};return node}
    size(s.$('top'),0,-48,w,48);size(s.$('world'),0,0,w,h);size(s.hud(),0,0,w,h)
    const cams=size(s.$('cams'),(w-cw)/2,12,cw,ch)
    const tools=size(s.$('tools'),w*.22,h-45,w*.56,45)
    const tour=size(s.$('guide'),w-83,h-117,81,72)
    s.room.h.hud={n:'Leo',clock:'12:00',date:'Day 1',air:21,energy:50,food:50,warm:21,wet:0,held:[],near:[]}
    s.$('cams').children.find(button=>button.value==='eyes').click()
    size(s.$('hud'),0,0,0,0)
    const eye=size(s.$('hud').querySelector('.eye-toggle'),8,62,250,36)
    for(const direction of ['ltr','rtl']){
      document.documentElement.dir=direction
      s.frame();s.frame()
      const identity=s.hud().querySelector('.observer-identity')
      const edge=s.hud().querySelector('.observer-edge')
      assert.ok(!identity.hidden||edge&&!edge.hidden)
      if(w===360){assert.ok(edge&&!edge.hidden);assert.ok(identity.hidden);edge.click();s.frame();assert.ok(!identity.hidden)}
      const middle={left:w*.175,top:h*.175,width:w*.65,height:h*.65}
      for(const id of ['observer-identity','observer-inspector','observer-diagnostics','observer-options','observer-dock']){
        const node=s.$(id)
        if(!node||node.hidden)continue
        const r=rect(node)
        assert.ok(r.width>0&&r.height>0,id)
        assert.equal(overlap(r,middle),false,`${w}x${h} ${direction}: ${id} covers the middle`)
        for(const obstacle of [cams,tools,tour,eye])
          assert.equal(overlap(r,obstacle.box),false,`${w}x${h} ${direction}: ${id} covers a Studio control`)
      }
      if(w===360){edge.click();s.frame()}
    }
  }
})

test('14 actual pointer cancel, lost capture and drag never reach Studio selection',async()=>{
  const s=await loadStudio(on)
  const p=pointer(source('scene.js'),leoHit,s.picked,s.sceneOptions)
  s.reset()
  for(const event of ['pointercancel','lostpointercapture']){
    p.fire('pointerdown');p.fire(event);p.fire('pointerup')
  }
  p.fire('pointerdown');p.fire('pointermove',65);p.fire('pointerup',65)
  assert.equal(p.camera.length,1)
  assert.equal(s.app.who,null)
  assert.deepEqual(s.sceneCalls,[])
  assert.deepEqual(s.sent,[])
})

test('14 real scene adapter gives the camera projection and never attaches scene objects',()=>{
  const scene=new T.Scene(),cam=sceneCamera()
  cam.position.set(2,1,3);cam.lookAt(0,0,-4);cam.updateMatrixWorld()
  const originalAdd=T.Object3D.prototype.add
  let additions=0
  T.Object3D.prototype.add=function(...objects){additions+=objects.length;return originalAdd.apply(this,objects)}
  try{
    const real=adapter({cam,scene})
    assert.deepEqual(real.view,cam.matrixWorldInverse.elements)
    assert.deepEqual(real.projection,cam.projectionMatrix.elements)
    assert.equal(additions,0)
  }finally{T.Object3D.prototype.add=originalAdd}
  // Call the real last-picture endpoint as well as building a snapshot above.
  const raw=source('scene.js')
  const get=Function('observed','scene','T','lastCam','sceneOcclusion',
    "const displayed=true,mode='Orbit',latest={people:{}},ray=new T.Raycaster(),aimNdc=()=>{};"+
    raw.slice(raw.indexOf('function observerPicture()'),raw.indexOf('  // The block cell'))+';return observerPicture()')
  assert.equal(get({current:()=>false},scene,T,cam,sceneModule.sceneOcclusion),null)
  const fixture={current:()=>true}
  assert.equal(get(fixture,scene,T,cam,sceneModule.sceneOcclusion),fixture)
  assert.equal(scene.children.length,0)
})

const web=new URL('../web/',import.meta.url)
function graph(entry,replace=(file,raw)=>raw) {
  const seen=new Set(), stack=[new URL(entry,web)]
  while(stack.length){
    const url=stack.pop(),file=url.href.slice(web.href.length)
    if(seen.has(file))continue
    assert.ok(url.href.startsWith(web.href)&&existsSync(url),file)
    seen.add(file)
    const raw=replace(file,readFileSync(url,'utf8'))
    const refs=/(?:\b(?:from|import|importScripts|new\s+(?:Shared)?Worker|new\s+URL|addModule)\s*\(?\s*|@import\s*(?:url\(\s*)?|\b(?:src|href)\s*=\s*)["'`]([^"'`]+)["'`]/g
    for(const [,path] of raw.matchAll(refs)){
      if(!/\.(?:m?js|css|html)(?:\?|#|$)/.test(path)||path.includes('$')||/^(?:[\w+.-]+:|\/\/)/.test(path))continue
      if(!file.endsWith('.html')&&!/^[./]/.test(path))continue
      const target=path.startsWith('/')?new URL(path.slice(1),web):new URL(path,url)
      target.search=target.hash='';stack.push(target)
    }
  }
  return seen
}

test('14 complete web-root graph isolates screen, control, live and worker and detects a root-relative import',()=>{
  const assertPublic=(entry,read)=>{
    const deps=graph(entry,read)
    assert.ok(deps.size>1)
    if(entry==='screen.html'||entry==='control.html')assert.ok(deps.has(entry.replace('.html','-app.js')))
    assert.deepEqual([...deps].filter(f=>f.startsWith('hud/')),[])
  }
  for(const entry of ['screen.html','control.html','live.js','worker.js'])assertPublic(entry)
  const studio=graph('index.html')
  for(const name of ['index.js','spatial.js','inspector.js','diagnostics.js','signals.js','style.css'])
    assert.ok(studio.has('hud/'+name))
  assert.throws(()=>assertPublic('screen.html',(file,raw)=>file==='screen.html'?
    raw.replace('</head>','<script type="module" src="/hud/index.js"></script></head>'):raw),/hud\/index\.js/)
  assert.throws(()=>assertPublic('worker.js',(file,raw)=>file==='scene.js'?
    raw+'\nimport("/hud/index.js")':raw),/hud\/index\.js/)
})

test('14 the lower detail threshold remains exactly 20 pixels',()=>{
  assert.equal(labelDetail(19.9,'state'),'tick')
  assert.equal(labelDetail(20,'state'),'name')
})

test('17 HUD phrases use msg and twice-length strings fit in the RTL layout fixture',async()=>{
  const phrases=['HUD','Toggle observer HUD (Y)','Observer controls','Layers','HUD layers','Select resident',
    'Nobody','Labels','Inspector','Operator dock','Diagnostics','Speaking','Freeze display','Resume display']
  const translations=Object.fromEntries(phrases.map(key=>[key,key+' '+key]))
  let s
  try{
    s=await loadStudio()
    globalThis.fetch=async url=>{
      assert.match(String(url),/\/lang\/ar\.json$/)
      return {ok:true,json:async()=>translations}
    }
    assert.ok(await setLanguage('ar',{save:false}))
    // Boot in Arabic after loading a local in-memory catalog.
    s=await loadStudio(on)
    assert.ok(await setLanguage('ar',{save:false}))
    s.room.s.people.Leo.speaking=true
    s.callbacks.snapshot?.(s.room.s)
    const box={left:0,top:0,width:360,height:320}
    s.$('world').box=s.hud().box=box
    s.$('cams').box={left:12,top:5,width:336,height:90}
    s.$('tools').box={left:75,top:275,width:210,height:45}
    s.frame()
    assert.equal(s.master().textContent,'HUD HUD')
    const edge=s.hud().querySelector('.observer-edge')
    assert.ok(edge&&!edge.hidden,'the translated compact layout has an edge control')
    assert.equal(edge.getAttribute('aria-label'),'Observer controls Observer controls')
    edge.click();s.frame()
    assert.match(s.$('observer-identity').textContent,/Nobody Nobody.*Layers Layers/)
    assert.equal(document.documentElement.dir,'rtl')
    assert.equal(overlap(rect(s.$('observer-identity')),{left:63,top:56,width:234,height:208}),false)
    assert.match(source('hud/style.css'),/overflow-wrap:anywhere/)
  }finally{await setLanguage('en',{save:false})}
})

test('R5-21 ? beauty adapter counts real candidates, raycasts and alpha cache misses',async()=>{
  await loadStudio()
  const cam=sceneCamera(), scene=new T.Scene(), map=new T.Texture({width:1,height:1})
  const wall=mesh(new T.MeshBasicMaterial({map,alphaTest:.5})), head=mesh()
  head.position.z=-4;wall.position.z=-2
  scene.add(head,wall);scene.updateMatrixWorld(true)
  const cost={pictures:0,headItemVisits:0,candidateMaps:0,candidateVisits:0,meshCandidates:0,raycasts:0,alphaMisses:0,alphaCanvases:0}
  const original=document.createElement
  document.createElement=tag=>tag==='canvas' ? {getContext:()=>({drawImage(){},getImageData:()=>({data:new Uint8Array([0,0,0,255])})})} : original(tag)
  try {
    const view=sceneModule.renderedObserverPicture({items:[item(wall),item(head)],cam,people:{Leo:{root:head,head,size:1}},viewport,cost})
    assert.ok(view.head('Leo'))
    assert.ok(view.blocked('Leo',point))
    assert.ok(view.blocked('Leo',point))
    assert.deepEqual(cost,{pictures:1,headItemVisits:2,candidateMaps:1,candidateVisits:2,meshCandidates:2,raycasts:2,alphaMisses:1,alphaCanvases:1})
  } finally { document.createElement=original }
})
