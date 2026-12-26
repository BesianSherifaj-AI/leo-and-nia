import test from 'node:test'
import assert from 'node:assert/strict'
import {Group,HemisphereLight,Scene,MeshPhysicalMaterial,MeshStandardMaterial,ShaderLib} from '../web/vendor/three.module.min.js'
import {createComplexion,stepComplexion} from '../web/complexion.js'
import {start,step,selfText} from '../web/express.js'

const near=(a,b,d=.0001)=>assert.ok(Math.abs(a-b)<d,a+' vs '+b)
function run(p,seconds,hz=60){
  for(let i=0;i<Math.round(seconds*hz);i++)stepComplexion({},p,1/hz)
  return p.face?.skin
}

test('No weather, effort or choice leaves even a missing face alone',()=>{
  const p={motor:{},sense:{wet:1,warm:21.5},speaking:true}
  run(p,60)
  assert.equal(p.face,undefined)
  p.asleep=true;p.motor.drive=1
  run(p,20)
  assert.equal(p.face,undefined)
  p.face={v:{mouthFrownLeft:.7,browInnerUp:1}}
  run(p,4)
  assert.deepEqual(p.face,{v:{mouthFrownLeft:.7,browInnerUp:1}})
})

test('Heat, sustained work and cooling have independent onset and recovery',()=>{
  const p={motor:{drive:1}},s={people:{p}}
  step(s,1/60) // movement alone, before any expression was started
  assert.ok(p.face.skin.load>0)
  assert.equal(run(p,1).sweat,0)
  const a=run(p,29)
  assert.ok(a.blush>.6&&a.sweat>.75)
  assert.equal(a.tears+a.watery+a.pale,0)
  const wet=a.sweat
  p.motor.drive=0
  run(p,10)
  assert.ok(a.sweat>.4&&a.sweat<wet)
  run(p,80)
  assert.ok(a.blush<.01&&a.sweat<.01)
  assert.equal(run({motor:{left:{effort:.25}}},30).sweat,0)
  assert.ok(run({motor:{left:{effort:1},right:{effort:1}}},30).sweat>.8)
  assert.ok(run({sense:{warm:35}},30).sweat>.9)
  const cold=run({sense:{warm:0}},20)
  assert.ok(cold.pale>.45)
  assert.equal(cold.blush+cold.sweat+cold.watery+cold.tears,0)
})

test('Worker time, sleep and restoration keep the body independent of render speed',()=>{
  const person=()=>({sense:{warm:30},motor:{drive:.8},face:{tears:.75,watery:.4}})
  const p=person(),a=run(p,18),b=run(person(),18,30)
  for(const k of ['blush','sweat','pale','tears','watery','load','flow'])near(a[k],b[k],.01)
  const restored=JSON.parse(JSON.stringify(p))
  for(const dt of [0,-1,NaN])stepComplexion({},p,dt)
  assert.deepEqual(p,restored)
  p.away=true;run(p,1);delete p.away
  assert.deepEqual(p,restored)
  run(p,2);run(restored,2)
  assert.deepEqual(p,restored)
})

test('Explicit zero suppresses a real cause, auto restores it, and tears require a cue',()=>{
  const p={sense:{warm:37}},s={people:{Leo:p}}
  run(p,40)
  const choose=(part,amount,ease)=>start(s,'Leo',[{at:'start',moves:[{part,amount}],ease}])
  choose('sweat',0,2)
  run(p,.25)
  assert.ok(p.face.skin.sweat>.5&&p.face.skin.sweat<1)
  run(p,3)
  assert.ok(p.face.skin.sweat<.01&&p.face.skin.load>.95)
  choose('sweat',-1)
  run(p,3)
  assert.ok(p.face.skin.sweat>.95)
  choose('watery',.6);run(p,2)
  near(p.face.skin.watery,.6)
  assert.equal(p.face.skin.flow,0)
  choose('tears',1);run(p,2)
  assert.ok(p.face.skin.flow>1)
  assert.match(selfText(s,'Leo'),/tears/)
  choose('relax',1);run(p,4)
  assert.ok(p.face.skin.tears<.001&&p.face.skin.watery<.001)
  assert.equal(p.face.skin.flow,0)
})

