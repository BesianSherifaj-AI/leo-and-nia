// Tailor’s flats use the chosen fabric and trim. They need no second WebGL context.
import {h,button,group,row,field,cap} from './ui.js'
import {garments,wear} from './wardrobe.js'
import {paintPiece} from './ink.js'

const labels={top:'Tops',bottom:'Bottoms',full:'One-piece & sets',outer:'Outerwear',shoes:'Shoes',socks:'Socks',
  head:'Headwear',neck:'Scarves',eyes:'Eyewear',hands:'Gloves',wrist:'Watches',waist:'Belts',bag:'Bags'}
const slot=g=>g.kinds[0]
const colour=(g,v)=>v.color||g.colours[0]
const accessories={
  socks:['M29 11H57V53L77 67Q88 77 77 86Q71 91 62 87L32 70Q25 66 27 56Z','M29 21H57 M28 53Q41 53 41 75 M71 63L60 86'],
  neck:['M16 26Q50 9 82 24Q91 39 78 48L82 78L61 83L58 52L48 53L41 88L21 84L29 49Q12 44 16 26Z','M16 28Q48 50 84 25 M23 46Q52 60 81 44 M23 78L42 82 M61 76L81 72'],
  eyes:['M6 31Q22 26 44 32Q50 36 56 32Q78 26 94 31L92 46Q91 68 74 68Q57 68 55 46Q50 39 45 46Q43 68 26 68Q9 68 8 46Z','M12 37Q24 32 40 37L35 45 M60 37Q72 32 87 37L82 45'],
  hands:['M31 86L32 71L16 48Q13 39 20 39L31 49L27 22Q27 14 35 15L40 37L39 13Q42 5 48 12L51 35L53 15Q59 9 62 16L61 39L68 25Q75 20 76 29L68 67L66 86Z','M32 71L67 70 M32 78H66 M33 50Q49 51 52 63'],
  wrist:['M36 7H64L67 35H71V65H67L64 93H36L33 65H29V35H33Z','M35 27H65 M35 73H65'],
  waist:['M9 39Q54 30 87 39L92 58Q45 51 9 61Z','M14 44Q52 35 87 43 M14 56Q48 48 87 53'],
  bag:['M17 32L23 27H77L83 32L88 79Q50 86 12 79Z','M16 38Q50 60 84 38 M15 72Q50 77 85 72 M25 29L22 73 M75 29L78 73']
}

