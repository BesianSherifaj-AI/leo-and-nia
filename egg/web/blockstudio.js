import {msg} from './lang.js'
import {h,button,group,note,row,cap,text} from './ui.js'
import {palette,kinds,dirNames} from './grid.js'
import {blockForms} from './blockcatalog.js'
import {searchBlocks} from './kits.js'
import {blockLabel,checkBlock} from './blockkit.js'
import viewer,{thumbnail} from './apps/blocks.js'

function input(title,value='',type='text',other={}){
  return h('input',{type,value,placeholder:title,title,'aria-label':title,...other})
}
const pick=(title,list)=>h('select',{title,'aria-label':title},list.map(k=>h('option',{value:k},msg(cap(k)))))
const field=(title,node)=>h('label.field',null,h('span',null,title),node)
const fold=(title,...nodes)=>h('details',null,h('summary',null,title),...nodes)
export function studioBlocks(c,app,dataFor){
  const state=()=>app.room.s,send=cmd=>app.room.send('blockKit',cmd),brush=app.brush
  const search=input(msg('Search blocks'),'','search'),family=pick(msg('Family'),['all','saved',...new Set(palette.map(k=>kinds[k].family))])
  const list=h('div.palette',{style:{'max-height':'344px','grid-auto-rows':'84px','grid-template-columns':'repeat(auto-fill,minmax(75px,1fr))',overflow:'auto'}}),count=note(),tiles=new Map()
  const printName=input(msg('Object, drawing or block name')),copies=input(msg('Copies'),1,'number',{min:1,max:64}),span=input(msg('Size in metres'),'','number',{min:.08,max:.62,step:.01,placeholder:msg('Auto')})
  const source=pick(msg('Source'),['auto','block','part','solid','assembly','gadget','drawing','build'])
  let stamp,selected,drawn=false,frame=0,todo=[],next=0
  function paint(){
    frame=0
    if(!list.isConnected)return
    const start=performance.now()
    while(next<todo.length&&performance.now()-start<3){
      const [canvas,d]=todo[next++]
      canvas.getContext('2d').drawImage(thumbnail(d),0,0)
    }
    queuePaint()
  }
  function queuePaint(){if(!frame&&next<todo.length&&list.isConnected)frame=requestAnimationFrame(paint)}
  c.onOpen?.(queuePaint)
  c.onClose?.(()=>{if(frame){cancelAnimationFrame(frame);frame=0}})
  function render(){
    tiles.clear()
    const keys=searchBlocks(state(),search.value,family.value)
    drawn=true;todo=[];next=0
    list.replaceChildren(...keys.map(k=>{
      const d=kinds[k],title=blockLabel(k),b=button('',()=>{
        brush.block=k;brush.data=dataFor[k]?.[3]??0;printName.value=title;source.value='block';app.arm({kind:'build'})
      },'',{title:d.by?msg('{name} by {person}',{name:title,person:d.by}):d.about||title,'aria-pressed':brush.block===k})
      const canvas=h('canvas',{width:96,height:96,style:{width:'42px',height:'42px',display:'block',margin:'auto'}})
      b.style.whiteSpace='normal';b.style.overflowWrap='anywhere'
      b.append(canvas,d.version?'v'+d.version+' · '+cap(d.name):cap(title));tiles.set(k,b);todo.push([canvas,d]);return b
    }))
    text(count,keys.length?msg('{count} kinds · Select to build or print',{count:keys.length}):msg('No matches. Try a family or a shorter name.'))
    queuePaint()
  }
  search.oninput=family.onchange=render
  const stock=note(),queue=h('div'),take=button(msg('Take tray to chest'),()=>send({op:'take',id:state().fabrication?.tray?.id}))
  const print=button(msg('Print'),()=>send({op:'print',name:printName.value,kind:source.value==='auto'?undefined:source.value,count:Number(copies.value),size:span.value?+span.value:undefined}),'main')
  let jobs
  c.bind(()=>{
    const s=state(),m=s.fabrication
    if(stamp!==s.types||!drawn){stamp=s.types;render()}
    if(selected!==brush.block){
      tiles.get(selected)?.setAttribute('aria-pressed','false');selected=brush.block;tiles.get(selected)?.setAttribute('aria-pressed','true')
    }
    if(!m)return
    text(stock,msg('Spools {spools} · Reserve {reserve} · Tray {tray}',{spools:m.spools.join(' + '),reserve:m.reserve,tray:m.tray?msg('{count} × {name}',{count:m.tray.count,name:m.tray.name}):msg('empty')}))
    take.disabled=!m.tray
    const key=m.queue.map(j=>[j.id,j.paused,Math.ceil(j.remaining)]).join()
    if(jobs===key)return
    jobs=key
    queue.replaceChildren(...m.queue.map(j=>h('div',null,note(j.paused?msg('#{id} · {person} · {count} × {name} · {seconds} s · paused',{id:j.id,person:j.by,count:j.count,name:j.name,seconds:Math.ceil(j.remaining)}):msg('#{id} · {person} · {count} × {name} · {seconds} s',{id:j.id,person:j.by,count:j.count,name:j.name,seconds:Math.ceil(j.remaining)})),
      h('progress',{max:1,value:j.progress,style:{width:'100%'}}),row(button(j.paused?msg('Resume'):msg('Pause'),()=>send({op:j.paused?'resume':'pause',id:j.id})),button(msg('Cancel'),()=>send({op:'cancel',id:j.id}))))))
  })
  const design=designer(state,()=>kinds[brush.block],cmd=>{send(cmd);printName.value=cmd.name;source.value='block'})
  return [group(msg('Block library'),row(search,family),count,list),design,
    group(msg('Fabricator'),stock,printName,row(source,field(msg('Copies'),copies),field(msg('Metres'),span)),row(print,button(msg('Refill'),()=>send({op:'refill'})),take),queue)]
}
function designer(state,selected,publish){
  const name=input(msg('New block name'),'','text',{id:'new-block-name'}),form=pick(msg('Form'),blockForms)
  form.id='block-form'
  const material=pick(msg('Material'),palette.filter(k=>kinds[k].form==='cube'&&!kinds[k].part&&!kinds[k].use&&!kinds[k].plant&&!kinds[k].climb))
  const color=input(msg('Colour'),'#bc9263','color'),rule=input(msg('Reaction e.g. when stepped on: glow 2 s')),glow=input(msg('Glow colour, optional')),side=pick(msg('Paint side'),dirNames)
  const finish=pick(msg('Side finish'),['inherit',...palette.filter(k=>kinds[k].form==='cube'&&!kinds[k].part&&!kinds[k].plant&&!kinds[k].climb&&!kinds[k].use)])
  const ink=input(msg('Ink'),'#fff3ca','color'),picture=h('textarea',{rows:3,placeholder:msg('Letter grid, SVG path or saved title'),'aria-label':msg('Surface picture')})
  const mode=pick(msg('Picture'),['letter grid','svg','drawing']),faces={},advanced=h('textarea',{rows:3,placeholder:'{"weight":2, "warm":true, "sound":"note 8"}','aria-label':msg('Additional design fields')})
  const canvas=h('canvas',{width:800,height:480,style:{width:'100%',height:'auto','border-radius':'8px',cursor:'pointer'}}),status=note()
  const bits=Array(512).fill('1'),layer=input(msg('Carving layer'),1,'range',{min:1,max:8,step:1}),layerName=h('span'),cells=h('div',{style:{display:'grid','grid-template-columns':'repeat(8, 1fr)',gap:'3px'}})
  const cutter=h('div',null,row(layerName,layer),cells),layerIndex=()=>64*(Number(layer.value)-1)
  let turn=0,timer
  material.value='oak plank'
  function carve(){
    text(layerName,msg('Layer {current} of {total}',{current:layer.value,total:8}))
    cells.replaceChildren(...Array.from({length:64},(_,i)=>{
      const j=layerIndex()+i,b=button('',()=>{bits[j]=bits[j]==='1'?'0':'1';carve();preview()},'',{'aria-label':msg('Voxel {number}',{number:j}),'aria-pressed':bits[j]==='1'})
      b.style.cssText='padding:0;aspect-ratio:1;background:'+(bits[j]==='1'?color.value:'#26343b');return b
    }))
  }
  function draft(){
    const extra=JSON.parse(advanced.value||'{}')
    return {...extra,name:name.value||'Untitled',form:form.value,material:material.value,color:color.value,
      faces:{...extra.faces,...faces},...(rule.value?{rules:[rule.value]}:{}),...(glow.value?{glow:glow.value}:{}),
      ...(form.value==='carved'?{voxels:bits.join('')}:{})}
  }
  function preview(){
    cutter.hidden=form.value!=='carved'
    try{
      const type=checkBlock(state(),draft())
      viewer.draw(canvas.getContext('2d'),{w:800,h:480},{type,turn})
      text(status,msg('{price} units per block · Click the preview to rotate.',{price:type.price}))
    }catch(e){text(status,e.message)}
  }
  function paint(){
    const body=picture.value.trim()
    if(!body&&finish.value==='inherit')delete faces[side.value]
    else faces[side.value]={...(finish.value!=='inherit'?{material:finish.value}:{}),...(!body?{}:mode.value==='letter grid'?{grid:body,ink:ink.value}:mode.value==='svg'?{svg:body}:{drawing:body})}
    preview()
  }
  function save(){
    try{
      const d=draft();if(!name.value.trim())throw Error(msg('Choose a name to save.'))
      if(d.form!=='custom'&&!Object.values(d.faces).some(f=>f.drawing))checkBlock(state(),d)
      publish({...d,op:'design'})
    }catch(e){text(status,e.message)}
  }
  function editSelected(){
    const d=selected()
    if(!d?.version){text(status,msg('Choose a saved block in the library first.'));return}
    name.value=d.name;form.value=d.form;material.value=d.material;color.value=d.color
    for(const key in faces)delete faces[key]
    const surface=f=>{
      const data={material:f.material,color:f.color}
      if(f.rows)Object.assign(data,{grid:f.rows,colors:f.colors})
      if(f.drawing!=null)data.drawing=f.drawing
      if(f.paths)data.svg=f.paths.map(({type,...props})=>'<'+type+' '+Object.entries(props).map(([k,v])=>k+'="'+(v??'none')+'"').join(' ')+'/>').join('')
      return data
    }
    for(const [key,f] of Object.entries(d.faces))faces[key]=surface(f)
    if(d.voxels)bits.splice(0,512,...d.voxels)
    const noise=a=>a[0]==='note'?a.join(' '):a[0]
    const rules=d.rules.map(r=>'when '+r.when+': '+(r.seconds?'glow '+r.seconds+' s':r.bounce?'bounce':noise(r.sound)))
    rule.value=rules.length===1?rules[0]:''
    glow.value=d.litColor||''
    advanced.value=JSON.stringify({...surface(d.base),ref:d.ref,weight:d.weight,hardness:d.hardness,soft:d.soft,warm:d.warm,smell:d.smell,
      slippery:d.slick,bouncy:d.bouncy,opacity:d.clear,sound:d.sound?noise(d.sound):undefined,rules:rules.length>1?rules:undefined,chip:d.chip||undefined},null,2)
    carve();preview()
  }
  canvas.onclick=()=>{turn=(turn+1)%4;preview()}
  layer.oninput=carve
  material.onchange=()=>{color.value=kinds[material.value].color;preview()}
  for(const node of [name,form,color,rule,glow,advanced])node.oninput=()=>{clearTimeout(timer);timer=setTimeout(preview,120)}
  carve();preview()
  return group(msg('Design a block'),row(name,button(msg('Edit selected'),editSelected)),row(form,material,color),canvas,status,cutter,
    fold(msg('Paint a side'),row(side,finish),row(mode,ink),picture,note(msg('Use equal rows up to 32 × 32. Dots leave the base visible. Apply an empty picture to reset the side.')),button(msg('Apply to side'),paint)),
    fold(msg('Reactions and properties'),rule,glow,note(msg('Optional JSON fields include hardness, soft, slippery, bouncy, smell, opacity, chip, faces and workshop solid ref.')),advanced),
    row(button(msg('Save version'),save,'main'),button(msg('Preview on desk'),()=>{try{publish({...draft(),op:'preview'})}catch(e){text(status,e.message)}})))
}
