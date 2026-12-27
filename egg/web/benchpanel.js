import {msg} from './lang.js'
// The host sends the same versioned edits as a resident at the desk. The only
// local state is unfinished input. Geometry and readings come from the worker.
import {h,group,field,note,row,text} from './ui.js'
import {settings} from './machineKit.js'
import {parts,partSpec,isMachine} from './circuits.js'
import {drawWork} from './workview.js'

const stack=(...children)=>h('div',{style:{display:'grid',gap:'8px','min-width':'0'}},...children)
const input=(name,value='',placeholder='')=>h('input',{'aria-label':name,value,placeholder})
const options=(el,items)=>{
  const prev=el.value
  el.replaceChildren(...items.map(t=>h('option',{value:t[0]},t[1])))
  if(items.some(t=>t[0]===prev))el.value=prev
}
const optionLabels={
  table:msg('table'),hand:msg('hand'),big:msg('big'),ride:msg('ride'),four:msg('four'),orbit:msg('orbit'),
  front:msg('front'),right:msg('right'),back:msg('back'),left:msg('left'),exploded:msg('exploded'),section:msg('section'),pins:msg('pins'),
  box:msg('box'),ball:msg('ball'),use:msg('use'),join:msg('join'),cut:msg('cut'),round:msg('round'),turn:msg('turn'),pull:msg('pull'),
  medium:msg('medium'),small:msg('small'),large:msg('large'),custom:msg('custom'),limits:msg('limits'),parts:msg('parts'),code:msg('code'),
  design:msg('design'),links:msg('links'),library:msg('library'),devices:msg('devices'),files:msg('files'),imports:msg('imports')
}
const select=(name,items=[])=>{
  const el=h('select',{'aria-label':name})
  options(el,items.map(v=>[v,optionLabels[v]||v]))
  return el
}
const fold=(title,...kids)=>h('details',null,h('summary',{style:{cursor:'pointer',padding:'6px 0'}},title),stack(...kids))
const triple=el=>{
  const v=el.value.trim().split(/[,\s]+/).map(Number)
  if(v.length!==3||!v.every(Number.isFinite))throw Error(msg('{field} needs three numbers.',{field:el.getAttribute('aria-label')}))
  return v
}
const fmt=v=>typeof v==='number'?String(Math.round(v*1000)/1000):String(v)

