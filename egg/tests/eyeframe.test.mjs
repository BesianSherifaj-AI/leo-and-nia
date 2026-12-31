import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,upgrade} from '../web/engine.js'
import {eyeInfo,eyeLayout,eyeText,paintEyeFrame,zoomFov,zoomValue} from '../web/eyeframe.js'
import {captureField,verticalField,eyeSheet} from '../web/sight.js'
import {readEyeTile,readTarget} from '../web/eye-read.js'
import {PerspectiveCamera} from '../web/vendor/three.module.min.js'
import {residentInspector} from '../web/residentpanel.js'
import {makeDocument} from './screen-dom.mjs'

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

test('a framed panel sheet encodes once at full size',async()=>{
  const old=globalThis.document,created=[],drawn=[]
  globalThis.document={createElement(){
    const ctx=Object.assign(context(),{createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData(){}})
    const canvas={getContext:()=>ctx,toDataURL(){drawn.push([this.width,this.height,ctx.calls]);return 'data:image/jpeg;base64,AA=='}}
    created.push(canvas)
    return canvas
  }}
  try{
    const camera=new PerspectiveCamera(70,1,.025,80),target={width:300,height:300}
    const gl={getContext:()=>({isContextLost:()=>false}),readRenderTargetPixelsAsync:async()=>({})}
    await captureField(gl,{},{render(){}},camera,{view:'around',frameInfo:info,frameSize:'small'},target,{worker:true})
    assert.equal(created.length,2)
    assert.equal(drawn.length,1)
    const [[width,height,calls]]=drawn,source=created[0]
    assert.ok(width>source.width&&height>source.height)
    assert.deepEqual(calls.find(c=>c.name==='drawImage').args.slice(3),[source.width,source.height])
  }finally{globalThis.document=old}
})

test('an eye readback releases its buffer if fence creation fails',async()=>{
  let deleted=0
  const c={fenceSync:()=>null,createBuffer:()=>({}),deleteBuffer:()=>deleted++,readPixels(){},bindBuffer(){},bufferData(){}}
  const gl={getContext:()=>c,properties:{get:()=>({__webglFramebuffer:true})},getRenderTarget:()=>null,setRenderTarget(){}}
  await assert.rejects(readTarget(gl,{width:1,height:1},new Uint8Array(4)),/Eye frame unavailable/)
  assert.equal(deleted,1)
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
      const target={width:w,height:h,dispose(){},clone(){return {...this}}}
      await captureField(gl,{},{render(){}},new PerspectiveCamera(70,w/h,.025,80),{view:'closer'},target)
      assert.equal(made.length,2,size)
      for(const image of made)assert.ok(image.data.every(value=>value===200),size+': no row is missing or shifted')
    }
  }finally{globalThis.document=old;delete globalThis.FileReader}
})

test('a blank wide tile is drawn again once with its original camera',async()=>{
  for(const retry of [1,0,'unavailable',null]){
    const images=[],titles=[],draws=[],reads=[]
    const target={width:2,height:2,clone(){return wide}},wide={width:2,height:2,dispose(){wide.disposed=true}}
    const ctx={fillRect(){},fillText(text){titles.push(text)},createImageData:()=>({data:new Uint8ClampedArray(16)}),
      putImageData(image,x){images[x===0?0:1]=image.data}}
    const document={createElement:()=>({getContext:()=>ctx,toBlob:done=>done({})})}
    const FileReader=class{readAsDataURL(){this.result='jpeg';queueMicrotask(()=>this.onload())}}
    const oldDoc=globalThis.document,oldReader=globalThis.FileReader
    Object.assign(globalThis,{document,FileReader})
    const camera=new PerspectiveCamera(70,1,.025,80)
    camera.position.set(1,2,3)
    const drawCount=rt=>draws.filter(draw=>draw.target===rt).length
    const gl={getContext:()=>({isContextLost:()=>false}),async readRenderTargetPixelsAsync(rt,x,y,w,h,bytes){
      assert.ok(!rt.disposed)
      const attempt=reads.push(rt)
      await Promise.resolve()
      bytes[3]=255 // Alpha alone is still black.
      if(rt===wide&&attempt===3&&drawCount(wide)===2){
        if(retry==='unavailable')throw Error('Read failed')
        bytes[1]=retry
      }
      if(rt===target&&retry!==null)bytes[10]=1
    }}
    try{
      const result=await captureField(gl,{},{render(s,c,dt,rt){draws.push({fov:c.fov,target:rt,position:c.position.toArray()})}},camera,{view:'closer'},target)
      assert.deepEqual(reads,[wide,target,wide])
      assert.deepEqual(draws.map(d=>[d.fov,d.target,d.position]),[
        [verticalField(110,1),wide,[1,2,3]],[verticalField(18,1),target,[1,2,3]],[verticalField(110,1),wide,[1,2,3]]
      ])
      assert.equal(camera.fov,70)
      assert.equal(wide.disposed,true)
      assert.equal(result.image,'jpeg')
      assert.deepEqual(result.tiles.map(tile=>tile.reads),[
        [{path:'three-async',nonBlack:0},{path:'three-async',nonBlack:retry==='unavailable'?null:retry??0}],
        [{path:'three-async',nonBlack:retry===null?0:1}]
      ])
      assert.equal(images[0][9],retry===1?1:0)
      assert.equal(images[1][2],retry===null?0:1)
      assert.equal(result.tiles[0].failure,retry===null?'blank':retry!==1?'retry':undefined)
      assert.equal(result.tiles[1].failure,retry===null?'blank':undefined)
      assert.equal(titles.some(text=>/failed|could not be drawn/i.test(text)),retry!==1)
    }finally{
      Object.assign(globalThis,{document:oldDoc,FileReader:oldReader})
    }
  }
})

