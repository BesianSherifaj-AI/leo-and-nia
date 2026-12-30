import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import * as T from '../web/vendor/three.module.min.js'
import * as framing from '../web/speech-frame.js'
import {publicView} from '../web/public-view.js'
import {rig,mind} from './life-rig.js'
const {PerspectiveCamera,Vector3}=T
test('automatic speech tests the whole bubble without moving its tail in landscape and portrait',()=>{
  const {fitSpeechBubble}=framing
  for(const aspect of [16/9,9/16]){
    const camera=new PerspectiveCamera(45,aspect,.1,100);camera.updateProjectionMatrix();camera.updateMatrixWorld()
    const scale=new Vector3(.8,.5,1)
    for(const [position,fits] of [[new Vector3(0,1,-3),false],[new Vector3(2.1,0,-3),false],[new Vector3(0,0,2),false],[new Vector3(0,0,-3),true]]){
      const sprite={position:position.clone(),scale}
      assert.equal(fitSpeechBubble(sprite,camera,position),fits)
      assert.ok(sprite.position.equals(position))
    }
  }
})

// Run the scene's real speech selection with a recording canvas and real projection.
function speechScene(aspect=16/9,extra={},height=720){
  const source=readFileSync(new URL('../web/scene.js',import.meta.url),'utf8')
  const speech=source.slice(source.indexOf('  let said='),source.indexOf('  // ---------- Marks for the host'))
  const paint=source.indexOf('    if(!options.bubbles||options.bubbles(state))')
  const setup=new Function('T','framing','lastCam','extra','height',`
    const {fitSpeechBubble,placeSpeechBubble}=framing,PI=Math.PI,width=lastCam.aspect*height
    const scene=new T.Scene(),camera=lastCam,keep=x=>x,scrap=x=>scene.remove(x)
    const ink=[],sheet={measureText:s=>({width:s.length*17}),beginPath(){},roundRect(){},fill(){},moveTo(){},lineTo(){},fillText(t){ink.push(t)}}
    const document={createElement:()=>({getContext:()=>sheet})},texture=(w,h,draw)=>{ink.length=0;draw(sheet);return new T.Texture()}
    const tag={position:new T.Vector3(),visible:false},root={visible:true},people={Leo:{root,tag}}
    let automatic=true,edge='',mode='Live'
    const options={fitSpeech:()=>automatic,edgeSpeech:t=>{edge=t},...extra},shot={kind:'Live'}
    ${speech}
    function draw(state,kind='Live',lens='Live'){
      mode=lens;shot.kind=kind
      ${source.slice(paint,source.indexOf('    const who=chosen===',paint))}
      return {edge,visible:scene.children.filter(o=>o.visible),ink:ink.join(' ')}
    }
    return {tag,root,draw,manual:()=>{automatic=false}}
  `)
  const camera=new PerspectiveCamera(45,aspect,.04,480)
  return {...setup(T,framing,camera,extra,height),camera}
}
const line='A spoken line that stays with its speaker.',state={time:1,caption:{id:1,who:'Leo',text:line,at:0,until:2}}

test('Films by itself keeps one tail on the in-frame speaker when the bubble fits',()=>{
  const {draw,tag,camera}=speechScene()
  tag.position.set(.3,0,-3)
  const {edge,visible,ink}=draw(state)
  assert.equal(edge,'');assert.equal(visible.length,1);assert.equal(ink,line)
  const tail=visible[0].position.clone().project(camera),speaker=tag.position.clone().project(camera)
  assert.ok(Math.abs(tail.x-speaker.x)<1e-6&&Math.abs(tail.y-speaker.y)<.05)
  const long='A full line, with a unique ending. '.repeat(8).trim()
  const full=draw({...state,caption:{...state.caption,text:long}})
  assert.equal(full.edge,'');assert.equal(full.visible.length,1);assert.equal(full.ink,long)
})

