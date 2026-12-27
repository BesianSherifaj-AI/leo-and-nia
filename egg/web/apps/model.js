import {proof,width as W,height as H} from '../modellerPreview.js'
import {camera} from '../modellerRender.js'
import {sub} from '../modellerMesh.js'
import {exportGLB,exportSTL,importModel} from '../modellerIO.js'
const tools=['Code','Draw','Push','Pull','Pinch','Smooth','Measure','Undo','Redo','Save','Library','Print','Import','GLB','STL']
const names=['Orbit','Front','Right','Top'],accent='#83e3c9',muted='#abc0cc'
const x0=i=>24+i%2*(W+14),y0=i=>89+Math.floor(i/2)*(H+14)
const commands=new Set(['Push','Pull','Pinch','Smooth'])
let mode='Orbit',gesture,point,measurement='',selection=0,radius=.12
function draw(g,area,doc,ui){
  const {text,panel}=ui,m=doc.model,task=proof(doc)
  if(task&&!task.frames&&!task.error&&task.listener!==doc.invalidate){
    task.listener=doc.invalidate;task.done.then(()=>doc.invalidate?.())
  }
  for(const [i,label] of tools.entries()){
    const selected=label===mode
    panel(24+i*125,16,115,55,selected?accent:'#213749',10)
    text(label,81+i*125,53,23,selected?'#102031':label==='Print'?accent:'#e1ebf0',{align:'center',weight:600})
  }
  for(let i=0;i<4;i++){
    const x=x0(i),y=y0(i),frame=task?.frames?.[i]
    panel(x,y,W,H,'#1a2b3a',9)
    if(frame)g.drawImage(frame.canvas,x,y)
    else text(task?.error||(m?'Rendering…':i?'':'Choose Code, Draw or Import to begin'),x+W/2,y+H/2,27,muted,{align:'center',max:W-36})
    panel(x+10,y+10,93,34,'#17272edb',7)
    text(names[i],x+57,y+35,20,'#ffffff',{align:'center'})
  }
  if(gesture?.points?.length){
    const scale=m?camera(m,W,H,{az:0,el:0}).scale:14
    g.beginPath()
    for(const [a,b] of gesture.points)g.lineTo(x0(1)+W/2+(a-(m?.box.center[0]||0))*scale,y0(1)+H/2-(b-(m?.box.center[1]||0))*scale)
    g.strokeStyle='#087965';g.lineWidth=4;g.stroke();g.closePath();g.fillStyle='#54dabc4a';g.fill()
  }
  const x=1434
  panel(x-10,89,474,742,'#182a39',12)
  text(doc.name||'Untitled',x+12,138,33,'#f2f6f8',{weight:650,max:418})
  text((doc.base||'Draft')+'   /   '+(doc.undo||0)+' edits   /   '+(doc.by||''),x+12,173,22,muted,{max:420})
  if(m){
    text(m.box.size.map(v=>+v.toPrecision(4)).join(' × ')+' cm',x+12,230,30,accent,{max:424})
    const lines=[m.triangles.toLocaleString()+' triangles   ·   '+m.holes+' through holes',
      '~'+(+m.kg.toPrecision(3))+' kg   ·   '+Math.round(m.volume)+' cm³',
      (m.mm==null?'Unknown':m.mm+' mm')+' sampled wall',m.pct+'% overhang   ·   '+Math.ceil(m.support)+' cm³ supports']
    lines.forEach((l,i)=>text(l,x+12,275+i*37,23,i===2&&m.mm<1.2?'#ffb060':'#cfdee5',{max:425}))
    selection=Math.min(selection,m.parts.length-1)
    const start=Math.floor(selection/7)*7
    const hint=m.parts.length>7?'   '+(start+1)+'–'+Math.min(start+7,m.parts.length)+' of '+m.parts.length+'   ·   Scroll for more':'   /   '+m.parts.length
    text('LAYERS'+hint,x+12,456,22,accent,{weight:600,max:420})
    m.parts.slice(start,start+7).forEach((p,i)=>{
      const y=477+i*47
      if(start+i===selection)panel(x,y,444,43,'#2b4757',7)
      panel(x+9,y+9,24,24,p.finish.color,5)
      text((start+i+1)+'  '+p.name,x+48,y+29,22,'#e7eff4',{max:217})
      text(p.material,x+429,y+29,20,muted,{align:'right',max:140})
    })
  }else{
    text('Start with a closed outline.',x+12,265,26,accent)
    text('Drag in Front, then enter depth.',x+12,308,23,muted)
    text('All dimensions use centimetres.',x+12,350,23,muted)
  }
  text(measurement||doc.notice||'Orbit by dragging the first view. Wheel to zoom.',26,875,25,'#eef5fa',{max:1860})
  text(commands.has(mode)?mode+' brush  ·  Wheel adjusts radius '+Math.round(radius*100)+'%  ·  Click the surface.':mode==='Draw'?'Draw a closed outline in Front. Release to extrude.':mode==='Measure'?'Pick two surface points to measure their distance.':'Drag to orbit    /    Wheel to zoom    /    Click a layer to edit    /    Esc returns to orbit',26,914,23,muted,{max:1870})
}
function dialog(title,value,apply){
  const d=document.createElement('dialog'),label=document.createElement('strong'),field=document.createElement('textarea')
  d.style.cssText='width:min(760px,86vw);border:1px solid #496270;border-radius:12px;background:#142635;color:white;padding:24px;font:18px Segoe UI'
  label.textContent=title;field.value=value;field.spellcheck=false
  field.style.cssText='display:block;width:100%;height:42vh;margin:18px 0;background:#0d1b25;color:#b2f4db;padding:12px;box-sizing:border-box;font:16px/1.5 Consolas,monospace'
  d.append(label,field)
  for(const name of ['Apply','Cancel']){
    const b=document.createElement('button');b.textContent=name;b.style.cssText='padding:8px 24px;margin-right:12px'
    b.onclick=()=>{if(name==='Apply')apply(field.value);d.close()};d.append(b)
  }
  d.onclose=()=>d.remove();document.body.append(d);d.showModal();field.focus()
}
function download(doc,ext){
  if(!doc.model)return
  const file=ext==='GLB'?exportGLB(doc.model):exportSTL(doc.model)
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([file]));a.download=doc.name+'.'+ext.toLowerCase()
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
function importFile(send){
  const input=document.createElement('input');input.type='file';input.accept='.glb,.stl,image/png,image/jpeg,image/webp'
  input.onchange=async()=>{
    try{
      const f=input.files[0]
      if(!f||f.size>4000000)throw Error('Choose a file below 4 MB.')
      if(f.type.startsWith('image/')){
        const image=await createImageBitmap(f,{resizeWidth:46,resizeHeight:46})
        const c=new OffscreenCanvas(46,46),g=c.getContext('2d');g.drawImage(image,0,0);image.close()
        const pixels=g.getImageData(0,0,46,46).data
        const heights=Array.from({length:46},(_,j)=>Array.from({length:46},(_,i)=>{
          const k=(46*j+i)*4
          return +((pixels[k]*.21+pixels[k+1]*.72+pixels[k+2]*.07)*pixels[k+3]/65025).toFixed(2)
        }))
        send({op:'build',source:'relief('+JSON.stringify(heights)+', 16, 16, 1)',clearStrokes:true});return
      }
      send({op:'import',parts:importModel(await f.arrayBuffer()),name:f.name.replace(/\.[^.]+$/,'')})
    }catch(e){window.alert(e.message)}
  }
  input.click()
}
function tool(label,doc,send){
  gesture=point=null;measurement=''
  if(!label)return
  if(commands.has(label)||label==='Draw'||label==='Measure'){mode=mode===label?'Orbit':label;doc.invalidate?.();return}
  mode='Orbit'
  if(label==='Code')dialog('Model Python  ·  cm  /  Y up  /  show(shape, name, material)',doc.failedSource??doc.source??'',source=>send({op:'build',source}))
  if(label==='Import')importFile(send)
  if(label==='GLB'||label==='STL')download(doc,label)
  if(label==='Undo'||label==='Redo')send({op:label.toLowerCase()})
  if(label==='Save'){
    const name=window.prompt('Save a public version as',doc.name)
    if(name)send({op:'save',name})
  }
  if(label==='Print'){
    const cm=window.prompt('Longest side in cm. Save first. Over 40 cm uses the flying printer.',doc.model?.box.span.toFixed(2))
    if(!cm)return
    const pos=+cm>40?window.prompt('Site x z in metres on open land'):''
    if(pos===null)return
    const [x,z]=pos.trim().split(/\s+/).map(Number)
    send({op:'print',size:+cm/100,x,z})
  }
  if(label==='Library'){
    const entries=doc.library||[]
    dialog('Enter load, combine, unpack or stamp and ID, give and name, or new.',
      'load '+(entries.at(-1)?.ref||'')+'\n\n'+entries.map(a=>[a.ref,a.name,a.by,a.parent?'from '+a.parent:''].join('  ')).join('\n'),v=>{
        const [op,ref]=v.split('\n')[0].trim().split(/\s+/)
        if(['load','combine','unpack','give','stamp','new'].includes(op))send({op,ref:op==='give'?doc.base:ref,to:ref})
      })
  }
}
const view=doc=>({az:30,el:18,zoom:1,...doc.view})
function hit(e,doc){
  const i=(e.x>=x0(1)?1:0)+(e.y>=y0(2)?2:0),x=Math.floor(e.x-x0(i)),y=Math.floor(e.y-y0(i))
  if(x<0||y<0||x>=W||y>=H)return
  const frame=proof(doc)?.frames?.[i],k=y*W+x
  if(!frame?.ids[k])return
  return {at:camera(doc.model,W,H,frame.view).at(x,y,frame.depth[k]),part:frame.ids[k]-1}
}
function pointer(e,doc,dispatch){
  const send=cmd=>dispatch('modelEdit',{...cmd,rev:doc.rev})
  if(e.type==='pointerdown'){
    if(doc.by&&doc.by!=='You')return dispatch('modelEdit',{op:'open'})
    if(e.y<80)return tool(tools[Math.floor((e.x-24)/125)],doc,send)
    if(e.x>1420&&e.y>475&&e.y<809&&doc.model){
      selection=Math.min(doc.model.parts.length-1,Math.floor(selection/7)*7+Math.floor((e.y-475)/47))
      const layer=doc.model.parts[selection]
      dialog('Edit layer '+(selection+1)+'  /  Name, material, then XYZ shift in cm on separate lines',
        [layer.name,layer.material,'0 0 0'].join('\n'),value=>{
          const [label,material,delta='0 0 0']=value.split('\n')
          send({op:'layer',index:selection,label,material,move:delta.trim().split(/\s+/).map(Number)})
        })
      doc.invalidate?.();return
    }
    if(mode==='Draw'&&e.x>=x0(1)&&e.x<x0(1)+W&&e.y>=y0(1)&&e.y<y0(1)+H)gesture={points:[]}
    else if(mode==='Orbit'&&e.x<x0(1)&&e.y<y0(2))gesture={x:e.x,y:e.y}
    else if(mode==='Measure'||commands.has(mode)){
      const pick=hit(e,doc)
      if(!pick)return
      if(mode==='Measure'){
        measurement=point?Math.hypot(...sub(pick.at,point)).toFixed(3)+' cm':'First point  '+pick.at.map(v=>v.toFixed(2)).join(', ')+' cm'
        point=point?null:pick.at;doc.invalidate?.()
      }else send({op:'brush',mode:mode.toLowerCase(),...pick,r:doc.model.box.span*radius,power:.47})
    }
  }
  if(gesture?.points&&e.type!=='pointerup'){
    const p=gesture.points,scale=doc.model?camera(doc.model,W,H,{az:0,el:0}).scale:14
    const xy=[+((e.x-x0(1)-W/2)/scale+(doc.model?.box.center[0]||0)).toFixed(3),+((y0(1)+H/2-e.y)/scale+(doc.model?.box.center[1]||0)).toFixed(3)]
    if(p.length<128&&(!p.length||Math.hypot(...sub(xy,p.at(-1)))*scale>6)){p.push(xy);doc.invalidate?.()}
  }
  if(e.type==='pointerup'&&gesture){
    const v=view(doc),a=gesture;gesture=null
    if(a.points){
      const depth=window.prompt('Extrude depth in cm','2')
      if(depth)send({op:'draw',points:a.points,depth:+depth})
    }else send({op:'view',...v,az:(v.az+(e.x-a.x)*.4)%360,el:Math.max(-90,Math.min(90,v.el+(e.y-a.y)*.35))})
  }
}
export default {id:'model',title:'Model',icon:'⬡',draw,host:{pointer,
  wheel(e,doc,send){
    const factor=e.deltaY<0?1.16:1/1.16
    if(commands.has(mode)){radius=Math.max(.01,Math.min(.75,radius*factor));doc.invalidate?.();return}
    if(e.x>1420){selection=Math.max(0,Math.min((doc.model?.parts.length||1)-1,selection+Math.sign(e.deltaY)*7));doc.invalidate?.();return}
    const v=view(doc)
    send('modelEdit',{op:'view',...v,zoom:Math.min(8,Math.max(.25,v.zoom*factor))})
  },
  key(e,doc,send){
    if(e.type!=='keydown')return
    if(e.key==='Escape'){mode='Orbit';gesture=point=null;measurement='';doc.invalidate?.()}
    if(e.key==='z'&&e.ctrlKey)send('modelEdit',{op:'undo'})
  }
}}
