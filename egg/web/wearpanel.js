import {localize,msg,refreshLanguage,t} from './lang.js'
// One small, on-demand photo studio for every visible garment and its close-up.
// It uses the same mesh, weave, print, cuffs and dye as the worn piece.
import * as T from './vendor/three.module.min.js'
import {h,button,group,row,field,cap,controls,note,text} from './ui.js'
import {garments,wear,previewGarment} from './wardrobe.js'
import {bodyOf} from './bodies.js'
import {floatInputs} from './picture-inputs.js'
import {hairStyles,hairColours,fixedHairLimits} from './hair-choice.js'
import {looks} from './cast.js'
const labels={top:msg('Tops'),bottom:msg('Bottoms'),full:msg('One-piece & sets'),outer:msg('Outerwear'),shoes:msg('Shoes'),socks:msg('Socks'),
  head:msg('Headwear'),neck:msg('Scarves'),eyes:msg('Eyewear'),hands:msg('Gloves'),wrist:msg('Watches'),waist:msg('Belts'),bag:msg('Bags')}
const cuts={short:msg('Short'),bob:msg('Bob'),long:msg('Long'),curly:msg('Curly'),spiky:msg('Spiky'),cap:msg('Cap'),bald:msg('Bald'),
  ponytail:msg('Ponytail'),halfup:msg('Half up'),part:msg('Part'),fade:msg('Fade'),tied:msg('Tied'),curls:msg('Curls')}
const outfits={casual:msg('Casual'),sporty:msg('Sporty'),evening:msg('Evening')}
const slot=g=>g.kinds[0]
const colour=(g,v)=>v.color||g.colours[0]
const select=(label,options)=>h('select',{'aria-label':msg(label)},options.map(([key,name])=>h('option',{value:key},name)))
const tile=(size=1)=>h('canvas',{width:250*size,height:200*size,'aria-hidden':'true',style:{display:'block',width:'100%',height:'auto','min-width':0,
  'border-radius':'6px',background:'radial-gradient(ellipse at 40% 38%, #f6f3eb, #d6d5cf)'}})
const draftOf=v=>typeof v==='string'?{color:v}:{...v}

// Bounds must ignore unused vertices, e.g. the long cuffs in a short sleeve.
// A pair of gloves has an arm span of empty space between the two hands.
export function frameGarment(mesh,kind,camera){
  const {position}=mesh.geometry.attributes,index=mesh.geometry.index
  const footwear=kind==='shoes'||kind==='socks'
  mesh.rotation.set(footwear ? .32 : .12,footwear?-.68:kind==='hands'?-.42:-.23,0)
  const box=new T.Box3(),p=new T.Vector3()
  for(let i=0;i<index.count;i++){
    p.fromBufferAttribute(position,index.getX(i))
    if(kind!=='hands'||p.x>0)box.expandByPoint(p.applyQuaternion(mesh.quaternion))
  }
  const size=box.getSize(p),w=.56*Math.max(size.x,size.y*1.25)
  box.getCenter(mesh.position).negate()
  Object.assign(camera,{left:-w,right:w,top:w*.8,bottom:-w*.8})
  camera.updateProjectionMatrix()
}
// Three's compileAsync asks for the program of a material again and again. When the studio closes
// meanwhile that program is gone, its promise never ends and no later photo would be taken.
export async function whenLinked(renderer,materials,closed){
  while(!closed()&&[...materials].some(m=>renderer.properties.get(m).currentProgram?.isReady()===false))
    await new Promise(resolve=>setTimeout(resolve,10))
}
function photoStudio(){
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.01,8)
  const key=new T.DirectionalLight(0xfff7ea,2.1),rim=new T.DirectionalLight(0xf2f8ff,1.7)
  key.position.set(-2,3,3);rim.position.set(2,1,-2);camera.position.z=3
  scene.add(new T.HemisphereLight(0xfffaff,0xc8c7c5,1.6),key,rim)
  const renderer=new T.WebGLRenderer({alpha:true,antialias:true})
  renderer.setSize(500,400,false)
  // Keep one plain fabric shader compiled while the catalogue is open.
  let fabric,closed=false
  return {
    // The first photo of a cut has a shader to build. The page stays free meanwhile.
    ready(mesh){
      floatInputs(mesh.geometry)
      return whenLinked(renderer,renderer.compile(mesh,camera,scene),()=>closed)
    },
    draw(canvas,mesh,kind){
      frameGarment(mesh,kind,camera)
      scene.add(mesh)
      renderer.render(scene,camera)
      const ctx=canvas.getContext('2d')
      ctx.clearRect(0,0,canvas.width,canvas.height)
      ctx.drawImage(renderer.domElement,0,0,canvas.width,canvas.height)
      canvas.dataset.photo='ready'
      if(!fabric&&!mesh.material.userData.print)fabric=mesh.material
    },
    release(material){if(material!==fabric)material.dispose()},
    dispose(){closed=true;fabric?.dispose();renderer.dispose();renderer.forceContextLoss()}
  }
}
const photos=new Map()
let studio,scheduled=false,users=0
async function takePhoto(){
  const item=photos.entries().next().value
  if(!item){scheduled=false;return}
  const [canvas,job]=item
  let mesh
  try{
    if(!canvas.isConnected){canvas.dataset.photo='deferred';return}
    mesh=await previewGarment(job.g.id,job.fit,job.spec)
    if(photos.get(canvas)!==job)return
    if(!canvas.isConnected){canvas.dataset.photo='deferred';return}
    const mine=studio??=photoStudio()
    await mine.ready(mesh)
    if(photos.get(canvas)!==job)return
    if(studio!==mine||!canvas.isConnected){canvas.dataset.photo='deferred';return}
    studio.draw(canvas,mesh,slot(job.g))
  }catch{
    if(photos.get(canvas)===job){
      canvas.dataset.photo='failed'
      const ctx=canvas.getContext('2d')
      ctx.clearRect(0,0,canvas.width,canvas.height)
      ctx.fillStyle='#4b5656';ctx.textAlign='center';ctx.font=canvas.width/15+'px sans-serif'
      ctx.fillText(t('Picture unavailable'),canvas.width/2,canvas.height/2)
    }
  }finally{
    if(mesh){
      mesh.removeFromParent();mesh.geometry.dispose()
      mesh.material.userData.print?.dispose()
      if(studio)studio.release(mesh.material)
      else mesh.material.dispose()
    }
    if(photos.get(canvas)===job)photos.delete(canvas)
    if(photos.size)requestAnimationFrame(takePhoto)
    else scheduled=false
  }
}
function photograph(canvas,g,fit,spec){
  canvas.dataset.photo='loading'
  photos.set(canvas,{g,fit,spec})
  if(!scheduled){scheduled=true;requestAnimationFrame(takePhoto)}
}

