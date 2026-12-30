import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import * as T from '../web/vendor/three.module.min.js'
import * as framing from '../web/speech-frame.js'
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
function speechScene(aspect=16/9){
  const source=readFileSync(new URL('../web/scene.js',import.meta.url),'utf8')
  const speech=source.slice(source.indexOf('  let said='),source.indexOf('  // ---------- Marks for the host'))
  const setup=new Function('T','framing','lastCam',`
    const {fitSpeechBubble}=framing,PI=Math.PI,height=720
    const scene=new T.Scene(),camera=lastCam,keep=x=>x,scrap=x=>scene.remove(x)
    const ink=[],sheet={measureText:s=>({width:s.length*17}),beginPath(){},roundRect(){},fill(){},moveTo(){},lineTo(){},fillText(t){ink.push(t)}}
    const document={createElement:()=>({getContext:()=>sheet})},texture=(w,h,draw)=>{ink.length=0;draw(sheet);return new T.Texture()}
    const tag={position:new T.Vector3(),visible:false},root={visible:true},people={Leo:{root,tag}}
    let automatic=true,edge='',mode='Live'
    const options={fitSpeech:()=>automatic,edgeSpeech:t=>{edge=t}},shot={kind:'Live'}
    ${speech}
    function draw(state,kind='Live',lens='Live'){
      mode=lens;shot.kind=kind
      ${source.split('\n').find(line=>line.trimStart().startsWith('speech(state,'))}
      return {edge,visible:scene.children.filter(o=>o.visible),ink:ink.join(' ')}
    }
    return {tag,root,draw,manual:()=>{automatic=false}}
  `)
  const camera=new PerspectiveCamera(45,aspect,.04,480)
  return {...setup(T,framing,camera),camera}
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
  assert.equal(returning.edge,'');assert.equal(returning.visible.length,1)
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
