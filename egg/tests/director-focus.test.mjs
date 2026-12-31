import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {PerspectiveCamera,Vector3} from '../web/vendor/three.module.min.js'
import {createDirector} from '../web/director.js'
import {createManualDirector} from '../web/director-manual.js'
import {cameraReference,directorSettings,usesHostCamera} from '../web/director-settings.js'
import {createDirectorFacts,publicRequests} from '../web/director-facts.js'
import {createStageCast,stageShot} from '../web/stagecast.js'
import {publicView} from '../web/public-view.js'
import {copyShot} from '../web/camera.js'
import {body} from '../web/framing.js'
import {directorPanel} from '../web/director-panel.js'
import {controls} from '../web/ui.js'
import {production,savedProduction} from '../web/studiowire.js'
import {makeDocument} from './screen-dom.mjs'
import {realWorker} from './screen-rig.mjs'

const person=(x,z,yaw=0)=>({x,y:0,z,yaw})
const fixture=()=>({time:20,people:{Leo:person(-1.1,1.25),Nia:person(1.1,.65)},minds:{Leo:{},Nia:{}},
  items:{ball:{x:-1.4,y:.25,z:.1}},things:[{id:'clock',big:true}],gear:{clock:{x:1.6,y:.6,z:1.6}}})
const leo='person:Leo',nia='person:Nia'
function camera(s,{aspect=16/9,blur=()=>true}={}){
  const d=createManualDirector({aspect:()=>aspect,canBlur:blur})
  return (mode,patch={},dt=.05)=>{
    let shot
    const ok=d.update(s,dt,v=>shot=v,Vector3,directorSettings(undefined,{mode,primary:leo,secondary:nia,...patch}))
    assert.equal(ok,!!shot)
    return shot
  }
}

test('follow, close and two-shot frame the chosen resident or pair on wide and tall streams',()=>{
  for(const aspect of [16/9,9/16]){
    const s=fixture(),shot=camera(s,{aspect}),before=structuredClone(s)
    const follow=shot('follow'),close=shot('close'),two=shot('two')
    assert.equal(follow.subject,'Leo')
    assert.ok(close.pos.distanceTo(close.target)<follow.pos.distanceTo(follow.target))
    assert.deepEqual(two.cast,['Leo','Nia'])
    assert.equal(shot('follow',{primary:nia}).subject,'Nia')
    assert.deepEqual(s,before)
    assert.equal(shot('two',{secondary:leo}),undefined)
  }
})

test('a small object and a fixed object can both be framed and selected for focus',()=>{
  const s=fixture(),shot=camera(s)
  for(const [ref,x] of [['item:ball',-1.4],['thing:clock',1.6]]){
    const v=shot('close',{primary:ref})
    assert.equal(v.target.x,x)
    assert.ok(v.focus>.25)
  }
  s.items.ball.hidden=true
  assert.equal(shot('close',{primary:'item:ball'}),undefined)
})

test('over-the-shoulder places the secondary resident in the foreground',()=>{
  for(const aspect of [16/9,9/16]){
    const s=fixture(),shot=camera(s,{aspect})
    let v
    for(let i=0;i<8&&!v;i++)v=shot('shoulder')
    assert.equal(v.type,'shoulder')
    assert.equal(v.subject,'Leo')
    const lens=new PerspectiveCamera(v.fov,aspect,.04,100)
    lens.position.copy(v.pos);lens.lookAt(v.target);lens.updateMatrixWorld()
    const visible=p=>new Vector3(...p).project(lens).toArray().every(v=>Math.abs(v)<1)
    assert.ok(visible(body(s,'Leo').eye))
    assert.ok(body(s,'Nia').points.some(visible))
    assert.equal(shot('shoulder',{secondary:'item:ball'}),undefined)
  }
})