// The worker adds saved strokes to the requested print. Compare print IDs,
// so an acknowledgement never scans a drawing or looks like another edit.
function signature(w){
  return JSON.stringify((w?.ids||[]).map(id=>{
    const v=draftOf(w.colours?.[id])
    return [id,v.color,v.pattern,v.sleeve,v.print]
  }))
}

// This is a host edit. Resident mirror timing stays in the worker. Changing a
// legacy resident's cut must not switch their inherited body or garment fit.
export function hairPatch(who,look,patch){
  const fit=bodyOf(who,look)
  return bodyOf(who,{...look,...patch})===fit?patch:{...patch,body:fit==='nia'?'woman':'man'}
}
function hairEditor(c,room,who,live){
  const style=select('Hair style',hairStyles.map(k=>[k,cuts[k]]))
  const dye=h('input',{type:'color','aria-label':msg('Hair colour')}),roots=h('input',{type:'color','aria-label':msg('Root colour')})
  const natural=h('input',{type:'checkbox','aria-label':msg('Natural roots')})
  const title=h('summary'),message=note(),cutNote=h('p.note',{role:'status',hidden:true})
  const rootNote=h('p.note',{role:'status',hidden:true})
  const restore=who==='Leo'||who==='Nia'?button(msg('Natural colour'),()=>edit('hair',looks[who].hair),'quiet',{'data-hair':'natural'}):null
  const apply=button(msg('Apply hair'),async()=>{
    try{
      const patch=hairPatch(who,live(),changes)
      const reply=await room.send('resident','edit',who,{look:patch})
      if(reply?.ok!==false){changes={};apply.disabled=true}
      text(message,reply?.text||msg('Hair request sent.'))
    }catch(e){text(message,e.message)}
  })
  let changes={},previous
  function sync(){
    const look=live(),draft={...look,...changes}
    const key=[draft.body,draft.style,draft.hair,draft.roots,Object.keys(changes).length].join('|')
    if(key===previous)return
    previous=key
    text(title,msg('Hair · {style}',{style:cuts[draft.style||'short']||cap(draft.style)}))
    style.value=draft.style||'short'
    const fixed=fixedHairLimits(who,{...draft,style:style.value})
    cutNote.hidden=!fixed.cut
    text(cutNote,fixed.cut?msg("{name}'s own hair keeps its shape. The colour applies.",{name:who}):'')
    rootNote.hidden=!fixed.roots
    text(rootNote,fixed.roots?msg("Apply hair saves the Roots setting. {name}'s hair uses the dye from root to tip.",{name:who}):'')
    dye.value=draft.hair||hairColours.brown
    roots.value=draft.roots||dye.value
    natural.checked=!draft.roots
    apply.disabled=!Object.keys(changes).length
  }
  function edit(key,value){
    changes[key]=value
    if((live()[key]??null)===value)delete changes[key]
    text(message,'');sync()
  }
  style.onchange=()=>edit('style',style.value)
  dye.oninput=()=>edit('hair',dye.value)
  roots.oninput=()=>edit('roots',roots.value)
  natural.onchange=()=>edit('roots',natural.checked?null:roots.value)
  c.bind(sync);sync()
  return h('details.quick',null,title,h('div',{style:{display:'grid',gap:'8px',padding:'0 10px 10px'}},
    row(style,h('label.swatch',null,dye,msg('Dye')),h('label.swatch',null,roots,msg('Roots'))),cutNote,rootNote,
    h('label.row',null,natural,msg('Natural roots')),row(apply,button(msg('Reset hair'),()=>{changes={};sync();text(message,'')},'quiet'),restore),message))
}

