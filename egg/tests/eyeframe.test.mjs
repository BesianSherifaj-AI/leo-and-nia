import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,upgrade} from '../web/engine.js'
import {eyeInfo,eyeLayout,eyeText,paintEyeFrame,zoomFov,zoomValue} from '../web/eyeframe.js'
import {captureField,verticalField,eyeSheet} from '../web/sight.js'
import {PerspectiveCamera} from '../web/vendor/three.module.min.js'

function context(){
  const calls=[],ctx={calls,font:'13px sans-serif',textAlign:'left',direction:'ltr'}
  ctx.measureText=text=>({width:Array.from(text).length*Number(ctx.font.match(/(\d+)px/)?.[1]||13)*.62})
  for(const name of ['fillRect','drawImage','strokeRect'])ctx[name]=(...args)=>calls.push({name,args})
  ctx.fillText=(text,x,y)=>calls.push({name:'fillText',text,x,y,font:ctx.font,textAlign:ctx.textAlign,direction:ctx.direction})
  ctx.calls=calls
  return ctx
}
const info={date:'Sun 27 Dec',time:'14:03:22',name:'Leo',heading:83,pitch:-4,zoom:2,place:'Egg workshop',light:'sun +23°',energy:62,focus:80,right:'pen',left:'empty',heard:[
  {at:'14:03:19',text:'Nia: rock, paper...'},
  {at:'14:03:20',text:'door closes, left behind you'},
  {at:'14:03:21',text:'piano playing nearby'}
]}

test('the eye frame keeps every label inside a reserved high contrast band',()=>{
  const ctx=context(),out=paintEyeFrame(ctx,{image:true},info,'small'),l=out.layout
  assert.deepEqual([l.width,l.height],[512,360])
  assert.ok(ctx.calls.some(c=>c.name==='drawImage'&&c.args[1]===l.view.x&&c.args[2]===l.view.y))
  const text=ctx.calls.filter(c=>c.name==='fillText')
  for(const row of text){
    const width=ctx.measureText(row.text).width
    const x=row.textAlign==='right'?row.x-width:row.x
    assert.ok(x>=0&&x+width<=l.width+1,`text outside width: ${row.text}`)
    assert.ok(row.y-10>=0&&row.y+10<=l.height+1,`text outside height: ${row.text}`)
    assert.equal(row.font.match(/(\d+)px/)[1]>=13,true)
  }
  assert.match(text.map(q=>q.text).join(' '),/Sun 27 Dec 14:03:22/)
  assert.match(text.map(q=>q.text).join(' '),/N  NE  E  SE  S  SW  W  NW/)
  assert.match(text.map(q=>q.text).join(' '),/83°/)
  assert.match(text.map(q=>q.text).join(' '),/4° down/)
  assert.match(text.map(q=>q.text).join(' '),/2\.0x/)
  assert.match(text.map(q=>q.text).join(' '),/Energy 62%/)
  assert.match(text.map(q=>q.text).join(' '),/Focus 80%/)
  for(const phrase of ['R · pen','L · empty','Nia: rock, paper...','door closes, left behind you','piano playing nearby'])assert.ok(text.some(q=>q.text.includes(phrase)),phrase)
  assert.ok(out.rects.every(r=>r.x>=0&&r.y>=0&&r.x+r.w<=l.width+1&&r.y+r.h<=l.height+1))
  for(let i=0;i<out.rects.length;i++)for(let j=i+1;j<out.rects.length;j++){
    const a=out.rects[i],b=out.rects[j],overlapX=a.x<b.x+b.w&&b.x<a.x+a.w,overlapY=a.y<b.y+b.h&&b.y<a.y+a.h
    assert.ok(!overlapX||!overlapY,`text overlaps: ${a.text} / ${b.text}`)
  }
})

test('names and non Latin text are shortened on grapheme boundaries',()=>{
  const ctx=context(),long={...info,name:'Leo 🧑🏽‍🚀 '.repeat(12),right:'قلم '.repeat(40),heard:[{at:'14:03:19',text:'你'.repeat(80)}]}
  const out=paintEyeFrame(ctx,{image:true},long,'small'),text=ctx.calls.filter(c=>c.name==='fillText')
  assert.ok(text.some(q=>q.text.includes('…')))
  assert.ok(text.some(q=>q.text.includes('你')&&q.text.endsWith('…')))
  assert.ok(out.rects.every(r=>r.x>=0&&r.x+r.w<=512+1))
  const arabic=context(),arabicText=paintEyeFrame(arabic,{image:true},{...info,date:'',time:'',name:'قلم'},'small').rects
  assert.ok(arabicText.some(q=>q.direction==='rtl'&&q.text.includes('قلم')))
})