test('hold keeps a valid composition and releases if its target leaves',()=>{
  const s=fixture(),shot=camera(s)
  const a=shot('follow',{hold:true})
  s.people.Leo.x+=.12
  assert.deepEqual(shot('follow',{hold:true}).pos,a.pos)
  assert.notDeepEqual(shot('follow').pos,a.pos)
  s.people.Leo.away=true
  assert.equal(shot('follow',{hold:true}),undefined)
})

test('rack focus traverses two real depths in both directions and blur obeys quality and strength',()=>{
  const s=fixture();let capable=false
  const shot=camera(s,{blur:()=>capable}),a=shot('follow')
  assert.equal(a.blur,0)
  capable=true
  assert.equal(shot('follow',{rack:true,strength:.4}).blur,.4)
  const mid=shot('follow',{rack:true},.45).focus,end=shot('follow',{rack:true},.5).focus
  assert.ok(mid>Math.min(a.focus,end)&&mid<Math.max(a.focus,end))
  shot('follow',{rack:false})
  assert.equal(shot('follow',{rack:false,strength:0},1).focus,a.focus)
  assert.equal(shot('follow',{strength:0}).blur,0)
  const both=shot('two').focus
  shot('two',{rack:true})
  assert.ok(Math.abs(shot('two',{rack:true},1).focus-both)>.1)
})

test('gaze follows the measured eyes without changing expression and stops at a wall',()=>{
  const s=fixture();s.people.Leo=person(0,1.25)
  const shot=camera(s),before=structuredClone(s),a=shot('gaze')
  assert.ok(a.target.z<a.pos.z)
  assert.deepEqual(s,before)
  s.people.Leo.yaw=Math.PI/2
  assert.ok(shot('gaze').target.x>a.target.x+1)
  s.people.Leo.yaw=0
  s.blocks={'0,3,-2':['wood']}
  const clipped=shot('gaze')
  assert.ok(clipped.target.z>=-.5)
  s.people.Leo.face={lids:1}
  assert.equal(shot('gaze'),undefined)
})

test('manual coverage declines an inaccessible subject and automatic coverage does not use their eyes',()=>{
  const s=fixture()
  delete s.minds.Nia;delete s.people.Nia
  s.people.Leo=person(0,0)
  s.blocks={'0,3,-1':['wood'],'0,3,0':['wood'],'-1,3,-1':['wood'],'-1,3,0':['wood']}
  assert.equal(camera(s)('close'),undefined)
  const view=createDirector()
  const result=view.update(s,.05,()=>{},Vector3)
  assert.notEqual(result,'Leo')
})

test('automatic coverage honors unavailable depth of field',()=>{
  const s=fixture()
  const d=createDirector({canBlur:()=>false})
  let shot
  d.update(s,.05,v=>shot=v,Vector3)
  assert.ok(shot)
  assert.ok(!shot.blur)
})

test('a stage with no visible cast leaves the stream and future captions cannot choose a close-up',t=>{
  const saved=Object.getOwnPropertyDescriptors(globalThis)
  Object.assign(globalThis,{innerWidth:1920,innerHeight:1080,document:{body:{classList:{toggle(){}}}}})
  t.after(()=>{for(const key of ['document','innerWidth','innerHeight'])if(saved[key])Object.defineProperty(globalThis,key,saved[key]);else delete globalThis[key]})
  const s=fixture();s.people.Leo=person(-.5,9.18);s.people.Nia=person(.5,9.18)
  s.stage={active:true,camera:'close',people:{Leo:{on:true},Nia:{on:true}}}
  s.caption={at:21,until:24,who:'Nia'}
  const d=createStageCast('none')
  assert.equal(stageShot(s,16/9).target.x,-.5)
  s.time=21
  assert.equal(d.update(s,.05,v=>assert.equal(v.target.x,.5),'auto'),'Live')
  assert.equal(d.update(s,.05,assert.fail,'follow'),null)
  assert.equal(d.active,false)
  s.people.Leo.away=true;s.people.Nia.hidden=true
  assert.equal(d.update(s,.05,assert.fail,'stage-close'),null)
})