// Keep the studio's state out of the fitting room until the host presses Apply.
export function wearPanel(c,room,who,apply=(n,ids,colours,wear)=>room.send('resident','edit',n,{look:{outfit:'casual',wear}}),open=true){
  const all=garments(),byId=new Map(all.map(g=>[g.id,g]))
  const live=()=>room.h?.cast?.[who]?.look||room.s?.cast?.[who]?.look||{}
  const drawings=()=>room.h?.album||room.s?.gallery||[]
  const rack=select('Garment type',[['',msg('All pieces')],...Object.entries(labels).filter(([k])=>all.some(g=>slot(g)===k))])
  const search=h('input',{type:'search',placeholder:msg('Find a piece'),'aria-label':msg('Find a piece')})
  const grid=h('div.wear-grid',{style:{display:'grid',gap:'6px',
    'max-height':'clamp(250px,38vh,360px)','overflow-y':'auto','align-content':'start','padding':'3px'}})
  const chips=h('div.chips',{'aria-label':msg('Outfit draft')})
  const edit=h('div',{style:{display:'grid','grid-template-columns':'minmax(0,1fr)',gap:'8px'}}),status=h('p.note',{role:'status'})
  const save=button(msg('Apply outfit'),send,'main'),reset=button(msg('Reset'),read,'quiet')
  const count=h('span'),cards=new Map()
  let ids=[],colours={},focus='',baseline='',dirty=false,changed=false,pending=false,submitted=''
  let fit=bodyOf(who,live()),closed=false,active=false
  function photo(canvas,g,v){
    if(!active){canvas.dataset.photo='deferred';return}
    const lines=v.lines||(v.print&&drawings().find(p=>String(p.id)===String(v.print))?.lines)
    photograph(canvas,g,fit,{...v,lines})
  }
  function paint(id){
    const g=byId.get(id),v=colours[id]||{}
    const card=cards.get(id)
    if(card.painted)photo(card.firstElementChild,g,v)
  }
  // Observe only the visible catalogue. A detached panel keeps its draft and controls.
  const visible=new IntersectionObserver(rows=>{
    for(const {target,isIntersecting} of rows)if(active){
      target.painted=isIntersecting
      if(isIntersecting)paint(target.dataset.id)
      else photos.delete(target.firstElementChild)
    }
  },{root:grid,rootMargin:'100px'})
  function filter(){
    const term=search.value.trim().toLowerCase()
    let n=0
    for(const g of all){
      const b=cards.get(g.id)
      b.hidden=!!((rack.value&&rack.value!==slot(g))||![g.name,g.id,g.fabric].join(' ').toLowerCase().includes(term))
      if(!b.hidden)n++
    }
    text(count,msg('{visible} / {total}',{visible:n,total:all.length}))
    grid.scrollTop=0
    empty.hidden=n>0
  }
  for(const g of all){
    const b=button('',()=>choose(g),'',{title:msg('{name} · {fabric}',{name:g.name,fabric:g.fabric}),'data-garment-id':g.id,style:{display:'grid',gap:'4px',padding:'4px','grid-template-columns':'minmax(0,1fr)',
      'align-content':'start','white-space':'normal','font-size':'12px','line-height':'1.25','overflow-wrap':'normal'}})
    b.append(tile(),g.name)
    b.dataset.id=g.id
    cards.set(g.id,b);grid.append(b)
  }
  const empty=h('p.note',{style:{'grid-column':'1 / -1'}},msg('No matches. Try another type or fabric.'))
  grid.append(empty);rack.onchange=search.oninput=filter
  function choose(g){
    focus=g.id
    if(!ids.includes(focus)){
      const s=slot(g)
      ids=ids.filter(id=>{
        const other=slot(byId.get(id))
        return s!==other&&!(s==='full'&&['top','bottom'].includes(other))&&!(other==='full'&&['top','bottom'].includes(s))
      })
      ids.push(focus)
      touch()
    }
    refresh()
  }
  function touch(){
    dirty=true;submitted='';save.disabled=pending||changed
    text(status,changed?msg('Live outfit changed. Reset to load it before applying.'):msg('Preview only. Apply to change {name}’s outfit.',{name:who}))
  }
  function refresh(){
    for(const [id,b] of cards){
      b.setAttribute('aria-pressed',String(ids.includes(id)))
      b.style.borderColor=focus===id?'var(--sun)':'transparent'
    }
    chips.replaceChildren(...ids.map(id=>{
      const g=byId.get(id)
      return h('div.row',{style:{gap:0,'max-width':'100%'}},
        button(g.name,()=>choose(g),'quiet',{'aria-label':msg('Edit {name}',{name:g.name}),style:{'white-space':'normal',
          'border-radius':'8px 0 0 8px',padding:'5px 7px',color:id===focus?'var(--sun)':'inherit'}}),
        button('×',()=>{
          ids=ids.filter(k=>k!==id)
          if(focus===id)focus=ids.at(-1)
          touch();refresh()
        },'quiet',{'aria-label':msg('Remove {name}',{name:g.name}),style:{'border-radius':'0 8px 8px 0',padding:'5px 8px','border-left':0}}))
    }))
    if(!ids.length){const style=dirty?'casual':live().outfit||'casual';chips.append(localize(document.createTextNode(''),msg('{style} outfit',{style:outfits[style]||cap(style)})))}
    photos.delete(edit.querySelector('canvas'))
    edit.replaceChildren()
    if(!focus)return
    const id=focus,g=byId.get(id),v=colours[id]??={},preview=tile(2),s=slot(g)
    const dye=h('input',{type:'color',value:colour(g,v),'aria-label':msg('Custom colour')})
    const update=patch=>{
      Object.assign(v,patch);touch();paint(id)
      photo(preview,g,v)
    }
    dye.oninput=()=>update({color:dye.value})
    const picks=[...new Set(g.colours)].map(col=>button('',()=>{
      dye.value=col;update({color:col})
    },'',{title:col,'aria-label':msg('Dye {colour}',{colour:col}),style:{background:col,width:'20px',height:'20px',padding:0,border:'1px solid #ffffff55','border-radius':'50%'}}))
    photo(preview,g,v)
    localize(preview,msg('{name} preview',{name:g.name}),'aria-label')
    preview.removeAttribute('aria-hidden')
    edit.append(preview,
      h('div',null,h('strong',null,g.name),h('p.note',null,cap(g.fabric)),h('div.chips',{style:{'margin-top':'6px','align-items':'center'}},picks,
        h('label.row',{style:{cursor:'pointer'}},dye,h('small',null,msg('Mix'))))))
    if(['top','bottom','outer','full','neck','socks'].includes(s)){
      const pattern=select('Pattern',[['plain',msg('Plain')],['stripes',msg('Stripes')],['checks',msg('Checks')]])
      pattern.value=v.pattern||(g.cut==='stripe'?'stripes':g.cut==='pj'?'checks':'plain');pattern.onchange=()=>update({pattern:pattern.value})
      const controls=row(field(msg('Pattern'),pattern))
      if(s==='top'){
        const sleeve=select('Sleeves',[['short',msg('Short')],['long',msg('Long')]])
        sleeve.value=v.sleeve||g.style;sleeve.onchange=()=>update({sleeve:sleeve.value})
        controls.append(field(msg('Sleeves'),sleeve))
      }
      edit.append(controls)
      if(s==='top'&&(drawings().length||v.print)){
        const prints=select('Album print',[['',msg('No print')],...drawings().map(p=>[String(p.id),p.title||msg('Drawing {number}',{number:p.id})])])
        if(v.print&&![...prints.options].some(o=>o.value===String(v.print)))prints.append(h('option',{value:String(v.print)},msg('Saved print')))
        prints.value=v.print||'';prints.onchange=()=>update({print:prints.value,lines:undefined})
        edit.append(field(msg('Album print'),prints))
      }
    }
  }
  function read(){
    const w=live().wear
    baseline=signature(w);dirty=changed=false;submitted=''
    ids=(w?.ids||[]).filter(id=>byId.has(id));focus=ids.at(-1)
    colours=Object.fromEntries(ids.map(id=>[id,draftOf(w.colours?.[id])]))
    for(const g of all)paint(g.id)
    refresh();save.disabled=true
    text(status,msg('Pick pieces to preview. Use × to remove one.'))
  }
  async function send(){
    if(!dirty||changed||pending)return
    const next={},selected=Object.fromEntries(ids.map(id=>[id,{...colours[id]}]))
    try{
      for(const v of Object.values(selected)){
        if(!v.print||v.lines)continue
        const art=drawings().find(p=>String(p.id)===String(v.print))
        if(!art?.lines?.length||art.lines.length>4500){text(status,msg('Choose a saved drawing with {min} to {max} strokes.',{min:1,max:4500}));return}
      }
      const result=wear(next,[...ids],selected)
      if(!result.ok){text(status,result.text);return}
      pending=true;save.disabled=true;submitted=signature(next.look.wear)
      const reply=await apply(who,[...ids],selected,next.look.wear)
      text(status,reply?.text||msg('Outfit request sent.'))
    }catch(e){text(status,e.message)}
    finally{pending=false;save.disabled=!dirty||changed}
  }
  c.bind(()=>{
    const body=bodyOf(who,live())
    if(fit!==body){
      fit=body
      for(const g of all)paint(g.id)
      refresh()
    }
    const preview=edit.firstElementChild
    if(preview?.isConnected&&preview.dataset.photo==='deferred')photo(preview,byId.get(focus),colours[focus])
    const now=signature(live().wear)
    if(now===baseline)return
    if(!dirty||now===submitted)read()
    else if(!changed){changed=true;touch()}
  })
  read();filter()
  const root=group([msg('{name} · Dressing room',{name:who}),count],hairEditor(c,room,who,live),h('div.row.wear-filters',null,rack,search),grid,chips,edit,row(save,reset),status)
  root.setActive=on=>{
    if(closed||on===active)return
    active=on
    if(on){users++;for(const card of cards.values())visible.observe(card);return}
    visible.disconnect()
    for(const card of cards.values())card.painted=false
    for(const canvas of root.querySelectorAll('canvas')){
      photos.delete(canvas)
      if(canvas.dataset.photo==='loading')canvas.dataset.photo='deferred'
    }
    if(!--users&&studio){studio.dispose();studio=null}
  }
  root.setActive(open)
  root.dispose=()=>{
    if(closed)return
    root.setActive(false);closed=true
  }
  return root
}