export function editor(c,room){
  const status=h('p.note',{role:'status',style:{'white-space':'pre-wrap','overflow-wrap':'anywhere'}})
  const send=(...ops)=>room.send('workshop',{rev:room.h.work?.rev??0,ops})
  const action=(title,run,cls='')=>h('button'+cls,{type:'button','data-en-label':title.english,onclick:()=>{
    try{run()}catch(e){text(status,e.message)}
  }},title)
  const name=input(msg('Design name'),'',msg('Name your design')),size=select(msg('Assembly size'),['table','hand','big','ride'])
  const start=kind=>send({op:'new',kind,name:name.value.trim()||'Untitled',size:size.value})
  const canvas=h('canvas',{width:960,height:600,'aria-label':msg('Workshop preview'),tabindex:0,
    title:msg('Enlarge preview'),style:{width:'100%',height:'auto',cursor:'zoom-in','border-radius':'8px'}})
  canvas.onclick=()=>canvas.requestFullscreen?.().catch(e=>{text(status,e.message)})
  canvas.onkeydown=e=>{if(e.key==='Enter')canvas.click()}
  const mode=select(msg('View'),['four','orbit','front','right','back','left','exploded','section','pins'])
  const look=()=>send({op:'look',mode:mode.value,focus:focus.value})
  const focus=select(msg('Focus'))
  mode.onchange=focus.onchange=look
  const shape=select(msg('Shape'),['box','ball','use','join','cut','round','turn','pull'])
  const part=select(msg('Part type'),Object.keys(parts)),ref=select(msg('Library shape'))
  const id=input(msg('New ID'),'',msg('Automatic ID')),at=input(msg('Position'),'0, 0, 0'),rot=input(msg('Rotation'),'0, 0, 0')
  const dims=input(msg('Dimensions'),'0.1, 0.1, 0.1'),scale=select(msg('Part size'),['medium','small','large','custom'])
  const a=select(msg('First shape')),b=select(msg('Second shape')),r=input(msg('Radius'),'0.01'),angle=input(msg('Turn angle'),'360')
  const profile=input(msg('Profile'),'','[[x,y], …]'),path=input(msg('Path'),'','[[x,y,z], …]')
  const first=select(msg('First plug')),second=select(msg('Second plug'))
  const link=op=>send({op,a:first.value,b:second.value})
  const selected=()=>focus.value.split('.')[0]
  const param=select(msg('Setting'),Object.keys(settings)),value=input(msg('Setting value'),'1')
  const items=h('div'),links=h('div'),signals=h('pre.out',{style:{'white-space':'pre-wrap','overflow-wrap':'anywhere'}})
  const save=()=>send({op:'save',name:name.value.trim()})
  const makeId=()=>{
    if(id.value.trim())return id.value.trim()
    let i=1
    while(ids.includes('p'+i))i++
    return 'p'+i
  }
  function addShape(){
    const op=shape.value,q={op,id:makeId()}
    if(['join','cut','round'].includes(op)){
      q.a=a.value
      if(op==='round')q.r=Number(r.value)
      else q.b=b.value
    }else{
      q.at=triple(at);q.rot=triple(rot)
      if(op==='turn'||op==='pull'){
        q.profile=JSON.parse(profile.value)
        if(op==='turn')q.angle=Number(angle.value)
        else q.path=JSON.parse(path.value)
      }else{
        q.size=triple(dims)
        if(op==='use')q.ref=ref.value
      }
    }
    send(q)
  }
  function addPart(){
    const q={op:'add',id:makeId(),kind:part.value,at:triple(at),rot:triple(rot),
      size:scale.value==='custom'?triple(dims):scale.value}
    if(q.kind==='custom')q.ref=ref.value
    send(q)
  }
  const lib=field(msg('Saved shape'),ref),combine=row(a,b),round=field(msg('Radius in metres'),r)
  const outline=field(msg('Profile points as pairs'),profile),route=field(msg('Path points as triples'),path),turn=field(msg('Degrees'),angle)
  const dimensions=field(msg('Width, height, depth in metres'),dims)
  const solid=stack(field(msg('Shape'),shape),combine,round,outline,turn,route)
  const machine=stack(row(field(msg('Part'),part),field(msg('Size'),scale)),action(msg('Show part details'),()=>send({op:'list',what:part.value})))
  const add=action(msg('Add shape'),addShape,'.main'),mount=action(msg('Add part'),addPart,'.main')
  const wiring=stack(h('strong',null,msg('Plugs')),row(first,second),row(action(msg('Connect'),()=>link('connect')),action(msg('Preview snap'),()=>send({op:'sheet',text:'preview '+first.value+' '+second.value})),action(msg('Snap shafts'),()=>send({op:'sheet',text:'snap '+first.value+' '+second.value})),action(msg('Disconnect'),()=>link('disconnect'))),links,
    fold(msg('Part settings'),row(param,value),action(msg('Set on selection'),()=>send({op:'set',id:selected(),key:param.value,value:Number(value.value)})),
      row(size,action(msg('Set assembly size'),()=>send({op:'size',size:size.value})))))
  const transform=fold(msg('Edit selection'),
    row(action(msg('Move'),()=>send({op:'move',id:selected(),at:triple(at)})),action(msg('Rotate'),()=>send({op:'rotate',id:selected(),rot:triple(rot)}))),
    row(action(msg('Resize'),()=>send({op:'resize',id:selected(),size:triple(dims)})),action(msg('Remove'),()=>send({op:'remove',id:selected()}))))
  const editing=stack(solid,machine,lib,field(msg('New ID'),id),field(msg('Position in metres · X, Y, Z'),at),field(msg('Rotation in degrees · X, Y, Z'),rot),dimensions,add,mount,transform,wiring)
  const build=action(msg('Build'),()=>send({op:'build'})),store=action(msg('Save design'),save),back=action(msg('Back to draft'),()=>send({op:'back'}))
  const inspect=select(msg('Built machine')),devices=row(inspect,action(msg('Inspect'),()=>send({op:'inspect',thing:inspect.value})))
  const file=input(msg('File name'),'',msg('Computer file')),via=input(msg('Transfer from'),'',msg('{part} or {target}',{part:'Device.part',target:'pc'})),target=input(msg('Transfer to'),'',msg('{part} or {target}',{part:'Device.part',target:'eject'}))
  const program=h('textarea.code',{rows:6,maxLength:6000,'aria-label':msg('Chip source'),placeholder:msg('Program text')})
  const extra=h('textarea.code',{rows:4,'aria-label':msg('Workshop operations'),placeholder:msg('Sheet commands separated by semicolons, or up to six JSON operations')})
  const help=select(msg('Reference'),['limits','pins','parts','code','design','links','library','devices','files','imports'])
  const repair=action(msg('Replace selected part'),()=>send({op:'replace',thing:current.thing,part:selected()}))
  let current,ids=[],last,deviceKey,lastFrame=-Infinity,previewView
  function preview(){
    if(!previewView)return
    const result=drawWork(canvas.getContext('2d'),previewView,canvas.width,canvas.height,preview)
    if(!result.ok)text(status,result.text)
  }
  function fields(){
    const asm=current?.kind==='assembly',op=shape.value
    solid.hidden=asm;machine.hidden=!asm;wiring.hidden=!asm;mount.hidden=!asm;add.hidden=asm
    lib.hidden=asm?part.value!=='custom':op!=='use'
    combine.hidden=!['join','cut','round'].includes(op);b.hidden=op==='round';round.hidden=op!=='round'
    outline.hidden=!['turn','pull'].includes(op);route.hidden=op!=='pull';turn.hidden=op!=='turn'
    dimensions.hidden=false
  }
  shape.onchange=part.onchange=fields
  function refresh(w){
    const s=current=w.screen,live=!!s?.thing,asm=s?.kind==='assembly'
    const nodes=asm?s.parts:w.solids?.draft?.data.nodes||[]
    ids=nodes.map(p=>p.id)
    const pins=asm?nodes.flatMap(p=>Object.keys(partSpec(p).ports).map(k=>p.id+'.'+k)):[]
    const names=nodes.map(p=>[p.id,p.id+' · '+(p.kind||p.op)])
    options(a,names);options(b,names)
    for(const el of [first,second])options(el,pins.map(k=>[k,k]))
    options(focus,[['',msg('All parts')],...names,...pins.map(k=>[k,k])])
    options(ref,w.library.filter(t=>t.kind==='solid').map(t=>[t.ref,t.name+' · '+t.ref]))
    if(s?.name&&document.activeElement!==name)name.value=s.name
    if(s?.mode&&[...mode.options].some(o=>o.value===s.mode))mode.value=s.mode
    focus.value=s?.focus||''
    editing.hidden=!s?.kind||live;store.hidden=!s?.kind||live;build.hidden=!asm||live
    back.hidden=repair.hidden=!live;signals.hidden=!live
    name.maxLength=40
    text(status,s?.text||msg('Start a design or open one from the shared library.'))
    items.replaceChildren(...nodes.map(p=>note(p.id+' · '+(p.kind||p.op)+(p.at?' · '+p.at.join(', ')+' m':''))))
    links.replaceChildren(...(s?.links||[]).map(l=>note(l.a+' ↔ '+l.b)))
    fields()
  }
  c.bind(()=>{
    const w=room.h.work
    if(!w)return
    const machines=(room.s.things||[]).filter(t=>isMachine(t)&&t.done===t.parts.length&&!room.s.items?.[t.id]?.hidden)
    const key=machines.map(t=>t.id).join()
    if(key!==deviceKey){
      deviceKey=key;devices.hidden=!key
      options(inspect,machines.map(t=>[t.id,t.name+' · '+t.id]))
    }
    const changed=last!==w
    if(changed){refresh(w);last=w}
    if(!changed&&(!current?.thing||performance.now()-lastFrame<100))return
    lastFrame=performance.now()
    const g=room.s.gear?.[current?.thing]||{}
    const exists=current&&(current.mode==='list'||current.profile||current.parts.length||w.solids[current.ref])
    canvas.hidden=!exists
    if(!exists)return
    const faults=[...(current.faults||[]),...(g.faults||[])]
    previewView={...current,...g,yaw:current.yaw,heading:g.yaw||0,solids:w.solids,faults}
    preview()
    if(current.thing){
      const lines=ids.map(k=>[k,...Object.entries({...g.signals?.[k],...g.readings?.[k]}).map(([pin,v])=>pin+' '+fmt(v))].join('  '))
      signals.textContent=[...faults.map(f=>f.text),...lines].join('\n')
    }
  })
  return group(msg('Workshop'),stack(field(msg('Design name'),name),row(action(msg('New solid'),()=>start('solid')),action(msg('New assembly'),()=>start('assembly'))),
    devices,canvas,row(mode,focus),status,row(action(msg('Test'),()=>send({op:'test'})),action(msg('Run stand'),()=>send({op:'stand'})),store,build),back,signals,repair,editing,
    fold(msg('Parts and shapes'),items),fold(msg('Chip program and USB'),file,program,
      action(msg('Write file'),()=>send({op:'program',file:file.value,text:program.value})),via,target,
      action(msg('Transfer'),()=>send({op:'transfer',file:file.value,via:via.value,target:target.value}))),
    fold(msg('Reference and advanced edits'),row(help,action(msg('Read'),()=>send({op:'list',what:help.value}))),extra,
      action(msg('Apply operations'),()=>{
        const text=extra.value.trim()
        if(!/^[{[]/.test(text))return send({op:'sheet',text})
        const ops=JSON.parse(text);send(...(Array.isArray(ops)?ops:[ops]))
      }))))
}
