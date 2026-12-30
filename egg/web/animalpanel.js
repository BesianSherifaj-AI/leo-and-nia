import {msg} from './lang.js'
import {h,button,group,row,note,text} from './ui.js'

export function animalPanel(c,room){
  let selected='hen'
  const status=note(),name=h('input',{maxLength:24,placeholder:msg('Optional name')}),species=c.pick(msg('Add species'),[
    ['hen',msg('Hen')],['cock',msg('Cock')],['dog',msg('Dog')],['cat',msg('Cat')],['bird',msg('Songbird')],['fish',msg('Fish')]
  ],()=>selected,v=>{selected=v})
  const roster=()=>room.h?.wildlife||room.s?.wildlife||{list:[],enabled:false}
  const send=(action,animal,name)=>room.send('animals',{action,animal,name})
  const foodFor={hen:'grain',cock:'grain',dog:'egg',cat:'egg',bird:'seed',fish:'crumb'}
  const details=new Map()
  const rows=c.list(()=>{
    const data=roster(),animals=data.list||[]
    details.clear()
    if(!animals.length)return h('li.empty',null,msg('No animals are in the habitat.'))
    return animals.map(a=>{
      const field=h('input',{value:a.name,maxLength:24,'aria-label':msg('Name for {name}',{name:a.name})})
      const detail=h('small');details.set(a.id,detail)
      field.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();send('name',a.id,field.value)}}
      return h('li',null,h('div',{title:a.name},a.name,detail),
        field,button(msg('Rename'),()=>send('name',a.id,field.value)),button(msg('Feed'),()=>room.send('animals',{action:'feed',animal:a.id,food:foodFor[a.kind]||'grain'})),button(msg('Call'),()=>send('call',a.id)),button(msg('Remove'),()=>send('remove',a.id)))
    })
  },()=>JSON.stringify((roster().list||[]).map(a=>[a.id,a.name])),'ul.rows.animal-roster')
  c.bind(()=>{for(const a of roster().list||[]){const node=details.get(a.id);if(node)text(node,msg('{kind} · {mode} · hunger {hunger}/100 · sleep {sleep}/100',{kind:a.kind,mode:a.mode,hunger:Math.round(a.hunger||0),sleep:Math.round(a.sleep||0)}))}})
  c.bind(()=>{const enabled=roster().enabled;text(status,enabled?msg('Animals are active.'):msg('Animal simulation is off.'))})
  return [h('h2',null,msg('Animals')),group(msg('Habitat'),note(msg('Four hens, a cock, a dog, a cat, songbirds, fish and returning food insects live in the world. Removed animals move to a safe habitat.')),
    c.toggle(msg('Animal simulation on'),()=>!!roster().enabled,on=>send(on?'on':'off'))),
    group(msg('Add an animal'),species,h('label.field',null,h('span',null,msg('Name')),name),row(button(msg('Add'),()=>{room.send('animals',{action:'add',kind:selected,name:name.value});name.value=''}))),group(msg('Animal roster'),status,rows)]
}