test('Focus shows the partial capture and its read counts in Studio, and directs the Director to Studio',async t=>{
  const old=globalThis.document,doc=makeDocument('<body>'),root=doc.createElement('div'),title=doc.createElement('h2')
  root.append(title);doc.body.append(root);title.after=node=>root.append(node)
  globalThis.document=doc
  const query=root.querySelectorAll.bind(root),create=doc.createElement
  root.querySelectorAll=s=>s===':scope > .group'?[]:query(s)
  root.querySelector=s=>s==='h2'?title:query(s)[0]
  doc.createElement=tag=>{
    const node=create(tag)
    if(tag==='select')Object.defineProperty(node,'options',{get:()=>node.children})
    return node
  }
  const s=createWorld(),views=[],reads=nonBlack=>({path:'gpu-fence',nonBlack})
  let bothBlank=false
  const app={who:'Leo',room:{s,h:{}},look:id=>views.push(id),scene:{async captureResult(state,name,scope,tags){
    assert.equal(state,s);assert.equal(name,'Leo');assert.equal(tags.view,'closer')
    return {image:'data:image/jpeg;base64,AA==',tiles:bothBlank?
      [{reads:[reads(0),reads(0)],failure:'blank'},{reads:[reads(0)],failure:'blank'}]:
      [{reads:[reads(0),reads(0)],failure:'retry'},{reads:[reads(4)]}]}
  }}}
  try{
    const panel=residentInspector(app,root)
    panel.pick('Focus');await Promise.resolve()
    const page=root.querySelector('.resident-detail'),status=page.querySelectorAll('.note').at(-1)
    assert.match(status.textContent,/Wide view capture failed after one retry. Centre detail is available./)
    assert.match(status.title,/Wide view.*gpu-fence: 0 non-black pixels \/ gpu-fence: 0 non-black pixels\nCentre detail.*gpu-fence: 4 non-black pixels/)
    assert.equal(page.querySelector('img').hidden,false)
    const {setLanguage}=await import('../web/lang.js')
    t.mock.method(globalThis,'fetch',async()=>({ok:true,json:async()=>({
      'Captured at {seconds} s of world time. {result}':'Spielzeit {seconds}. {result}',
      'Wide view capture failed after one retry. Centre detail is available.':'Weitwinkel fehlgeschlagen.',
      'Wide view':'Weitwinkel','Centre detail':'Mitte','{count} non-black pixels':'{count} sichtbare Pixel'
    })}))
    const refresh=page.querySelectorAll('button').find(b=>b.dataset.enLabel==='Take a fresh look')
    try{
      await setLanguage('de',{save:false})
      refresh.click();await Promise.resolve()
      assert.match(status.textContent,/Spielzeit .*Weitwinkel fehlgeschlagen/)
      assert.match(status.title,/Weitwinkel.*0 sichtbare Pixel.*\nMitte.*4 sichtbare Pixel/)
    }finally{await setLanguage('en',{save:false})}
    bothBlank=true
    refresh.click();await Promise.resolve()
    assert.match(status.textContent,/The eye picture could not be drawn. Take a fresh look./)
    app.scene={}
    page.querySelectorAll('button').find(b=>b.dataset.enLabel==='Take a fresh look').click()
    assert.equal(status.textContent,'Open Studio to take a fresh look.')
    page.querySelectorAll('button').find(b=>b.dataset.enLabel==='Follow their live view').click()
    assert.deepEqual(views,['Leo'])
  }finally{globalThis.document=old}
})