// The standalone tool switches residents in place. Keep each person's local
// draft separate and stop refreshing panels that are not on screen.
export function dressingRoom(room,who,canSwitch=false,active=true){
  const panels=new Map(),slot=h('div'),pick=select('Resident',[])
  const root=h('div',null,canSwitch&&h('div.row',{style:{'margin-bottom':'10px'}},pick),slot)
  let namesKey='',shown
  function refresh(){
    if(canSwitch){
      const names=Object.keys(room.h?.minds||room.s?.minds||{})
      const key=names.join('|')
      if(namesKey!==key){
        namesKey=key
        for(const [n,item] of panels)if(!names.includes(n)){item.panel.dispose();panels.delete(n)}
        pick.replaceChildren(...names.map(n=>h('option',{value:n},n)))
        if(!names.includes(who))who=names[0]
        pick.value=who||''
      }
      pick.hidden=!names.length
      if(!names.length){
        if(shown!==null)slot.replaceChildren(note(msg('Add a resident to begin.')))
        shown?.setActive(false);shown=null;return
      }
    }
    if(!panels.has(who)){
      const ticks=[],panel=wearPanel(controls(ticks),room,who,undefined,false)
      panels.set(who,{panel,ticks})
    }
    const {panel,ticks}=panels.get(who)
    if(shown!==panel){slot.replaceChildren(panel);refreshLanguage(panel);panel.setActive(active);shown?.setActive(false);shown=panel}
    for(const tick of ticks)tick()
  }
  pick.onchange=()=>{who=pick.value;refresh()}
  refresh()
  return {root,refresh,setActive(on){active=on;shown?.setActive(on)},dispose(){for(const {panel} of panels.values())panel.dispose();panels.clear()}}
}
