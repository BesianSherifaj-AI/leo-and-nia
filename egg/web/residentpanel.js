import {msg} from './lang.js'
import {h,text,button,group,note,row,field,icon} from './ui.js'
import {portrait,focusOf} from './studiopanel.js'
import {faceMuscles,createFaceMuscles} from './facemuscle.js'
import {jointLimits} from './joints.js'
import {dressingRoom} from './wearpanel.js'
import {fixedFace} from './bodies.js'

// Only the studio render sees these overrides. Never mutate a worker snapshot.
export function testPose(state,n,test){
  const p=state.people[n]
  if(!p||!test)return state
  const joints={...p.joints},jointPreview={}
  for(const [key,angle] of Object.entries(test.joints||{})){
    if(/^(left|right)(Hand|Thumb|Index|Middle|Ring|Pinky)$/.test(key))jointPreview[key]=angle
    else joints[key]=angle
  }
  const person={...p,joints,face:{...p.face,pulls:{...(p.face?.pulls||p.face?.v),...test.face}}}
  if(Object.keys(jointPreview).length)person.jointPreview=jointPreview
  return {...state,people:{...state.people,[n]:person}}
}
const sections={
  Now:['Right now','Hands'],Mind:['Inner life','Character'],Focus:[],
  Memory:['Life so far','Notebook'],Orders:['Orders and plans','Host override','Own moves'],
  Body:['Body'],Face:[],Clothes:['Look'],Voice:['Voice'],Relations:[],Manage:['Move out']
}
export function residentInspector(app,root,base){
  const n=app.who,{room}=app
  const mind=()=>room.h.minds?.[n]||{},person=()=>room.s.people[n]||{}
  const title=root.querySelector('h2'),tabs=h('div.section-list',{'aria-label':msg('Resident sections')}),more=h('select',{'aria-label':msg('More resident sections')},h('option',{value:''},msg('More…')))
  title.querySelector('.face')?.replaceWith(portrait(n))
  title.after(tabs)
  const groups=[...root.querySelectorAll(':scope > .group')]
  const labels=new Map(groups.map(g=>[g,g.querySelector('h3')?.dataset.enLabel||'']))
  const extra=h('div.resident-detail'),focus=note(),status=note(),sheet=h('img',{alt:msg('Wide view and centre detail'),hidden:true})
  const refresh=button(msg('Take a fresh look'),capture,'main'),detail=button(msg('Enlarge'),()=>{
    const d=h('dialog.eyes',null,h('img',{src:sheet.src,alt:sheet.alt}),button(msg('Close'),()=>d.close()))
    d.onclose=()=>d.remove();document.body.append(d);d.showModal()
  })
  detail.disabled=true
  let test=null,refreshExtra=()=>{},dressing,presets,active=false
  function clearPreview(){test=null;if(app.view==='Test')app.look('Orbit')}
  async function capture(){
    if(refresh.disabled||!room.s.people[n])return
    if(!app.scene.captureResult){text(status,msg('Open Studio to take a fresh look.'));return}
    status.title=''
    refresh.disabled=true;text(status,msg('Reading the current view…'))
    try{
      const t=room.s.time
      const result=await app.scene.captureResult(room.s,n,null,{view:'closer'})
      sheet.src=result.image
      status.title=result.tiles.map(({reads},i)=>(i?'Centre detail':'Wide view')+' — '+
        reads.map(({path,nonBlack})=>path+': '+(nonBlack===null?'unavailable':nonBlack+' non-black pixels')).join(' / ')).join('\n')
      sheet.hidden=false;detail.disabled=false;text(status,'Captured at '+Math.round(t)+' s of world time. '+(result.warning?
        msg('Wide view read failed after one retry. Centre detail is available.'):'Refresh for a new view.'))
    }catch{ text(status,msg('The eye view could not be drawn. Try light graphics in Settings.')) }
    finally{refresh.disabled=false}
  }
  function tests(face){
    const values={},fields=h('div.test-fields')
    const side=h('select',null,...['Both','Left','Right'].map(v=>h('option',{value:v.toLowerCase()},msg(v))))
    const reason=face&&note(msg('Face muscles are not available on the detailed body yet. The model has no facial morph targets or joints for these movements.'))
    let rig=face&&createFaceMuscles(n),unavailable
    function apply(){
      if(face&&fixedFace(room.s,n))return
      const joints={}
      if(face)rig.relax()
      for(const [key,v] of Object.entries(values)){
        if(face)rig.set(key,side.value,v/100)
        else joints[key]=v
      }
      if(face)for(let i=0;i<24;i++)rig.update(1/60)
      test={face:face?{...rig.shapes}:null,joints}
    }
    side.onchange=apply
    function reset(){
      test=null
      if(face)rig=createFaceMuscles(n)
      for(const k in values)delete values[k]
      for(const el of fields.querySelectorAll('input')){el.value=0;text(el.previousElementSibling.lastChild,'0')}
    }
    const keys=face?Object.keys(faceMuscles):Object.keys(jointLimits)
    for(const k of keys){
      const [min,max]=face?[0,100]:jointLimits[k]
      const val=h('b',null,'0'),range=h('input',{type:'range',min,max,step:1,value:0})
      range.oninput=()=>{if(!range.disabled){values[k]=Number(range.value);text(val,range.value+(face?'%':'°'));apply()}}
      fields.append(h('label.field.range',null,h('span',null,face?faceMuscles[k].plain:k.replace(/([A-Z])/g,' $1'),val),range))
    }
    const camera=()=>{
      const p=person(),y=(face?1.58:1.02)*(room.s.cast[n]?.look?.size||1)+p.y-(p.crouch||0)
      app.scene.setShot({pos:{x:p.x+Math.sin(p.yaw)*(face?.85:4),y,z:p.z-Math.cos(p.yaw)*(face?.85:4)},target:{x:p.x,y,z:p.z},fov:face?30:36})
      app.look('Test')
    }
    if(face)refreshExtra=()=>{
      const fixed=fixedFace(room.s,n)
      if(fixed===unavailable)return
      if(fixed&&unavailable===false)reset()
      unavailable=fixed
      reason.hidden=!fixed
      side.disabled=fixed
      for(const range of fields.querySelectorAll('input'))range.disabled=fixed
    }
    return group(face?'Face muscles':'Joint tests',note(msg('Local preview only. Leaving this section clears the test.')),reason,row(button('Frame '+(face?'face':'body'),camera),button(msg('Reset'),reset)),face&&field(msg('Side'),side),fields)
  }
  function pick(k){
    clearPreview();refreshExtra=()=>{}
    for(const b of tabs.querySelectorAll('button'))b.setAttribute('aria-pressed',b.value===k)
    more.value=[...more.options].some(o=>o.value===k)?k:''
    for(const g of groups)g.hidden=!sections[k].some(t=>labels.get(g).startsWith(t))
    dressing?.setActive(false)
    extra.replaceChildren();if(tabs.parentElement)tabs.parentElement.scrollTop=0
    if(k==='Now'||k==='Focus'){
      refreshExtra=()=>text(focus,focusOf(person(),mind()))
      extra.append(group(msg('Looking at'),focus,k==='Focus'?[sheet,status,row(refresh,detail),button(msg('Follow their live view'),()=>app.look(n))]:button(msg('Wide view and detail'),()=>pick('Focus'))))
      if(k==='Focus')capture()
    }
    if(k==='Body'||k==='Face'){
      extra.append(tests(k==='Face'))
      if(k==='Body')extra.append(note(msg('Individual body muscle controls need a compatible body rig.')))
    }
    if(k==='Clothes'){
      if(!dressing){
        dressing=dressingRoom(room,n,false,false)
        const look=groups.find(g=>labels.get(g)==='Look')
        if(look){
          // Keep the host's original preset and appearance controls available.
          for(const label of look.querySelectorAll('[data-panel-control="hair-colour"], [data-panel-control="hair-style"]'))label.remove()
          presets=h('details.quick',null,h('summary',null,msg('Base look and presets')),look)
        }
      }
      refreshExtra=dressing.refresh
      extra.append(dressing.root)
      dressing.setActive(active)
      if(presets)extra.append(presets)
    }
    if(k==='Relations'){
      const contacts=h('ul.rows')
      let old
      refreshExtra=()=>{
        const others=Object.keys(room.h.minds).filter(a=>a!==n),recent=(room.h.chat||[]).filter(m=>m.channel==='Room')
        const key=[others.join(),recent.length,recent.at(-1)?.id].join('/')
        if(old===key)return
        old=key
        contacts.replaceChildren(...others.map(a=>{
          const count=recent.filter(m=>m.from===n&&m.to===a||m.from===a&&m.to===n).length
          return h('li',null,portrait(a),h('div',null,a,h('small',null,count+' direct public messages')),button(msg('Open'),()=>app.select(a)))
        }))
        if(!others.length)contacts.append(h('li.empty',null,msg('No other residents yet.')))
      }
      extra.append(group(msg('Housemates'),note(msg('Recent public conversations. Only the residents can say how they feel about each other.')),contacts))
    }
    refreshExtra()
  }
  for(const k in sections){
    if(['Relations','Manage','Clothes','Voice'].includes(k))more.append(h('option',{value:k},msg(k)))
    else tabs.append(button(msg(k),()=>pick(k),'',{value:k}))
  }
  more.onchange=()=>{if(more.value)pick(more.value)}
  tabs.append(more)
  root.append(extra);pick('Now')
  return {
    pick(title){pick(Object.keys(sections).find(k=>k===title||sections[k].includes(title))||'Now')},
    refresh(){refreshExtra()},
    preview(s){return test&&(!test.face||!fixedFace(s,n))?testPose(s,n,test):s},
    clearPreview,
    setActive(on){active=on;dressing?.setActive(on&&extra.contains(dressing.root));if(!on)clearPreview()},
    dispose(){clearPreview();dressing?.dispose()}
  }
}
