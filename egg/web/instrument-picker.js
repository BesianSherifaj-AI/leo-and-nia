import {h} from './ui.js'

const id=value=>typeof value==='string'&&/^[\w-]{1,40}$/.test(value)&&!Object.hasOwn(Object.prototype,value)
const field=(label,input)=>h('p',null,h('label',null,label,' ',input))
const option=(value,text)=>h('option',{value},text)
const choose=name=>h('select',{name},option('','Choose…'))

export function openInstrumentPicker(choices,send){
  const previous=document.activeElement
  const dialog=h('dialog',{'aria-label':'Install light meter'})
  const reader=choose('reader'),source=choose('source'),error=h('p',{role:'alert'})
  const readers=new Set(),lamps=new Map()
  for(const row of choices.readers){
    if(!id(row?.id))continue
    readers.add(row.id)
    reader.append(option(row.id,String(row.name)+' ('+row.id+')'))
  }
  function update(){
    lamps.clear()
    source.replaceChildren(option('','Choose…'))
    source.value=''
    for(const row of choices.lamps){
      if(!id(row?.thing)||!id(row.part)||row.thing===reader.value)continue
      const key=row.thing+'.'+row.part
      lamps.set(key,{thing:row.thing,part:row.part})
      source.append(option(key,String(row.name)+' ('+key+')'))
    }
    source.disabled=!lamps.size
    error.textContent=!readers.size?'No eligible placed hand prop is available.':
      !lamps.size?'No eligible powered lamp is available.':''
  }
  function reject(control,message){error.textContent=message;control.focus()}
  function install(event){
    event.preventDefault()
    if(!dialog.open)return
    const readerItem=reader.value,lamp=lamps.get(source.value)
    if(!readers.has(readerItem))return reject(reader,'Choose a placed hand prop.')
    if(!lamp||lamp.thing===readerItem)return reject(source,'Choose a powered lamp on another prop.')
    if(send('meter-install',{readerItem,lamp:{...lamp}})===false)
      return reject(reader,'The command could not be sent. Try again when connected.')
    dialog.close()
  }
  reader.onchange=update
  const form=h('form',{onsubmit:install},field('Placed hand prop',reader),field('Powered lamp part',source),error,
    h('button',{type:'button',onclick:()=>dialog.close()},'Cancel'),h('button',{type:'submit'},'Install'))
  dialog.append(h('h2',null,'Install light meter'),form)
  dialog.onclose=()=>{dialog.remove();if(previous?.isConnected)previous.focus()}
  update()
  document.body.append(dialog)
  dialog.showModal()
  reader.focus()
  return dialog
}
