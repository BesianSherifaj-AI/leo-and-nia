import {h,button,group,row,note} from './ui.js'

export function animalPanel(c,room){
  let selected='hen'
  const status=note(),name=h('input',{maxLength:24,placeholder:'Optional name'}),species=c.pick('Add species',[
    ['hen','Hen'],['cock','Cock'],['dog','Dog'],['cat','Cat'],['bird','Songbird'],['fish','Fish']
  ],()=>selected,v=>{selected=v})
  const roster=()=>room.h?.wildlife||room.s?.wildlife||{list:[],enabled:false}
  const send=(action,animal,name)=>room.send('animals',{action,animal,name})
  const foodFor={hen:'grain',cock:'grain',dog:'egg',cat:'egg',bird:'seed',fish:'crumb'}
  const details=new Map()
  const rows=c.list(()=>{
    const data=roster(),animals=data.list||[]
    details.clear()
    if(!animals.length)return h('li.empty',null,'No animals are in the habitat.')
    return animals.map(a=>{
      const field=h('input',{value:a.name,maxLength:24,'aria-label':'Name for '+a.name})
      const detail=h('small');details.set(a.id,detail)
      field.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();send('name',a.id,field.value)}}
      return h('li',null,h('div',null,a.name,detail),
        field,button('Rename',()=>send('name',a.id,field.value)),button('Feed',()=>room.send('animals',{action:'feed',animal:a.id,food:foodFor[a.kind]||'grain'})),button('Call',()=>send('call',a.id)),button('Remove',()=>send('remove',a.id)))
    })
  },()=>JSON.stringify((roster().list||[]).map(a=>[a.id,a.name])),'ul.rows')
  c.bind(()=>{for(const a of roster().list||[]){const node=details.get(a.id);if(node)node.textContent=a.kind+' · '+a.mode+' · hunger '+Math.round(a.hunger||0)+'/100 · sleep '+Math.round(a.sleep||0)+'/100'}})
  c.bind(()=>{const enabled=roster().enabled;status.textContent=enabled?'Animals are active.':'Animal simulation is off.'})
  return [h('h2',null,'Animals'),group('Habitat',note('Four hens, a cock, a dog, a cat, songbirds, fish and returning food insects live in the world. Removed animals move to a safe habitat.'),
    c.toggle('Animal simulation on',()=>!!roster().enabled,on=>send(on?'on':'off'))),
    group('Add an animal',species,h('label.field',null,h('span',null,'Name'),name),row(button('Add',()=>{room.send('animals',{action:'add',kind:selected,name:name.value});name.value=''}))),group('Animal roster',status,rows)]
}
