import assert from 'node:assert/strict'
import {commandTarget,filterCommands,navigationMap,rememberPanel} from '../web/panel-nav.js'

const commands=[
  {id:'settings',name:'Settings',kind:'Panel',index:'settings panel preferences'},
  {id:'code',name:'Egg tools',kind:'Panel',index:'egg tools panel desktop computer'},
  {id:'keys',name:'Keyboard shortcuts',kind:'Setting',index:'keyboard shortcuts settings keys'}
]

assert.deepEqual(filterCommands(commands,'DESKTOP COMPUTER').map(item=>item.id),['code'])
assert.deepEqual(filterCommands(commands,'settings').map(item=>item.id),['settings','keys'])
assert.equal(commandTarget(commands,'settings').id,'settings')
assert.equal(commandTarget(commands,'Keyboard shortcuts').id,'keys')
assert.equal(commandTarget(commands,'missing'),undefined)
assert.deepEqual(filterCommands(commands,'').map(item=>item.id),['settings','code','keys'])
const prefs={panel:'chat'};let saves=0
assert.equal(rememberPanel(prefs,'settings',()=>saves++),true)
assert.equal(prefs.panel,'settings');assert.equal(saves,1)
assert.equal(rememberPanel(prefs,'settings',()=>saves++),false);assert.equal(saves,1)

const ids=['chat','person','stage','recorder','build','code','things','animals','world','boards','mind','stream','settings','computers','more','dressing','phone','materials','editor','models','machines','vehicles','arena','voices','music']
const map=navigationMap(ids)
assert.equal(map.length,ids.length)
assert.deepEqual(new Set(map.map(item=>item.id)),new Set(ids))
assert.equal(new Set(map.map(item=>item.id)).size,ids.length)
assert.equal(map.find(item=>item.id==='settings').group,'settings')
assert.equal(map.find(item=>item.id==='dressing').group,'more')
const catalog=navigationMap(['chat','person','stage','more','settings'],['dressing','phone','materials','editor','models','machines','vehicles','arena','voices','music'])
assert.equal(catalog.find(item=>item.id==='chat').clicks,1)
assert.equal(catalog.find(item=>item.id==='dressing').clicks,2)
assert.equal(catalog.find(item=>item.id==='dressing').entry,'catalog')
assert.equal(catalog.length,15)
assert.equal(catalog.find(item=>item.id==='chat').shortcut,'Alt+1')
assert.equal(catalog.find(item=>item.id==='settings').shortcut,'Alt+5')
assert.equal(new Set(catalog.filter(item=>item.shortcut).map(item=>item.shortcut)).size,catalog.filter(item=>item.shortcut).length)
console.log('Panel command filtering, target lookup and complete navigation map passed')