function flat(canvas,g,v,print){
  const c=canvas.getContext('2d'),s=slot(g),id=g.id,base=colour(g,v)
  const pattern=v.pattern||(g.cut==='stripe'?'stripes':'plain')
  const dark='#17222a77',light='#fff7db88',metal='#d5ae68'
  c.setTransform(canvas.width/112,0,0,canvas.height/100,canvas.width*6/112,0)
  c.fillStyle='#ebe8df';c.fillRect(-6,0,112,100)
  c.lineCap='round';c.lineJoin='round'
  function path(d,fill,stroke=dark,width=1.25){
    const p=new Path2D(d)
    if(fill){c.fillStyle=fill;c.fill(p)}
    if(stroke){c.lineWidth=width;c.strokeStyle=stroke;c.stroke(p)}
    return p
  }
  function cloth(d,seams=''){
    c.save()
    c.shadowColor='#39260e40';c.shadowOffsetY=4;c.shadowBlur=6
    const p=path(d,base)
    c.shadowColor='transparent'
    c.clip(p)
    if(pattern==='stripes'||pattern==='checks'){
      c.fillStyle=light
      for(let i=0;i<100;i+=9){
        c.fillRect(0,i,100,2.6)
        if(pattern==='checks')c.fillRect(i,0,2.6,100)
      }
    }
    const shade=c.createLinearGradient(12,0,87,9)
    for(const [x,a] of [[0,dark],[.15,'#ffffff35'],[.23,'#00000032'],[.4,'#ffffff28'],[.66,'#00000008'],[.77,'#00000038'],[.86,'#ffffff20'],[1,dark]])shade.addColorStop(x,a)
    c.fillStyle=shade;c.fillRect(0,0,100,100)
    c.restore()
    if(seams){path(seams,null,dark,2);c.setLineDash([1.6,1.6]);path(seams,null,light,.8);c.setLineDash([])}
  }
  if(accessories[s]){
    if(s==='bag')path('M33 32V23Q50 2 67 23V32',null,base,5)
    cloth(...accessories[s])
    if(g.cut==='guard')cloth('M26 37Q48 28 71 37L68 60Q50 69 30 60Z','M37 35L39 62 M49 34V64 M61 35L60 62')
    if(s==='wrist'){
      path('M50 29A21 21 0 1 1 49.99 29','#252a30',metal,3)
      path('M39 43L50 50L61 39',null,metal,2)
    }
    if(s==='waist'||s==='bag')path('M39 37H61V58H39Z M49 48H61',null,metal,3)
    if(g.cut==='clear')path('M12 37Q26 33 41 37Q41 65 25 64Q12 63 12 37 M59 37Q74 33 88 37Q88 63 75 64Q59 65 59 37','#eeece2db')
  }else if(s==='head'){
    cloth('M19 59Q17 16 50 16Q83 16 81 59Z','M23 55Q50 45 77 55 M50 16Q34 28 34 54 M50 16Q66 28 66 54')
    if(/helmet/.test(id)){
      path('M19 52L82 49L78 73L68 79L60 65H27Z','#24292e')
      path('M24 54Q47 49 78 52L75 65Q46 57 27 62Z','#506b79')
      path('M38 26L45 23 M52 23L59 26 M28 56L40 54',null,light,2)
    }
    else if(/beanie/.test(id))cloth('M17 52Q50 44 83 52V71Q50 77 17 71Z','M19 66Q50 72 81 66')
    else if(id!=='qeleshe')cloth(/cap/.test(id)?'M19 57Q50 49 81 57Q89 67 96 68Q76 80 54 69Z':'M19 55Q1 58 5 66Q50 84 95 66Q99 58 81 55Q50 62 19 55Z')
  }else if(s==='shoes'){
    cloth(/boot/.test(id)?'M12 16H46L49 45L68 58Q92 60 92 75H9Z':'M10 43Q16 52 32 49L44 37L67 58Q92 60 92 75H9Z','M10 61L24 61L32 49 M44 49L55 62Q60 68 66 59')
    path('M9 72Q50 77 92 71V79Q50 85 9 80Z',/sneak/.test(id)?'#fff6df':'#352c27')
    if(/sandal/.test(id))path('M15 51L25 54L19 70H13Z M44 45L56 56L47 70H31Z','#ebe8df')
    else if(/sneak|boot/.test(id))path('M39 47L48 44 M44 52L53 49 M49 57L58 54',null,'#eee3d1',2)
  }else if(s==='bottom'&&/skirt/.test(id)){
    cloth('M29 13H71L87 81Q51 92 13 81Z','M28 20H72 M37 21L28 83 M63 21L72 83 M16 77Q50 87 84 77')
  }else if(s==='bottom'){
    const y=/short/.test(id)?60:92
    cloth(id==='leggings'?'M28 8H72Q76 26 69 92H56L50 33L44 92H31Q24 26 28 8Z':'M28 8H72L77 '+y+'H54L50 33L46 '+y+'H23Z',
      'M28 15H72 M28 27L39 15 M61 15L72 27 M50 15V28 M30 '+(y-5)+'H44 M56 '+(y-5)+'H70')
    if(g.cut==='crease')path('M37 24L35 89 M63 24L65 89',null,light)
    if(g.cut==='slim')cloth('M26 10H74L81 45Q51 50 19 45Z','M21 41Q51 46 79 41')
  }else if(g.cut==='apron'){
    path('M37 28Q50 -11 63 28 M28 43L9 67 M72 43L91 67',null,base,4)
    cloth('M34 23H66L68 38L77 45L81 89H19L23 45L32 38Z','M22 83H78 M33 50H67V70H33Z M50 50V70')
  }else{
    const long=(v.sleeve||g.style)==='long'
    const coat=s==='outer',dress=/dress|xhublet|fustan|apron/.test(id),set=s==='full'&&!dress
    if(set)cloth('M33 42H67L71 94H53L50 57L47 94H29Z','M31 89H47 M53 89H69')
    const hood=['hood','rain'].includes(g.cut)
    if(hood)cloth('M29 21Q25 1 50 3Q75 1 71 21Z')
    const y=set?53:dress||['coat','lab'].includes(g.cut)?91:g.cut==='zip'?68:78
    const left=long?'L4 70L18 74L28 41':'L6 36L23 46L28 36'
    const right=long?'L72 41L82 74L96 70':'L72 36L77 46L94 36'
    const hem=dress?'L31 46L16 88Q50 98 84 88L69 46':'L26 '+y+'Q50 '+(y+5)+' 74 '+y
    cloth('M38 11L20 19'+left+hem+right+'L80 19L62 11Q50 26 38 11Z',
      'M20 19Q30 26 28 37 M80 19Q70 26 72 37 M36 13Q50 33 64 13 M26 '+(y-4)+'Q50 '+(y+1)+' 74 '+(y-4)+(long?' M6 64L19 68 M81 68L94 64':' M9 32L24 41 M76 41L91 32'))
    if(hood){
      path('M32 13Q50 30 68 13 M41 22L40 34 M59 22L60 33',null,light,2)
      if(g.cut==='rain')path('M50 21V78 M30 32H70 M33 50L30 62 M67 50L70 62',null,dark,2)
      else path('M38 47H62L68 63V69H32V63Z',null,light)
    }else if(g.cut==='zip'){
      path('M27 17L55 54L67 18L51 34Z',dark)
      path('M60 26L39 67 M34 42L39 46 M61 46L66 42',null,'#d2c9b9',2)
    }else if(coat||/shirt|polo|blouse|suit|overall|pyjamas/.test(id)){
      path('M50 20V'+(/polo/.test(id)?34:y),null,dark,2)
      if(g.cut==='cardigan')path('M33 14L50 40L67 14',null,dark,5)
      else path('M37 10L31 19L39 24L50 '+(coat?46:19)+'L61 24L69 19L63 10L50 18Z',base)
      for(let i=coat?45:26;i<(/polo/.test(id)?35:y-5);i+=10){
        path('M50 '+i+'h.1',null,metal,3)
        if(g.cut==='coat')path('M58 '+i+'h.1',null,metal,3)
      }
      if(coat)path('M32 57L43 60 M57 60L68 57',null,light,2)
    }else if(g.cut==='bib'){
      path('M23 19L36 13L41 34H59L64 13L77 19L72 37L69 29L63 48H37L31 29L28 37Z',dark)
      path('M42 36H58V44H42Z',null,light)
    }else if(!print&&g.cut==='pocket')path('M54 31H66V41L60 45L54 41Z',null,light)
    if(/turtle/.test(id))cloth('M39 5H61V18Q50 22 39 18Z')
    if(dress)path('M31 46H69 M30 50H70',null,light,2)
    if(g.cut==='bell')path('M21 75Q50 83 79 75 M19 82Q50 90 81 82',null,metal,2)
    if(g.cut==='braid')path('M32 15L40 53 M68 15L60 53 M33 54L31 92 M67 54L69 92',null,'#251e1b',3)
    if(print)c.drawImage(print,36,27,28,18)
  }
}

