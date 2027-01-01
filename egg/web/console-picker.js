import {h} from './ui.js'
import {msg} from './lang.js'

const roles = [
  ['supply','Power supply'], ['console','Console'], ['tv','TV'], ['controller','Controller'],
  ['powerLead1','Power lead 1'], ['powerLead2','Power lead 2'],
  ['controllerCable','Controller cable'], ['videoCable','Video cable']
]
const partFields = {supply:'sourceParts', tv:'screenParts'}
const option = (value, label) => h('option',{value},label)
const placeholder = () => option('',msg('Choose…'))

// Open only in response to a requested owner inventory. send receives an
// explicit selection; the worker revalidates it against the live world.
export function openConsolePicker(choices, send) {
  const previous = document.activeElement
  const dialog = h('dialog',{'aria-label':msg('Install console')})
  const title = h('h2',{},msg('Install console'))
  const name = h('input',{type:'text',name:'name',maxLength:40,autocomplete:'off',required:true})
  const labelled = (label,input) => h('p',{},h('label',{},msg(label),' ',input))
  dialog.append(title,labelled('Rig name',name))
  const byId = new Map(choices.map(q=>[q.id,q]))
  const selects = {}, terminals = {}
  for (const [role,label] of roles) {
    const select = selects[role] = h('select',{name:role,required:true},placeholder())
    const parts = partFields[role]
    for (const q of choices) {
      if (!parts || q[parts]?.length) select.append(option(q.id,q.name+' ('+q.id+')'))
    }
    dialog.append(labelled(label,select))
    if (!parts) continue
    const source = role==='supply'
    const terminal = terminals[role] = h('select',{name:source?'sourcePart':'screenPart',required:true,disabled:true},placeholder())
    dialog.append(labelled(source?'Supply terminal':'Screen part',terminal))
    select.onchange = () => {
      const available = byId.get(select.value)?.[parts] ?? []
      terminal.replaceChildren(placeholder(),...available.map(id=>option(id,id)))
      terminal.disabled = !available.length
    }
  }
  const problem = h('p',{role:'alert'})
  function reject(control,message) {
    problem.replaceChildren(String(msg(message)))
    control.focus()
  }
  function install() {
    if (!dialog.open) return
    const rig = name.value.trim()
    if (!/^[\w-]{1,40}$/.test(rig) || Object.hasOwn(Object.prototype,rig))
      return reject(name,'Use a rig name of 1 to 40 letters, digits, underscores or hyphens.')
    const devices = {}, used = new Set()
    for (const [role] of roles) {
      const select = selects[role], id = select.value
      if (!id || !byId.has(id)) return reject(select,'Choose a placed prop for each role.')
      if (used.has(id)) return reject(select,'Choose a different prop for each role.')
      used.add(id)
      devices[role] = id
    }
    for (const role of ['supply','tv']) {
      const allowed = byId.get(devices[role])[partFields[role]]
      if (!allowed?.includes(terminals[role].value)) return reject(terminals[role],'Choose a part on the selected prop.')
    }
    send({name:rig,devices,sourcePart:terminals.supply.value,screenPart:terminals.tv.value})
    dialog.close()
  }
  dialog.append(problem,h('button',{type:'button',onclick:()=>dialog.close()},msg('Cancel')),
    h('button',{type:'button',onclick:install},msg('Install')))
  dialog.onclose = () => {dialog.remove(); if (previous?.isConnected) previous.focus()}
  document.body.append(dialog)
  dialog.showModal()
  name.focus()
  return dialog
}

// The Studio side of the request: ask for the placed props, open the picker once they come.
// An answer nobody waits for any more (another window asked, or the line broke) opens nothing.
export function consoleInstaller(send,{now=()=>performance.now(),open=openConsolePicker}={}) {
  let asked = -Infinity, dialog = null
  return {
    ask() {
      if (dialog?.open) return
      asked = now()
      send('thing','console choices')
    },
    receive(choices) {
      if (now()-asked > 10000 || !Array.isArray(choices)) return
      asked = -Infinity
      dialog = open(choices,request => send('thing','install console',request))
    }
  }
}