test('saved camera settings round-trip and only public existing target IDs are accepted',()=>{
  const s=fixture(),known=ref=>cameraReference(s,ref)
  const cfg=directorSettings(undefined,{mode:'two',primary:leo,secondary:'item:ball',hold:true,rack:true,strength:2,privateNote:'secret'},known)
  assert.deepEqual(cfg,{mode:'two',primary:leo,secondary:'item:ball',hold:true,rack:true,strength:1})
  assert.deepEqual(directorSettings(JSON.parse(JSON.stringify(cfg)),{mode:'secret',primary:'person:Missing',rack:'yes'},known),cfg)
  const publicConfig=publicView('A',{snap:{show:{streamCamera:{...cfg,privateNote:'secret'}}}}).snap.show.streamCamera
  assert.deepEqual(publicConfig,cfg)
  assert.equal(usesHostCamera('auto',null,false),true)
  assert.equal(usesHostCamera('auto','Leo',false),false)
  assert.equal(usesHostCamera('auto',null,true),false)
  assert.equal(usesHostCamera('stage',null,false),false)
  const onAir=production({}, {screen:'break',theme:'amber',replay:true})
  assert.deepEqual(production({},JSON.parse(JSON.stringify(savedProduction(onAir)))),{screen:'break',theme:'amber',replay:0})
})

test('host facts use shared body readers and last observed evidence without leaking to public surfaces',()=>{
  const s=fixture(),d=createDirectorFacts((s,n)=>s.people[n].motion,(_s,id)=>'name '+id)
  s.people.Leo.held='ball';s.people.Leo.motion='walking'
  d.hear(s.minds.Leo,'private words')
  d.question(s,'hear',{name:'Leo',clock:'12:30',image:'jpeg',attention:{detail:['Gaze at ball','In sight now — ball','private thought'],fringe:['Also in view — dome','Other sounds']}})
  const facts=d.read(s,'Leo')
  assert.deepEqual(facts,{sight:{lines:['Gaze at ball','In sight now — ball','Also in view — dome'],clock:'12:30',image:true},held:['name ball'],doing:'walking',told:'private words'})
  d.question(s,'quick',{name:'Leo'})
  assert.deepEqual(d.read(s,'Leo'),facts)
  d.question(s,'line',{name:'Leo',attention:{detail:['Gaze straight ahead'],fringe:['Also in view — dome']}})
  assert.deepEqual(d.read(s,'Leo').sight.lines,['Gaze straight ahead'])
  d.question(s,'hear',{name:'Leo',clock:'12:31',image:'jpeg'})
  assert.deepEqual(d.read(s,'Leo').sight,{lines:[],clock:'12:31',image:true})
  for(const kind of ['A','S','P'])assert.ok(!JSON.stringify(publicView(kind,{snap:{directorFacts:facts},host:{directorFacts:facts}})).includes('private words'))
  assert.deepEqual(publicRequests([{status:'waiting',id:1},{status:'waiting',secret:true},{status:'waiting',private:true},{status:'waiting',own:true},{status:'done'}]).map(r=>r.id),[1])
  s.minds.Leo={}
  assert.equal(d.read(s,'Leo').told,'')
  assert.equal(d.read(s,'Leo').sight,null)
})

test('authored focus reaches the camera copy and changing shots clears manual depth settings',()=>{
  const dest={pos:new Vector3(),target:new Vector3()},shot=camera(fixture())('close',{strength:.35})
  copyShot(dest,shot)
  assert.equal(dest.focus,shot.focus)
  assert.equal(dest.blur,.35)
  assert.equal(dest.manual,true)
  copyShot(dest,{pos:new Vector3(),target:new Vector3(),kind:'Stage'})
  assert.equal(dest.manual,false)
  assert.equal(dest.blur,undefined)
})