test('the Focus card identifies the simpler body in the model view',async()=>{
  const old=globalThis.document,doc=makeDocument('<body>'),root=doc.createElement('div'),title=doc.createElement('h2')
  root.append(title);title.after=node=>root.append(node)
  globalThis.document=doc
  const query=root.querySelectorAll.bind(root),create=doc.createElement
  root.querySelectorAll=s=>s===':scope > .group'?[]:query(s)
  root.querySelector=s=>s==='h2'?title:query(s)[0]
  doc.createElement=tag=>{
    const node=create(tag)
    if(tag==='select')Object.defineProperty(node,'options',{get:()=>node.children})
    return node
  }
  try{
    const panel=residentInspector({who:'Nia',room:{s:createWorld(),h:{}},scene:{}},root)
    panel.pick('Focus')
    assert.match(root.querySelector('.resident-detail').textContent,/The resident's model receives the same view with the simpler body\./)
  }finally{globalThis.document=old}
})

for(const firstFailure of [0,1])test((firstFailure?'Centre':'Wide')+' initial read failure keeps the other tile',async t=>{
  const images=[],titles=[],target={width:2,height:2,clone(){return {...this,dispose(){}}}}
  t.mock.method(globalThis,'fetch',()=>assert.fail('readback is local'))
  const oldDoc=globalThis.document,oldReader=globalThis.FileReader
  globalThis.document={createElement:()=>({getContext:()=>({
    fillRect(){},fillText(title,x){titles[x===10?0:1]=title},createImageData:()=>({data:new Uint8ClampedArray(16)}),
    putImageData(image,x){images[x===0?0:1]=image.data}
  }),toBlob:done=>done({})})}
  globalThis.FileReader=class{readAsDataURL(){this.result='jpeg';this.onload()}}
  let count=0
  try{
    const gl={getContext:()=>({isContextLost:()=>false}),async readRenderTargetPixelsAsync(rt,x,y,w,h,bytes){
      if(count++===firstFailure)throw Error('Read failed')
      bytes[0]=71
    }}
    const result=await captureField(gl,{},{render(){}},new PerspectiveCamera(),{view:'closer'},target)
    assert.equal(result.image,'jpeg')
    assert.equal(count,2)
    assert.deepEqual(result.tiles.map(tile=>tile.reads),[0,1].map(index=>[
      {path:'three-async',nonBlack:index===firstFailure?null:1}
    ]))
    assert.match(titles[firstFailure],firstFailure?/Centre detail.*read failed/i:/Wide view.*read failed/i)
    assert.equal(images[firstFailure],undefined)
    assert.equal(images[1-firstFailure][8],71)
  }finally{Object.assign(globalThis,{document:oldDoc,FileReader:oldReader})}
})

test('resident model eye cards retain the original single render target',async()=>{
  const oldDoc=globalThis.document,oldReader=globalThis.FileReader
  globalThis.document={createElement:()=>({getContext:()=>({
    fillRect(){},fillText(){},createImageData:()=>({data:new Uint8ClampedArray(16)}),putImageData(){}
  }),toBlob:done=>done({})})}
  globalThis.FileReader=class{readAsDataURL(){this.result='jpeg';this.onload()}}
  const target={width:2,height:2,clone(){assert.fail('worker must reuse the existing render target')}}
  let reads=0
  try{
    const gl={getContext:()=>({isContextLost:()=>false}),async readRenderTargetPixelsAsync(rt){
      assert.equal(rt,target);reads++
    }}
    const result=await captureField(gl,{},{render(s,c,dt,rt){assert.equal(rt,target)}},new PerspectiveCamera(),{view:'closer'},target,{worker:true})
    assert.equal(result.image,'jpeg')
    assert.equal(reads,2)
  }finally{Object.assign(globalThis,{document:oldDoc,FileReader:oldReader})}
})

test('sync and async single views scan pixels only for capture diagnostics',async()=>{
  const frame={width:2,height:2},drawn=new Uint8Array(16)
  drawn[0]=71
  let reads=0
  const bytes=new Proxy(drawn,{get(target,key){if(/^\d+$/.test(key))reads++;return target[key]}})
  const gl={getContext:()=>({isContextLost:()=>false}),readRenderTargetPixels(){},async readRenderTargetPixelsAsync(){}}
  for(const [later,path] of [[false,'sync'],[true,'three-async']]){
    reads=0
    assert.deepEqual(await readEyeTile(gl,frame,bytes,{later}),[])
    assert.equal(reads,0)
    assert.deepEqual(await readEyeTile(gl,frame,bytes,{later,track:true}),[{path,nonBlack:1}])
    assert.ok(reads>0)
  }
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
