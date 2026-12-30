// A modal editor with one offscreen view on the studio's existing GL context.
// Render only when a control changes. No second copy of the texture arrays.
import * as T from './vendor/three.module.min.js'
import {samplePair} from './materialwall.js'
import {material,loadMaterials} from './materials.js'
import {catalogueIds,lookup} from './material-data.js'
import {describe,makeRecipe} from './substances.js'
import {sampleBlock} from './material-blocks.js'
import {kinds} from './grid.js'
import {clearMessage,localize,msg,translateMarkup} from './lang.js'

export function preview(canvas,{gl,light,preparePreview,renderPreview=gl.render.bind(gl)},report=()=>{}){
  const scene=new T.Scene(),owned=[],keep=o=>(owned.push(o),o)
  const target=keep(new T.WebGLRenderTarget(canvas.width,canvas.height,{samples:gl.transmissionResolutionScale===.28?0:4}))
  target.texture.colorSpace=T.SRGBColorSpace
  const context=canvas.getContext('2d'),frame=context.createImageData(canvas.width,canvas.height)
  const pixels=new Uint8Array(frame.data.length),background=new Uint8Array(pixels.length),stride=canvas.width*4
  const camera=new T.PerspectiveCamera(31,canvas.width/canvas.height,.01,2)
  camera.position.set(.27,.232,.392);camera.lookAt(0,.062,0)
  const pair=samplePair(scene,keep)
  pair.contact.position.x=pair.ball.position.x=pair.plate.position.x=0
  scene.background=new T.Color(0x232b2d)
  const key=new T.DirectionalLight(0xffe6c6,2.6)
  key.position.set(-1,1.45,.48)
  scene.add(key,new T.HemisphereLight(0xe3efff,0xb49876,.68))
  const ground=new T.Mesh(keep(new T.PlaneGeometry(2,2)),keep(new T.MeshStandardMaterial({color:0x343a37})))
  ground.rotation.x=-Math.PI/2;ground.position.y=-.0001;scene.add(ground)
  let version=0,running=false,pending,closed=false
  function read(into){
    const old=gl.getRenderTarget(),was=gl.autoClear
    try{
      gl.autoClear=true;gl.setRenderTarget(target);renderPreview(scene,camera)
      gl.readRenderTargetPixels(target,0,0,canvas.width,canvas.height,into)
    }finally{gl.setRenderTarget(old);gl.autoClear=was}
  }
  function release(){for(const object of owned)object.dispose()}
  async function run(){
    running=true
    while(pending){
      const {d,at,done}=pending;pending=null
      let mat
      try{
        mat=material(d,{preview:true,indoor:true});pair.set(mat)
        scene.environment=light.scene?.environment??null;scene.environmentIntensity=.58
        await preparePreview(scene,camera,target)
        if(at!==version)continue
        pair.ball.visible=pair.plate.visible=false
        try{read(background)}finally{pair.ball.visible=pair.plate.visible=true}
        read(pixels)
        let changed=false
        for(let i=0;i<pixels.length;i+=4)if(pixels[i]!==background[i]||pixels[i+1]!==background[i+1]||pixels[i+2]!==background[i+2]){changed=true;break}
        if(!changed){report('Material preview not drawn. Only the background was rendered.');continue}
        for(let y=0;y<canvas.height;y++)frame.data.set(pixels.subarray(y*stride,(y+1)*stride),(canvas.height-1-y)*stride)
        context.putImageData(frame,0,0);report('Preview only')
      }catch(e){if(at===version)report('Material preview not drawn. '+e.message)}
      finally{mat?.dispose();done()}
    }
    running=false
    if(closed)release()
  }
  function cancel(){version++;pending?.done();pending=null}
  return {draw(d){
    cancel();report('Preparing material preview…')
    return new Promise(done=>{pending={d,at:version,done};if(!running)void run()})
  },cancel,dispose(){cancel();closed=true;if(!running)release()}}
}

