import {defaultShot} from './director-settings.js'
import {nameOf} from './panels.js'
import {button,h,field,group,note} from './ui.js'
import {msg} from './lang.js'

export function directorPanel(c,app){
  const config=()=>app.room?.s.show?.streamCamera||defaultShot
  const send=(key,value)=>app.room?.send('streamCamera',{[key]:value})
  const available=()=>{
    const s=app.room?.s||{},things=new Map((s.things||[]).map(t=>[t.id,t]))
    return [
      ...Object.keys(s.minds||{}).map(n=>['person:'+n,n]),
      ...Object.entries(s.items||{}).filter(([,p])=>!p.hidden).map(([id])=>['item:'+id,things.get(id)?.name||msg(nameOf(id))]),
      ...[...things.values()].filter(t=>t.big).map(t=>['thing:'+t.id,t.name||msg(nameOf(t.id))])
    ]
  }
  const target=(key,label)=>{
    let old
    const n=h('select',{'data-director-target':key,onchange:()=>send(key,n.value)})
    c.bind(()=>{
      const value=config()[key]
      if(document.activeElement===n&&n.children.length)return
      const choices=available(),sign=JSON.stringify(choices.map(([id,label])=>[id,String(label)]))
      if(sign!==old){
        old=sign
        n.replaceChildren(h('option',{value:''},msg('None')), ...choices.map(([id,name])=>h('option',{value:id},name)))
      }
      if(n.value!==value)n.value=value||''
    })
    return field(label,n)
  }
  const option=(key,label)=>{
    const n=c.toggle(label,()=>config()[key],value=>send(key,value))
    n.querySelector('input').setAttribute('data-director-'+key,'')
    return n
  }
  const strength=c.slider(msg('Depth of field'),{min:0,max:1,step:.05,get:()=>config().strength,
    set:value=>send('strength',value),show:v=>msg('{count}%',{count:Math.round(v*100)})})
  const depth=strength.querySelector('input')
  depth.setAttribute('data-director-dof','')
  const hold=option('hold',msg('Hold shot')),rack=option('rack',msg('Rack focus to secondary'))
  const holdInput=hold.querySelector('input'),rackInput=rack.querySelector('input')
  c.bind(()=>{
    const {mode,primary,secondary}=config()
    depth.disabled=holdInput.disabled=mode==='auto'||!primary
    rackInput.disabled=holdInput.disabled||!secondary||primary===secondary
  })
  const facts=()=>app.room?.h.directorFacts||{}
  const list=c.list(()=>Object.entries(facts()).map(([name,r])=>h('li',null,h('b',null,name),h('ul',null,
    h('li',null,r.sight?msg('Sight sent at {clock}',{clock:r.sight.clock||'…'}):msg('No sight sent this session')),
    r.sight?.image&&h('li',null,msg('Image attached')),
    r.sight?.lines.map(line=>h('li',null,line)),
    h('li',null,msg('Holding · {items}',{items:r.held.join(', ')||msg('Nothing')})),
    h('li',null,msg('Doing · {activity}',{activity:r.doing})),
    h('li',null,msg('Last told · {words}',{words:r.told||msg('None this session')}))
  ))),()=>JSON.stringify(facts()))
  list.setAttribute('data-director-facts','')
  return [
    group(msg('Stream camera'),
      c.segments([
        ['auto',msg('Auto')],['follow',msg('Follow')],['close',msg('Close-up')],['two',msg('Two-shot')],
        ['shoulder',msg('Over the shoulder')],['gaze',msg('Look where they look')]
      ].map(([id,label])=>[id,label,{'data-director-shot':id}]),()=>config().mode,id=>send('mode',id),msg('Stream camera')),
      target('primary',msg('Primary focus')),target('secondary',msg('Secondary focus')),
      hold,rack,strength,
      button(msg('Copy high quality link'),()=>app.copyStream({quality:'high'}),'quiet',{'data-director-quality':''}),
      note(msg('Choose a shot and its targets for the automatic stream link. Blocked shots fall back to another view. Depth of field uses High quality.'))),
    group(msg('Resident facts'),list)
  ]
}