test('frame fitting uses the active font so larger labels stay on canvas',()=>{
  for(const size of ['small','normal','large']){
    const ctx=context(),long={...info,name:'ðŸ§‘ðŸ½â€ðŸš€'.repeat(90),right:'Ù‚Ù„Ù…'.repeat(90),heard:[{at:'14:03:19',text:'ä½ '.repeat(140)}]}
    const out=paintEyeFrame(ctx,{image:true},long,size)
    for(const row of ctx.calls.filter(c=>c.name==='fillText')){
      const width=ctx.measureText(row.text).width
      assert.ok(row.x>=0&&row.x+width<=out.layout.width+1,`${size}: ${row.text}`)
    }
  }
})

test('all configured sizes keep the side and transcript clear of the view',()=>{
  for(const size of ['small','normal','large']){
    const ctx=context(),out=paintEyeFrame(ctx,{image:true},info,size),l=out.layout
    assert.deepEqual([l.width,l.height],size==='small'?[512,360]:size==='normal'?[640,448]:[896,640])
    assert.ok(l.side.x>=l.view.x+l.view.w+5)
    for(const [key,value] of Object.entries(l.view))assert.ok(Number.isInteger(value),`${size}: view.${key} is ${value}`)
    for(let i=0;i<out.rects.length;i++)for(let j=i+1;j<out.rects.length;j++){
      const a=out.rects[i],b=out.rects[j]
      assert.ok(!(a.x<b.x+b.w&&b.x<a.x+a.w&&a.y<b.y+b.h&&b.y<a.y+a.h),`${size}: ${a.text} / ${b.text}`)
    }
  }
})

test('zoom math changes the projection and respects wide and tele limits',()=>{
  assert.equal(zoomValue(1,'in'),1.25)
  assert.equal(zoomValue(1,'out'),.8)
  assert.equal(zoomValue(.7,'out'),.7)
  assert.equal(zoomValue(8,'in'),8)
  assert.equal(zoomValue(2,5),5)
  assert.equal(zoomFov(70,2),35)
  assert.equal(zoomFov(70,.7),100)
  assert.equal(eyeLayout('large').width,896)
  assert.deepEqual(eyeLayout('unknown').width,640)
})

test('every configured size reads back each pixel row into a real picture',async()=>{
  const old=globalThis.document,made=[]
  const canvas=()=>{
    const c={width:0,height:0,toBlob(done){done({})},toDataURL:()=>'data:image/jpeg;base64,AA==',getContext:()=>({fillRect(){},fillText(){},drawImage(){},
      createImageData:(w,h)=>({data:new Uint8ClampedArray(Math.floor(w)*Math.floor(h)*4),width:Math.floor(w),height:Math.floor(h)}),
      putImageData(image){made.push(image)}})}
    return c
  }
  globalThis.document={createElement:canvas}
  globalThis.FileReader=class{readAsDataURL(){this.result='data:image/jpeg;base64,AA==';queueMicrotask(()=>this.onload())}}
  try{
    for(const size of ['small','normal','large']){
      const {w,h}=eyeLayout(size).view;made.length=0
      const gl={getContext:()=>({isContextLost:()=>false}),readRenderTargetPixelsAsync:async(target,x,y,width,height,bytes)=>{bytes.fill(200);return bytes}}
      await captureField(gl,{},{render(){}},new PerspectiveCamera(70,w/h,.025,80),{view:'closer'},{width:w,height:h})
      assert.equal(made.length,2,size)
      for(const image of made)assert.ok(image.data.every(value=>value===200),size+': no row is missing or shifted')
    }
  }finally{globalThis.document=old;delete globalThis.FileReader}
})