export function materialPanel(app,id='oak'){
  let s=app.room?.s
  if(!s)return
  const dialog=document.createElement('dialog')
  dialog.className='sample-picker'
  // Only constant markup goes through innerHTML. All names and messages use textContent.
  dialog.innerHTML=`<style>
    .sample-picker{color-scheme:dark;color:#f6f0e5;background:#202728;border:1px solid #56615e;border-radius:14px;
      width:min(860px,94vw);max-height:92vh;overflow:auto;padding:20px;box-shadow:0 24px 90px #0007;font:15px/1.45 system-ui}
    .sample-picker::backdrop{background:#10191ba8}
    .sample-picker header,.sample-picker footer{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
    .sample-picker footer{background:#202728;position:sticky;bottom:-20px;padding:12px 0}
    .sample-picker main{display:grid;grid-template-columns:1fr 1fr;gap:18px;margin:16px 0}
    .sample-picker label{display:flex;align-items:center;justify-content:space-between;gap:6px;margin:6px 0}
    .sample-picker :is(input,button,select,textarea){color:inherit;background:#313c3c;border:1px solid #54615e;
      border-radius:6px;padding:6px;min-width:0;font:inherit;box-sizing:border-box;accent-color:#e4bd79}
    .sample-picker :is(select,input){width:62%}
    .sample-picker :is(canvas,textarea){width:100%;border-radius:8px;position:static;height:auto}
    .sample-picker button{cursor:pointer;padding:7px 12px}
    .sample-picker button:hover{background:#50605d}
    .sample-picker button:disabled{opacity:.5;cursor:default}
    .sample-picker button[data-save]{background:#e4bd79;color:#182525}
    .sample-picker output{color:#e4bd79;font-variant-numeric:tabular-nums}
    .sample-picker p{margin:8px 0;color:#c1cbc6}
    .sample-picker summary{cursor:pointer;padding:6px 0}
    @media(max-width:650px){.sample-picker main{grid-template-columns:1fr}}
  </style>
  <header><strong data-i18n="text">Material library</strong><button data-close data-i18n="text">Close</button></header>
  <main><section>
    <canvas width="520" height="356" data-i18n="aria-label" aria-label="Live sphere and plate"></canvas>
    <label><span data-i18n="text">Base</span><select name="base"></select></label>
    <label><span data-i18n="text">Name</span><input name="name" maxlength="32" data-i18n="placeholder" placeholder="Name your finish"></label>
    <label><span data-i18n="text">Colour</span><input type="color" name="color"></label>
    <label><span data-i18n="text">Pattern</span><select name="pattern"></select></label>
    <label><span data-i18n="text">Ink</span><input type="color" name="ink" value="#e8c790"></label>
    <details><summary data-i18n="text">Drawing, formula and layers</summary>
      <p data-i18n="text">Drag on the tile to paint in the ink colour. Drag again to erase.</p>
      <canvas data-tile width="240" height="240" style="width:144px;touch-action:none;vertical-align:bottom" data-i18n="aria-label" aria-label="Editable 16 by 16 ink mask"></canvas>
      <button data-reset data-i18n="text">Clear drawing</button>
      <details><summary data-i18n="text">Formula and raw layers</summary><textarea name="extra" rows="4" placeholder='{"drawing":["#.",".#"]}'></textarea>
      <p data-i18n="text">Use dots and #, or a pattern such as sin(3*x+2*y). Add layers with color and amount.</p></details>
    </details>
  </section><section>
    <div data-sliders></div>
    <label><span data-i18n="text">Treatment</span><select name="treat"></select></label>
    <label><span data-i18n="text">Other</span><input name="other" placeholder="zinc or #496981"></label>
    <label><span data-i18n="text">Amount</span><input type="range" name="amount" min="0" max="1" step=".01" value=".5"></label>
    <p data-details></p>
    <output role="status"></output>
  </section></main>
  <footer><button data-tap data-i18n="text">Tap base</button><button data-sample data-i18n="text">Show on rack</button><button data-save data-i18n="text">Save recipe</button>
  <button data-use data-i18n="text">Build with base</button><label><span data-i18n="text">Give to</span><select name="to"></select></label><button data-give data-i18n="text">Give base</button></footer>`
  translateMarkup(dialog)
  document.body.append(dialog)
  const $=sel=>dialog.querySelector(sel),field=k=>$('[name="'+k+'"]')
  const option=(k,id,name=id)=>field(k).add(new Option(name,id))
  const view=preview($('canvas'),app.scene.picture,status=>{if(!workshopStatus)localize($('output[role]'),msg(status))})
  for(const key of [...Object.keys(s.materials||{}),...catalogueIds]){
    const d=lookup(key,s)
    if(d)option('base',key,d.name+' · '+(d.by||d.group))
  }
  const patterns={plain:'Plain',stripes:'Stripes',checks:'Checks',dots:'Dots',rings:'Rings',twill:'Twill'}
  for(const [value,label] of Object.entries(patterns))option('pattern',value,msg(label))
  const treatments={none:'None',polish:'Polish',sand:'Sand',glaze:'Glaze',lacquer:'Lacquer',dye:'Dye',burn:'Burn',rust:'Rust',alloy:'Alloy'}
  for(const [value,label] of Object.entries(treatments))option('treat',value,msg(label))
  for(const name of Object.keys(s.people||{}))if(name!=='You')option('to',name)
  const sliders={metal:['Metal',0,1],rough:['Roughness',0,1],clear:['Transparency',0,1],coat:['Coat',0,1],glow:['Glow',0,8],bumps:['Bumps',0,3],grain:['Grain',-180,180],scale:['Scale',.025,6]}
  for(const [k,[label,lo,hi]] of Object.entries(sliders)){
    const row=document.createElement('label')
    const title=document.createElement('span'),range=document.createElement('input'),output=document.createElement('output')
    localize(title,msg(label));range.type='range';range.name=k;range.min=lo;range.max=hi;range.step=k==='grain'?1:.005
    row.append(title,range,output);$('[data-sliders]').append(row)
  }
  const tile=$('[data-tile]'),pen=tile.getContext('2d')
  function paintGrid(rows){
    for(let y=0;y<16;y++)for(let x=0;x<16;x++){
      const row=rows?.[Math.floor(y*rows.length/16)]
      pen.fillStyle=row&&'1#'.includes(row[Math.floor(x*row.length/16)])?field('ink').value:field('color').value
      pen.fillRect(x*15,y*15,14,14)
    }
  }
  let ink=null
  function mark(e){
    const b=tile.getBoundingClientRect()
    const x=Math.floor((e.clientX-b.left)*16/b.width),y=Math.floor((e.clientY-b.top)*16/b.height)
    if(x<0||y<0||x>=16||y>=16||!draft)return
    const source=draft.drawing
    const rows=Array.from({length:16},(_,j)=>{
      const r=source?.[Math.floor(j*source.length/16)]
      return Array.from({length:16},(_,i)=>r&&'1#'.includes(r[Math.floor(i*r.length/16)])?'#':'.')
    })
    if(ink===null)ink=rows[y][x]==='#'?'.':'#'
    rows[y][x]=ink
    const extra=JSON.parse(field('extra').value||'{}')
    extra.drawing=draft.drawing=rows.map(row=>row.join(''))
    field('extra').value=JSON.stringify(extra)
    paintGrid(extra.drawing);revise()
  }
  tile.onpointerdown=e=>{if(e.pointerId!=null)tile.setPointerCapture(e.pointerId);mark(e)}
  tile.onpointermove=e=>{if(tile.hasPointerCapture(e.pointerId))mark(e)}
  tile.onlostpointercapture=()=>{ink=null}
  $('[data-reset]').onclick=()=>{
    if(!draft)return
    const extra=JSON.parse(field('extra').value||'{}')
    delete extra.drawing
    field('extra').value=Object.keys(extra).length?JSON.stringify(extra):''
    revise()
  }
  let frame=0,draft,pending,workshopStatus=false,revision=s.materialRev
  dialog.sync=()=>{
    s=app.room.s
    if(!pending||revision===s.materialRev)return
    revision=s.materialRev
    const d=lookup(pending,s)
    if(d?.by!=='You')return
    if(!Array.from(field('base').options).some(o=>o.value===d.id))option('base',d.id,d.name+' · You')
    field('base').value=d.id
    pending=null;localize($('output[role]'),msg('Saved to the shared library'))
    load()
  }
  function draw(){
    frame=0;draft=null;view.cancel()
    try{
      const spec={base:field('base').value,color:field('color').value,pattern:field('pattern').value,ink:field('ink').value}
      for(const k in sliders){
        spec[k]=Number(field(k).value)
        field(k).nextElementSibling.textContent=String(spec[k])
      }
      if(field('treat').value!=='none')Object.assign(spec,{treat:field('treat').value,other:field('other').value,amount:Number(field('amount').value)})
      const extra=JSON.parse(field('extra').value||'{}')
      for(const k of ['pattern','drawing','layers','iris','sheen','scatter','brush','wear'])if(Object.hasOwn(extra,k))spec[k]=extra[k]
      const d=makeRecipe(s,spec)
      paintGrid(d.drawing);view.draw(d)
      draft=spec
      $('[data-details]').textContent=describe(d)
    }catch(e){clearMessage($('output[role]'));$('output[role]').textContent=e.message}
    $('[data-save]').disabled=!draft||!field('name').value.trim()
    $('[data-sample]').disabled=!draft
  }
  function schedule(){if(!frame&&dialog.open)frame=requestAnimationFrame(draw)}
  function revise(){workshopStatus=false;view.cancel();schedule()}
  function load(previewSpec){
    const d=previewSpec?.texture?previewSpec:lookup(field('base').value,s)
    field('name').value=d.by==='You'?d.name:''
    field('color').value=d.color
    for(const k in sliders)field(k).value=d[k]??0
    field('ink').value=d.ink||'#e8c790'
    field('pattern').value=d.pattern||'plain'
    const extra={}
    if(!field('pattern').value){field('pattern').value='plain';if(!d.drawing)extra.pattern=d.pattern}
    if(d.drawing)extra.drawing=d.drawing
    if(d.layers)extra.layers=d.layers
    field('extra').value=Object.keys(extra).length?JSON.stringify(extra):''
    field('treat').value='none'
    $('[data-give]').disabled=d.by!=='You'||!field('to').value
    schedule()
  }
  function send(action){
    if(frame){cancelAnimationFrame(frame);draw()}
    if(!draft)return
    const cmd=action==='give'?{action,name:field('base').value,to:field('to').value}:{...draft,action}
    if(action==='save')pending=cmd.name=field('name').value
    workshopStatus=true
    localize($('output[role]'),msg('Sent to the workshop'))
    app.room.send('material',cmd);dialog.sync()
  }
  $('[data-tap]').onclick=()=>app.room.send('material',{action:'tap',name:field('base').value})
  for(const a of ['sample','save','give'])$('[data-'+a+']').onclick=()=>send(a)
  $('[data-use]').onclick=()=>{
    const block=sampleBlock(kinds,app.room.s,field('base').value)
    if(block){app.brush.block=block;app.brush.data=0;app.arm({kind:'build'});dialog.close()}
  }
  field('base').onchange=load
  dialog.oninput=revise
  dialog.onkeydown=e=>e.stopPropagation()
  $('[data-close]').onclick=()=>dialog.close()
  dialog.onclose=()=>{cancelAnimationFrame(frame);view.dispose();dialog.remove()}
  field('base').value=lookup(id,s)?.id||'oak'
  const rack=s.materialSample?.recipe
  const unsaved=rack?.id===id&&!lookup(id,s)
  if(unsaved)field('base').value=rack.base
  dialog.showModal();load(unsaved?rack:null)
  loadMaterials().then(schedule).catch(e=>{clearMessage($('output[role]'));$('output[role]').textContent=e.message})
  return dialog
}
