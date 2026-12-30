import {cutsArena} from './places.js'
import {arenaSpace} from './arenaSite.js'
import {compilePlan,planBounds} from './planSketch.js'
import {lockArea,lockThing,setRights,bump,denied,reply} from './locks.js'
import {addStroke,editThings,moveThing,copyThing,removeThing,restoreThing,undo,redo,bin,recordDraft,closeDraft} from './place.js'
import {names as surfaceNames} from './materials.js'
import {bindForms,frameOf,hanging,LIMIT,inside} from './forms.js'
import {startPrint} from './store.js'
import {reserved} from './grid.js'
export {compilePlan,planBounds}
const available=new Set([...surfaceNames,'plain','wood','cloth','metal','water','glow'])
const no=text=>reply(false,text),yes=(text,data)=>reply(true,text,data)
export function inspectPlan(forms){
  if(!forms.length)return 'No pieces stand yet.'
  const {lo,hi,size}=planBounds(forms),views=[]
  for(const [name,u,v,depth] of [['Top',0,2,1],['Front',0,1,2],['Side',2,1,0]]){
    const w=24,h=10,map=Array.from({length:h},()=>Array(w).fill('·'))
    for(const f of forms){
      const b=frameOf(f),index=(p,i,n)=>Math.min(n-1,Math.max(0,Math.floor((p[i]-lo[i])*n/(hi[i]-lo[i]))))
      const left=index(b.lo,u,w),right=index(b.hi,u,w),bottom=index(b.lo,v,h),top=index(b.hi,v,h)
      for(let j=bottom;j<=top;j++)for(let i=left;i<=right;i++){
        const p=[f.x,f.y,f.z]
        p[u]=lo[u]+(i+.5)*size[u]/w;p[v]=lo[v]+(j+.5)*size[v]/h
        if(f.shape!=='custom'&&right-left>1&&top-bottom>1&&![-.4,0,.4].some(d=>{
          p[depth]=(b.lo[depth]+b.hi[depth])/2+d*(b.hi[depth]-b.lo[depth]);return inside(f,...p,.025)
        }))continue
        map[v===1?h-1-j:j][i]=f.mat==='glass'?'░':f.mat==='glow'?'*':'█'
      }
    }
    views.push(name+' '+size[u]+' × '+size[v]+' m\n'+map.map(r=>r.join('')).join('\n'))
  }
  return views.join('\n')
}
function findPlan(s,who,c){
  return s.plans?.find(p=>p.name===c.name&&p.by===(c.by||who)&&(p.by===who||p.shared||who==='You'))
}
export function editorState(s){
  return {plans:s.plans||[],locks:s.locks||{},bin:bin(s).map(({id,by,until})=>({id,by,until})),editorRev:s.editorRev||0}
}
function conflict(s,who,forms){
  for(const f of forms){
    const b=frameOf(f),why=denied(s,who,b)
    if(why)return why
    if(cutsArena(s,b))return arenaSpace(s,b.hi[0]-b.lo[0],b.hi[2]-b.lo[2])
    const closed=reserved(s,Math.floor(f.x*2),Math.floor(f.z*2))
    if(closed&&!(closed==='the pond'&&f.role==='bridge'&&b.lo[1]>=.08))return 'Line '+f.line+' touches '+closed+'.'
    if(s.forms?.some(o=>o.shape===f.shape&&o.ref===f.ref&&['x','y','z','w','d','h','turn','tilt','roll'].every(k=>Math.abs((o[k]||0)-(f[k]||0))<.005)))return 'Line '+f.line+' duplicates an existing piece. Move the plan first.'
  }
  return ''
}
export function placeCommand(s,who,c,client){
  try{
    if(!c||typeof c!=='object')return no('Choose an editor command.')
    const {op,id,name,at}=c
    switch(op){
      case 'lock':return lockThing(s,who,id,c.on!==false)
      case 'area':return lockArea(s,who,name,c.a,c.b)
      case 'rights':return setRights(s,who,c.resident,c.allow)
      case 'brush':{
        if(who!=='You'||!Array.isArray(c.points)||c.points.length>120)return no('Use a host brush stroke of up to 120 dabs.')
        const r=c.radius??1,h=c.height??.4
        if(![r,h].every(Number.isFinite)||r<.2||r>10||h<.04||h>10)return no('Use radius 0.2?10 m and height 0.04?10 m.')
        const forms=c.points.map(p=>{
          if(!Number.isFinite(p.x+p.z))throw Error('Choose a point in the meadow.')
          const pond=c.tool==='pond'
          return compilePlan((pond?'pond':'hill')+' 0 0 '+2*r+' '+2*r+' '+(pond?.065:h),p).forms[0]
        })
        const why=conflict(s,who,forms);return why?no(why):addStroke(s,who,forms)
      }
      case 'edit':return editThings(s,who,c.ops)
      case 'move':return moveThing(s,who,id,at)
      case 'copy':return copyThing(s,who,id,at)
      case 'remove':return removeThing(s,who,id)
      case 'restore':return restoreThing(s,who,id)
      case 'draft':return who==='You'?recordDraft(s,who,c.editor,c.before,c.after,['wall','part','text','plan','change','removal'].includes(c.label)?c.label:'change',client,['source','name','x','z','size','yaw'].includes(c.field)?c.field:undefined,c.edit):no('Only the host can record a private draft.')
      case 'closeDraft':return who==='You'&&typeof c.editor==='string'&&c.editor?closeDraft(s,who,c.editor,client):no('Choose a private draft.')
      case 'undo':return undo(s,who,c.editor,client)
      case 'redo':return redo(s,who,c.editor,client)
      case 'bin':return yes(bin(s).map(e=>e.id+' removed by '+e.by).join(', ')||'The bin is empty.')
      case 'list':return yes((s.plans||[]).filter(p=>p.by===who||p.shared||who==='You').map(p=>p.by+' / '+p.name).join(', ')||'No plans yet.')
      case 'hide':if(s.preview?.by!==who&&who!=='You')return no('Only the maker or host can hide this preview.')
        s.preview=null;bump(s);return yes('Preview put away.')
      case 'inspect':{
        const forms=c.make!=null?(s.forms||[]).filter(f=>f.make===c.make):s.preview?.forms
        return forms?.length?yes(inspectPlan(forms)):no('Choose a visible plan or a build number with pieces.')
      }
    }
    if(typeof name!=='string'||!name.trim()||name.length>64)return no('Give the plan a name of 1–64 characters.')
    const old=findPlan(s,who,c)
    if(op==='share'){
      if(!old||old.by!==who)return no('Share a plan you made.')
      old.shared=c.on!==false;bump(s);return yes(old.shared?'Everyone may reuse this plan.':'This plan is private again.')
    }
    if(!['save','preview','check','build','hand'].includes(op))return no('Choose save, preview, check, build or hand.')
    const source=c.source??old?.source
    if(!source)return no('Supply a drawing or a saved plan you can use.')
    const origin={x:c.x??old?.x??-19,z:c.z??old?.z??4,y:c.y??old?.y??0,scale:c.scale??old?.scale??1,turn:c.turn??old?.turn??0}
    const {forms,bounds,warnings}=compilePlan(source,origin)
    bindForms(s,forms)
    const unknown=[...new Set(forms.map(f=>f.finish))].filter(id=>!available.has(id)&&!Object.hasOwn(s.materials||{},id)&&!(Array.isArray(s.materials)&&s.materials.some(m=>m.id===id)))
    if(unknown.length)return no('Unknown finish '+unknown.join(', ')+'. Choose a named material or save it first.')
    const why=cutsArena(s,bounds)?arenaSpace(s,bounds.size[0],bounds.size[2]):conflict(s,who,forms)
    const report=forms.length+' pieces, '+bounds.size.join(' × ')+' m (width, height, depth). '+[...warnings,why].filter(Boolean).join(' ')
    if(cutsArena(s,bounds))return no(why)
    if(op==='save'){
      const record={name,by:who,source,...origin,shared:old?.by===who&&!!old.shared}
      const plans=s.plans??=[],i=plans.findIndex(p=>p.name===name&&p.by===who)
      if(i<0)plans.push(record);else plans[i]=record
      bump(s);return yes('Saved '+name+' as a plan, nothing is built from it yet. '+report)
    }
    if(op==='check'||op==='preview'){
      if(op==='preview'){
        if(s.preview&&s.preview.by!==who&&who!=='You')return no('Another maker is showing a plan. Check yours privately or wait.')
        s.preview={name:c.quiet?'Something new':name,by:who,forms,report};bump(s)
      }
      return reply(!why,report+'\n'+inspectPlan(forms),{warnings,bounds})
    }
    if(why)return no(why)
    if(forms.length+(s.forms?.length||0)>LIMIT)return no('There is room for '+(LIMIT-(s.forms?.length||0))+' more shapes.')
    const loose=hanging([],forms).forms
    if(loose.length)return no(loose.length+' pieces hang in the air, starting at line '+loose[0].line+'. Add supports before building.')
    if(op==='hand'&&who==='You')return no('For hand building, a resident must choose hand. Use print to send a drone.')
    const [x,,z]=bounds.lo.map(v=>Math.floor(v*2)),w=Math.ceil(bounds.hi[0]*2)-x,d=Math.ceil(bounds.hi[2]*2)-z
    const publicName=c.quiet?'Something new':name,site={id:s.grid.makeId=Math.max(s.grid.makeId||0,...s.grid.makes.map(m=>m.id))+1,name:publicName,by:who,x,z,w,d,at:Math.round(s.time||0),printed:op==='build',open:true,log:[],turn:0,idea:'',ask:null,plan:true}
    s.grid.makes.push(site);s.heavy=(s.heavy||0)+1
    if(s.preview?.by===who){s.preview=null;bump(s)}
    if(op==='hand'){
      forms.sort((a,b)=>frameOf(a).lo[1]-frameOf(b).lo[1])
      return yes('Ready to build by hand.',{hand:forms,make:site.id})
    }
    const job=startPrint(s,{name:publicName,by:who,site,cells:[],forms})
    return yes('Queued build '+site.id+' for the flying printer. '+report,{make:site.id,total:job.total})
  }catch(e){return no(e.message)}
}
// The outside-build activity already has a log, a queue for hand work and an explicit site.
export function siteEditor(s,who,q,cmd,jobs,quiet=false){
  const c={...cmd};delete c.quiet;if(quiet)c.quiet=true
  if(c.source&&!findPlan(s,who,c)){
    c.x??=(q.x+q.w/2)*.5;c.z??=(q.z+q.d/2)*.5
  }
  if(c.op==='hand'){jobs.push({text:'build '+c.name+' by hand',ops:[{op:'editor',cmd:c}],keep:true});return}
  const r=placeCommand(s,who,c)
  if(r.make)q.planBuild=r.make
  q.log.push((r.ok?'+ ':'- ')+r.text)
}
