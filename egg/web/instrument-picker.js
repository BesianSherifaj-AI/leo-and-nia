import {button,h,text} from './ui.js'
import {msg} from './lang.js'

const id=value=>typeof value==='string'&&/^[\w-]{1,40}$/.test(value)&&!Object.hasOwn(Object.prototype,value)
const field=(label,input)=>h('p',null,h('label',null,label,' ',input))
const option=(value,text)=>h('option',{value},text)
const choose=name=>h('select',{name},option('',msg('Choose…')))

export function openInstrumentPicker(choices,send){
  const previous=document.activeElement
  const dialog=h('dialog',{'aria-label':msg('Install light meter')})
  const reader=choose('reader'),source=choose('source'),error=h('p',{role:'alert'})
  const readers=new Set(),lamps=new Map()
  for(const row of choices.readers){
    if(!id(row?.id))continue
    readers.add(row.id)
    reader.append(option(row.id,String(row.name)+' ('+row.id+')'))
  }
  function update(){
    lamps.clear()
    source.replaceChildren(option('',msg('Choose…')))
    source.value=''
    for(const row of choices.lamps){
      if(!id(row?.thing)||!id(row.part)||row.thing===reader.value)continue
      const key=row.thing+'.'+row.part
      lamps.set(key,{thing:row.thing,part:row.part})
      source.append(option(key,String(row.name)+' ('+key+')'))
    }
    source.disabled=!lamps.size
    text(error,!readers.size?msg('No eligible placed hand prop is available.'):
      !lamps.size?msg('No eligible powered lamp is available.'):'')
  }
  function reject(control,message){text(error,message);control.focus()}
  function install(event){
    event.preventDefault()
    if(!dialog.open)return
    const readerItem=reader.value,lamp=lamps.get(source.value)
    if(!readers.has(readerItem))return reject(reader,msg('Choose a placed hand prop.'))
    if(!lamp||lamp.thing===readerItem)return reject(source,msg('Choose a powered lamp on another prop.'))
    if(send('meter-install',{readerItem,lamp:{...lamp}})===false)
      return reject(reader,msg('Not connected right now.'))
    dialog.close()
  }
  reader.onchange=update
  const form=h('form',{onsubmit:install},field(msg('Placed hand prop'),reader),field(msg('Powered lamp part'),source),error,
    button(msg('Cancel'),()=>dialog.close()),h('button',{type:'submit','data-en-label':'Install'},msg('Install')))
  dialog.append(h('h2',null,msg('Install light meter')),form)
  dialog.onclose=()=>{dialog.remove();if(previous?.isConnected)previous.focus()}
  update()
  document.body.append(dialog)
  dialog.showModal()
  reader.focus()
  return dialog
}