// The real shaders are compiled in the photo stage. Here check that the interface
// preserves loader hooks, cache separation, per-person uniforms and the far mesh.
function fixture(fill=2){
  const scene=new Scene(),root=new Group(),hemi=new HemisphereLight(0xffffff,0xffffff,fill)
  scene.add(hemi,root)
  const head=new MeshPhysicalMaterial(),eye=new MeshPhysicalMaterial(),far=new MeshStandardMaterial()
  head.name=far.name='Head';eye.name='Eye'
  const original=far.onBeforeCompile
  head.customProgramCacheKey=()=>'skin9'
  head.onBeforeCompile=shader=>{shader.uniforms.skinFolds={value:1}}
  eye.onBeforeCompile=shader=>{shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',
    'vec3 pigment = texture2D(map,refracted+.5).rgb;')}
  const body={root,meshes:[head,eye,far,head].map(material=>({material}))}
  const skin=createComplexion(body)
  assert.equal(skin,createComplexion(body))
  const compile=m=>{
    const shader={...ShaderLib.physical,uniforms:{}}
    m.onBeforeCompile(shader)
    return shader
  }
  const face=compile(head),lens=compile(eye)
  assert.equal(far.onBeforeCompile,original)
  assert.equal(face.uniforms.skinFolds.value,1)
  assert.match(head.customProgramCacheKey(),/^skin9-complexion/)
  assert.match(lens.fragmentShader,/texture2D\(map,pupilUv\(refracted\)\)/)
  assert.equal(lens.uniforms.eyeFilm.value,face.uniforms.eyeFilm.value)
  const info={alive:true,dt:1/60}
  const update=(p={},v={})=>skin.update(p,info,v)
  return {hemi,info,update,iris:lens.uniforms.eyeFilm.value,tone:face.uniforms.skinTone.value}
}

test('the clear room and bright sun drive 4 mm and 3 mm pupil targets',()=>{
  for(const [light,expected] of [[.84,4],[2,3]]){
    const eye=fixture(light)
    eye.update()
    assert.ok(Math.abs(1.85+3.45*eye.iris[0]-expected)<.03)
  }
})

test('Real fill drives both pupils with faster constriction, a frozen pose stays fixed',()=>{
  const day=fixture(2),night=fixture(.6)
  day.update();night.update()
  const open=night.iris[0],shut=day.iris[0]
  assert.ok(shut<.4&&open>.75)
  day.hemi.intensity=.6;night.hemi.intensity=2
  for(let i=0;i<12;i++){day.update();night.update()}
  assert.ok(open-night.iris[0]>day.iris[0]-shut)
  assert.ok(day.iris[0]>shut&&night.iris[0]>shut)
  const frozen=day.iris[0]
  day.info.alive=false
  for(let i=0;i<60;i++)day.update()
  assert.equal(day.iris[0],frozen)
  day.update({face:{pupil:0}})
  assert.equal(day.iris[0],0)
  day.info.alive=true
  day.update({asleep:true})
  assert.equal(day.iris[0],0)
  for(let i=0;i<240;i++)day.update()
  near(day.iris[0],open,.01)
})

test('Lids mask their own wet rim and a direct still needs no worker mutations',()=>{
  const a=fixture(),b=fixture()
  const p={face:{blush:.8,pale:-1,sweat:2,watery:.8,tears:.2,pupil:1}}
  const before=JSON.stringify(p)
  a.update(p,{eyeBlinkLeft:1,eyeBlinkRight:.25})
  near(a.iris[1],0);near(a.iris[2],.6)
  near(a.tone[0],.8);near(a.tone[1],0);near(a.tone[2],1)
  const flow=a.iris[3]
  a.info.alive=false
  a.update(p)
  near(a.iris[3],flow)
  a.update({...p,asleep:true})
  near(a.iris[1]+a.iris[2],0)
  b.update()
  assert.deepEqual([...b.tone],[0,0,0,0])
  assert.equal(JSON.stringify(p),before)
})