const select=(label,options)=>h('select',{'aria-label':label},options.map(([key,name])=>h('option',{value:key},name)))
const tile=(size=1.5)=>h('canvas',{width:112*size,height:100*size,'aria-hidden':'true',style:{display:'block',width:'100%','border-radius':'6px'}})
const draftOf=v=>typeof v==='string'?{color:v}:{...v}

// The worker adds saved strokes to the requested print. Compare print IDs,
// so an acknowledgement never scans a drawing or looks like another edit.
function signature(w){
  return JSON.stringify((w?.ids||[]).map(id=>{
    const v=draftOf(w.colours?.[id])
    return [id,v.color,v.pattern,v.sleeve,v.print]
  }))
}

// Keep the studio's state out of the fitting room until the host presses Apply.
export function wearPanel(c,room,who,apply=(n,ids,colours,wear)=>room.send('resident','edit',n,{look:{outfit:'casual',wear}})){
  const all=garments(),byId=new Map(all.map(g=>[g.id,g]))
  const live=()=>room.h?.cast?.[who]?.look||room.s?.cast?.[who]?.look||{}
  const drawings=()=>room.h?.album||room.s?.gallery||[]
  const rack=select('Garment type',[['','All pieces'],...Object.entries(labels)])
  const search=h('input',{type:'search',placeholder:'Find a piece','aria-label':'Find a piece'})
  const grid=h('div',{style:{display:'grid',gap:'6px','grid-template-columns':'repeat(auto-fill,minmax(82px,1fr))',
    'max-height':'292px','overflow-y':'auto','align-content':'start','padding':'3px'}})
  const chips=h('div.chips',{'aria-label':'Outfit draft'})
  const edit=h('div',{style:{display:'grid',gap:'8px'}}),status=h('p.note',{role:'status'})
  const save=button('Apply outfit',send,'main'),reset=button('Reset',read,'quiet')
  const count=h('span'),cards=new Map(),pictures=new Map()
  let ids=[],colours={},focus='',baseline='',dirty=false,changed=false,pending=false,submitted=''

  function print({print:id,lines:saved}){
    if(!id)return
    const lines=saved||drawings().find(p=>String(p.id)===String(id))?.lines
    if(!lines)return
    if(!pictures.has(lines)){
      const picture=h('canvas',{width:112,height:72})
      paintPiece(picture,lines);pictures.set(lines,picture)
    }
    return pictures.get(lines)
  }
  function paint(id){
    const g=byId.get(id),v=colours[id]||{}
    const card=cards.get(id)
    if(card.painted)flat(card.firstElementChild,g,v,print(v))
  }
  // A closed studio tab can be rebuilt frequently. Paint only the visible rows.
  const visible=new IntersectionObserver(rows=>{
    for(const {target,isIntersecting} of rows)if(isIntersecting){
      target.painted=true;paint(target.dataset.id);visible.unobserve(target)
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
    count.textContent=n+' / '+all.length
    grid.scrollTop=0
    empty.hidden=n>0
  }
  for(const g of all){
    const b=button('',()=>choose(g),'',{title:g.name+' · '+g.fabric,style:{display:'grid',gap:'4px',padding:'4px',
      'align-content':'start','white-space':'normal','font-size':'12px','line-height':'1.25','overflow-wrap':'anywhere'}})
    b.append(tile(),g.name)
    b.dataset.id=g.id
    cards.set(g.id,b);grid.append(b);visible.observe(b)
  }
  const empty=h('p.note',{style:{'grid-column':'1 / -1'}},'No matches. Try another type or fabric.')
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
    status.textContent=changed?'Live outfit changed. Reset to load it before applying.':'Preview only. Apply to change '+who+'’s outfit.'
  }
  function refresh(){
    for(const [id,b] of cards){
      b.setAttribute('aria-pressed',String(ids.includes(id)))
      b.style.borderColor=focus===id?'var(--sun)':'transparent'
    }
    chips.replaceChildren(...ids.map(id=>{
      const g=byId.get(id)
      return h('div.row',{style:{gap:0,'max-width':'100%'}},
        button(g.name,()=>choose(g),'quiet',{'aria-label':'Edit '+g.name,style:{'white-space':'normal',
          'border-radius':'8px 0 0 8px',padding:'5px 7px',color:id===focus?'var(--sun)':'inherit'}}),
        button('×',()=>{
          ids=ids.filter(k=>k!==id)
          if(focus===id)focus=ids.at(-1)
          touch();refresh()
        },'quiet',{'aria-label':'Remove '+g.name,style:{'border-radius':'0 8px 8px 0',padding:'5px 8px','border-left':0}}))
    }))
    if(!ids.length)chips.append('Casual outfit')
    edit.replaceChildren()
    if(!focus)return
    const id=focus,g=byId.get(id),v=colours[id]??={},preview=tile(2),s=slot(g)
    const dye=h('input',{type:'color',value:colour(g,v),'aria-label':'Custom colour'})
    const update=patch=>{
      Object.assign(v,patch);touch();paint(id)
      flat(preview,g,v,print(v))
    }
    dye.oninput=()=>update({color:dye.value})
    const picks=[...new Set(g.colours)].map(col=>button('',()=>{
      dye.value=col;update({color:col})
    },'',{title:col,'aria-label':'Dye '+col,style:{background:col,width:'20px',height:'20px',padding:0,border:'1px solid #ffffff55','border-radius':'50%'}}))
    flat(preview,g,v,print(v))
    edit.append(h('div',{style:{display:'grid','grid-template-columns':'30% 1fr',gap:'10px','align-items':'center'}},preview,
      h('div',null,h('strong',null,g.name),h('p.note',null,cap(g.fabric)),h('div.chips',{style:{'margin-top':'6px','align-items':'center'}},picks,
        h('label.row',{style:{cursor:'pointer'}},dye,h('small',null,'Mix'))))))
    if(['top','bottom','outer','full','neck','socks'].includes(s)){
      const pattern=select('Pattern',[['plain','Plain'],['stripes','Stripes'],['checks','Checks']])
      pattern.value=v.pattern||(g.cut==='stripe'?'stripes':'plain');pattern.onchange=()=>update({pattern:pattern.value})
      const controls=row(field('Pattern',pattern))
      if(s==='top'){
        const sleeve=select('Sleeves',[['short','Short'],['long','Long']])
        sleeve.value=v.sleeve||g.style;sleeve.onchange=()=>update({sleeve:sleeve.value})
        controls.append(field('Sleeves',sleeve))
      }
      edit.append(controls)
      if(s==='top'&&(drawings().length||v.print)){
        const prints=select('Album print',[['','No print'],...drawings().map(p=>[String(p.id),p.title||'Drawing '+p.id])])
        if(v.print&&![...prints.options].some(o=>o.value===String(v.print)))prints.append(h('option',{value:String(v.print)},'Saved print'))
        prints.value=v.print||'';prints.onchange=()=>update({print:prints.value,lines:undefined})
        edit.append(field('Album print',prints))
      }
    }
  }
  function read(){
    const w=live().wear
    baseline=signature(w);dirty=changed=false;submitted=''
    ids=(w?.ids||[]).filter(id=>byId.has(id));focus=ids.at(-1)
    colours=Object.fromEntries(ids.map(id=>[id,draftOf(w.colours?.[id])]))
    pictures.clear()
    for(const g of all)paint(g.id)
    refresh();save.disabled=true
    status.textContent='Pick pieces to preview. Use × to remove one.'
  }
  async function send(){
    if(!dirty||changed||pending)return
    const next={},selected=Object.fromEntries(ids.map(id=>[id,{...colours[id]}]))
    try{
      for(const v of Object.values(selected)){
        if(!v.print||v.lines)continue
        const art=drawings().find(p=>String(p.id)===String(v.print))
        if(!art?.lines?.length||art.lines.length>4500)throw Error('Choose a saved drawing with 1 to 4,500 strokes.')
      }
      const result=wear(next,[...ids],selected)
      if(!result.ok){status.textContent=result.text;return}
      pending=true;save.disabled=true;submitted=signature(next.look.wear)
      const reply=await apply(who,[...ids],selected,next.look.wear)
      status.textContent=reply?.text||'Outfit request sent.'
    }catch(e){status.textContent=e.message}
    finally{pending=false;save.disabled=!dirty||changed}
  }
  c.bind(()=>{
    const now=signature(live().wear)
    if(now===baseline)return
    if(!dirty||now===submitted)read()
    else if(!changed){changed=true;touch()}
  })
  read();filter()
  return group([who+' · Dressing room',count],row(rack,search),grid,chips,edit,row(save,reset),status)
}