test('Director controls send only camera patches and read the Director facts',t=>{
  const before=globalThis.document,doc=globalThis.document=makeDocument('<body></body>')
  t.after(()=>{if(before===undefined)delete globalThis.document;else globalThis.document=before})
  const sent=[],refresh=[],links=[],s=fixture(),h={directorFacts:{Leo:{held:['ball'],doing:'waiting',told:'private words',sight:null}}}
  s.show={streamCamera:directorSettings(undefined,{mode:'two',primary:leo,secondary:nia,hold:true,strength:.7})}
  t.mock.timers.enable({apis:['setTimeout']})
  doc.body.append(...directorPanel(controls(refresh),{room:{s,h,send:(...args)=>sent.push(args)},copyStream:args=>links.push(args)}))
  refresh.forEach(fn=>fn())
  const by=id=>doc.body.querySelector('[data-director-'+id+']')
  assert.equal(by('shot="two"').getAttribute('aria-pressed'),'true')
  assert.equal(by('target="primary"').value,leo)
  assert.ok(by('hold').checked)
  assert.equal(by('dof').value,'0.7')
  for(const id of ['hold','rack','dof'])assert.equal(by(id).disabled,false)
  assert.match(by('facts').textContent,/private words/)
  by('shot="close"').click()
  by('target="primary"').value='item:ball';by('target="primary"').onchange()
  by('hold').checked=false;by('hold').onchange()
  by('rack').checked=true;by('rack').onchange()
  by('dof').value='.45';by('dof').oninput()
  by('quality').click()
  t.mock.timers.tick(100)
  assert.deepEqual(sent,[['streamCamera',{mode:'close'}],['streamCamera',{primary:'item:ball'}],
    ['streamCamera',{hold:false}],['streamCamera',{rack:true}],['streamCamera',{strength:.45}]])
  assert.deepEqual(links,[{quality:'high'}])
  Object.assign(s.show.streamCamera,{mode:'auto'})
  refresh.forEach(fn=>fn())
  for(const id of ['hold','rack','dof'])assert.equal(by(id).disabled,true)
})

test('only the Director window mounts the controls and only Director can change the stream camera',()=>{
  const src=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8')
  const ui=src('web/director-panel.js')
  for(const id of ['shot','target','dof','facts'])assert.ok(ui.includes('data-director-'+id))
  assert.match(src('web/control-app.js'),/make\.stream=c=>.*directorPanel\(c,app\)/)
  assert.match(src('runtime.py'),/if command\[0\] == "streamCamera" and feed != "D":\s+continue/)
})

test('the worker applies camera edits without changing a resident and sends host words only to Director',t=>realWorker(t,async r=>{
  await r.input('pause',true)
  const before=structuredClone({people:r.s.people,minds:r.s.minds})
  await r.input('streamCamera',{mode:'follow',primary:leo,strength:.35})
  assert.deepEqual({people:r.s.people,minds:r.s.minds},before)
  await r.input('broadcast',{screen:'break',theme:'amber',replay:true})
  assert.deepEqual(r.s.settings.streamProduction,{screen:'break',theme:'amber'})
  assert.deepEqual(r.s.settings.streamCamera,directorSettings(undefined,{mode:'follow',primary:leo,strength:.35}))
  r.life.hear('Leo','Leo','private camera fixture')
  r.s.requests.push({id:'secretFixture',status:'waiting',secret:true,idea:'private camera fixture'})
  await r.input('attach')
  await r.tick(40)
  const packets=k=>r.packets.filter(line=>line[0]===k).map(line=>JSON.parse(line.slice(1)))
  assert.equal(packets('D').find(p=>p.host?.directorFacts)?.host.directorFacts.Leo.told,'private camera fixture')
  assert.equal(packets('A').find(p=>p.snap?.show)?.snap.show.streamCamera.primary,leo)
  assert.ok(r.packets.every(line=>!'ASPH'.includes(line[0])||!line.includes('private camera fixture')))
}))