test('Films by itself uses a labelled edge bubble if fitting would displace the tail or the speaker is off camera',()=>{
  const {draw,tag,camera}=speechScene(9/16)
  tag.position.set(0,1.15,-3)
  assert.ok(Math.abs(tag.position.clone().project(camera).y)<1,'speaker still in the portrait frame')
  const assertEdge=()=>{const {edge,visible}=draw(state);assert.equal(edge,'Leo: '+line);assert.equal(visible.length,0)}
  assertEdge()
  tag.position.set(12,0,-3)
  assert.ok(tag.position.clone().project(camera).x>1,'speaker outside the portrait frame')
  assertEdge();tag.position.set(0,0,2);assertEdge()
  tag.position.set(0,0,-3)
  const returning=draw(state)
  assert.equal(returning.edge,'Leo: '+line);assert.equal(returning.visible.length,0)
  const next=draw({...state,caption:{...state.caption,id:2}})
  assert.equal(next.edge,'');assert.equal(next.visible.length,1)
})

const topOf=(sprite,camera,height)=>(1-sprite.position.clone().project(camera).y-sprite.scale.y*camera.projectionMatrix.elements[5]/-sprite.position.clone().applyMatrix4(camera.matrixWorldInverse).z)*height/2

test('a line that starts in a bubble stays in a bubble when the camera moves past its fit',()=>{
  const height=849,{draw,tag,camera}=speechScene(620/height,{},height)
  tag.position.set(0,0,-1.6)
  const first=draw(state)
  assert.equal(first.visible.length,1)
  const unitsPerPixel=2*1.6/(height*camera.projectionMatrix.elements[5])
  tag.position.y+=(topOf(first.visible[0],camera,height)-.02*height)*unitsPerPixel-.00025
  assert.equal(draw(state).visible.length,1)
  tag.position.y+=.0005
  for(const shot of ['Live','Valley','Stage']){
    const {edge,visible}=draw(state,shot)
    assert.equal(edge,'');assert.equal(visible.length,1)
    assert.ok(topOf(visible[0],camera,height)>=.02*height-1e-6)
  }
  tag.position.set(12,0,-3)
  const cut=draw(state)
  assert.equal(cut.edge,'');assert.equal(cut.visible.length,1)
  assert.match(cut.ink,/Leo.*A spoken line/)
  assert.equal(draw({...state,time:2}).visible.length,0)
})

test('a new automatic bubble falls back below the visible New screen header',()=>{
  for(const [width,height] of [[620,849],[826,1076],[1600,762]]){
    let header=0
    const {draw,tag,camera}=speechScene(width/height,{speechTop:()=>header},height)
    tag.position.set(0,0,-1.6)
    const first=draw(state)
    const unitsPerPixel=2*1.6/(height*camera.projectionMatrix.elements[5])
    tag.position.y+=(topOf(first.visible[0],camera,height)-30)*unitsPerPixel
    const clean=draw(state)
    assert.equal(clean.visible.length,1);assert.ok(Math.abs(topOf(clean.visible[0],camera,height)-30)<1e-6)
    header=60
    const ongoing=draw(state)
    assert.equal(ongoing.edge,'');assert.equal(ongoing.visible.length,1)
    assert.ok(topOf(ongoing.visible[0],camera,height)>=60-1e-6)
    const covered=draw({...state,caption:{...state.caption,id:2}})
    assert.equal(covered.edge,'Leo: '+line);assert.equal(covered.visible.length,0)
  }
})

test('a bubble already visible before an automatic telescope cut fits through the telescope mask',()=>{
  for(const [width,height] of [[620,849],[1600,762]]){
    const {draw,tag,camera}=speechScene(width/height,{},height)
    tag.position.set(0,0,-3)
    assert.equal(draw(state).visible.length,1)
    tag.position.set(12,0,-3)
    const {edge,visible}=draw(state,'Live','Scope')
    assert.equal(edge,'');assert.equal(visible.length,1)
    const bubble=visible[0],p=bubble.position.clone().project(camera),depth=-bubble.position.clone().applyMatrix4(camera.matrixWorldInverse).z
    const farX=Math.abs(p.x)*width/2+bubble.scale.x*camera.projectionMatrix.elements[0]*width/(4*depth)
    const farY=Math.max(Math.abs(p.y)*height/2,Math.abs(height/2-topOf(bubble,camera,height)))
    assert.ok(Math.hypot(farX,farY)<.38*Math.min(width,height))
  }
})