test('the eye sheet narrows the rendered fields instead of cropping a wide image',()=>{
  const camera=new PerspectiveCamera(70,512/360,.025,80),fields=[]
  const ctx={fillRect(){},fillText(){},drawImage(){}}
  globalThis.document={createElement:()=>({getContext:()=>ctx,toDataURL:()=> 'data:image/jpeg;base64,AA=='})}
  try{
    eyeSheet(camera,{view:'wide',zoom:2},(cam,i)=>{fields.push(cam.fov);return {byteLength:0}})
    assert.ok(Math.abs(fields[0]-verticalField(55))<1e-10)
    assert.ok(Math.abs(fields[1]-verticalField(18))<1e-10)
  }finally{delete globalThis.document}
})

test('old settings gain normal eye size and invalid selections recover safely',()=>{
  const s=createWorld()
  delete s.settings.eyes
  upgrade(s)
  assert.equal(s.settings.eyes,'normal')
  s.settings.eyes='huge'
  upgrade(s)
  assert.equal(s.settings.eyes,'normal')
  s.settings.eyes='large'
  upgrade(s)
  assert.equal(s.settings.eyes,'large')
})

test('the text view only uses the resident’s recent heard events',()=>{
  const s=createWorld(),n='Leo',m=s.minds[n]
  s.sky.sync=false;s.sky.hour=14+3/60+22/3600;s.time=40
  m.heard=[
    {at:1,what:'stale event'},
    {at:38,what:'Nia said: “rock, paper...”'},
    {at:39,what:'door closes, left behind you'},
    {at:40,what:'a bird chirps'},
    {at:41,what:'not heard yet'}
  ]
  const row=eyeInfo(s,n)
  s.place.name='Secret town'
  assert.equal(row.time,'14:03:22')
  assert.doesNotMatch(row.place,/Secret town/)
  assert.deepEqual(row.heard.map(q=>q.text),['Nia: rock, paper...','door closes, left behind you','a bird chirps'])
  m.hearing=false
  assert.deepEqual(eyeInfo(s,n).heard,[])
})

test('models without a picture get the same measured eye fields on one line',()=>{
  const s=createWorld(),m=s.minds.Leo,p=s.people.Leo
  s.sky.sync=false;s.sky.hour=14+3/60+22/3600;s.time=40
  m.mood.energy=62;m.mood.focus=80
  p.held='pen';p.heldLeft='eraser'
  m.heard=[{at:39,what:'Nia said: “rock, paper...”'}]
  s.place.name='Secret town';s.settings.hidePlace=false
  const line=eyeText(s,'Leo')
  assert.ok(!line.includes('\n'))
  for(const text of ['14:03:22','heading','1.0x','energy 62 focus 80','R pen L eraser','Nia: rock, paper...'])assert.ok(line.includes(text),text)
  assert.ok(!line.includes('Secret town'))
})

// The first real runs: the hidden page may fetch only from its own server, so fetching the
// picture's own data address failed, and almost every decision went without an eye picture.
test('a picture that is already here is framed without asking the network',async()=>{
  const {frameImage,pictureBlob}=await import('../web/eyeframe.js')
  const jpeg='data:image/jpeg;base64,/9j/2Q=='
  const blob=await pictureBlob(jpeg)
  assert.equal(blob.type,'image/jpeg')
  assert.deepEqual([...new Uint8Array(await blob.arrayBuffer())],[0xff,0xd8,0xff,0xd9])
  assert.equal(await (await pictureBlob('data:text/plain,a%20b')).text(),'a b')
  const old={fetch:globalThis.fetch,bitmap:globalThis.createImageBitmap,document:globalThis.document}
  let asked=0,framed
  globalThis.fetch=()=>{asked++;throw new TypeError('Failed to fetch')}
  globalThis.createImageBitmap=async b=>{framed=b;return {width:640,height:448,close(){}}}
  const ctx=new Proxy({},{get:(t,k)=>k==='measureText'?()=>({width:10}):typeof k==='string'&&!(k in t)?()=>{}:t[k],set:(t,k,v)=>{t[k]=v;return true}})
  globalThis.document={createElement:()=>({getContext:()=>ctx,toDataURL:()=>'data:image/jpeg;base64,AA=='})}
  try{
    assert.equal(await frameImage(jpeg,{},'normal'),'data:image/jpeg;base64,AA==')
    assert.equal(asked,0);assert.equal(framed.type,'image/jpeg')
  }finally{globalThis.fetch=old.fetch;globalThis.createImageBitmap=old.bitmap;globalThis.document=old.document}
})