test('Valley and Stage automatic shots show the full edge bubble and honour the bubble switch independently of captions',()=>{
  const p=speechScene(),long={...state,caption:{...state.caption,text:'A full line, with a unique ending. '.repeat(8).trim()}}
  p.tag.position.set(0,0,-3)
  for(const kind of ['Valley','Stage']){
    const {edge,visible}=p.draw({...long,show:{captions:false}},kind)
    assert.equal(edge,'Leo: '+long.caption.text);assert.equal(visible.length,0)
    assert.equal(p.draw({...long,show:{bubbles:false,captions:true}},kind).edge,'')
  }
  p.root.visible=false
  assert.equal(p.draw(long,'Live','Scope').edge,'Leo: '+long.caption.text)
  assert.equal(p.draw({...long,time:2},'Live','Scope').edge,'')
  assert.equal(p.draw({...long,time:undefined},'Live','Scope').edge,'')
  p.manual();p.root.visible=true
  assert.equal(p.draw(long,'Valley').visible.length,0)
  assert.equal(p.draw(long,'Live','Orbit').visible.length,1)
})

test('stream automatic fitting writes only the public spoken caption and obeys viewer switches',async()=>{
  const live=readFileSync(new URL('../web/live.js',import.meta.url),'utf8')
  const create=live.split('\n').find(line=>line.startsWith('const building=createSceneAsync('))
  const writer=live.slice(live.indexOf('const text='),live.indexOf('const el='))
  const setup=new Function('ui','cam','q','$','createSceneAsync','isMessage','clearMessage',`
    const tier='medium',tiers={medium:[1,2]},fps=60,people=[],viewer=''
    ${writer}
    ${create}
    return building
  `)
  const model=mind({hear:()=>({kind:'order',steps:[{do:'say',text:'ORCHID_PRIVATE'}],finished:true,reply:''})})
  const {s,life,run}=rig({brain:model.brain})
  s.settings.auto=false;s.settings.manner='order'
  life.hear('Nia','Nia','Say the word ORCHID_PRIVATE aloud.','Nia')
  await run(5)
  assert.ok(s.chat.some(row=>row.from==='Nia'&&row.channel==='Nia'&&row.text.includes('ORCHID_PRIVATE')))
  s.minds.Nia.thought='ORCHID_THOUGHT';s.requests=['ORCHID_OWNER']
  const packet=()=>publicView('A',{snap:s}).snap
  const node={hidden:true,textContent:''},viewer=(ui,cam)=>setup(ui,cam,new URLSearchParams(),()=>node,(a,b,c,d,options)=>options,()=>false,()=>{})
  const options=viewer('full','auto'),{draw,tag}=speechScene(9/16,options)
  tag.position.set(0,1.15,-3)
  draw({...packet(),show:{captions:false}},'Valley')
  assert.equal(node.hidden,true)
  life.caption('Leo',line)
  const spoken=packet()
  assert.equal(spoken.caption.text,line)
  draw({...spoken,show:{captions:false}},'Valley')
  assert.equal(node.hidden,false);assert.equal(node.textContent,'Leo: '+line)
  draw({...spoken,show:{captions:false}},'Stage')
  assert.equal(node.hidden,false);assert.equal(node.textContent,'Leo: '+line)
  for(const show of [{captions:true},{captions:false,bubbles:false}]){
    draw({...spoken,show},'Valley');assert.equal(node.hidden,true);assert.equal(node.textContent,'')
  }
  speechScene(9/16,viewer('none','auto')).draw({...spoken,show:{captions:false}},'Valley')
  assert.equal(node.hidden,true)
  assert.equal(viewer('full','wide').fitSpeech('Orbit'),false)
})
