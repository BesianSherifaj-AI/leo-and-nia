import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {cascade,element} from './layout-cascade.mjs'
import {arrowTarget,commandTarget,filterCommands,navigationGroups,navigationMap,rememberPanel} from '../web/panel-nav.js'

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

// The real rail: panels.list in the order app.js receives it. Every listed panel keeps its button.
const source=name=>readFileSync(new URL('../web/'+name,import.meta.url),'utf8'),app=source('app.js'),css=source('studio.css')
const list=[...source('panels.js').match(/const list=(\[\[.*\]\])\n/)[1].matchAll(/\['([a-z]+)',/g)].map(([,id])=>id)
list.splice(2,0,'more');list.splice(list.indexOf('code'),0,'computers');list.push('graphics')
const rail=navigationMap(list,['dressing','music']).filter(item=>item.entry==='rail')
assert.deepEqual(rail.map(item=>item.id),['chat','person','stage','world','animals','recorder','build','things','boards','computers','code','stream','more','mind','settings','graphics'])
assert.deepEqual(new Set(rail.map(item=>item.id)),new Set(list))
// The rail is drawn group after group. No group is split, and Settings is the last one.
const groupRuns=rail.map(item=>item.group).filter((group,i,all)=>group!==all[i-1])
assert.deepEqual(groupRuns,navigationGroups.map(group=>group.id));assert.equal(groupRuns.at(-1),'settings')
// Alt+1 to Alt+9 follow the buttons from the top of the rail down.
assert.deepEqual(rail.map(item=>item.shortcut),[1,2,3,4,5,6,7,8,9].map(n=>'Alt+'+n).concat(Array(7).fill(undefined)))

// The arrow keys walk the whole rail, across its groups, and wrap.
const walk=(from,key)=>rail[arrowTarget(rail.length,rail.findIndex(item=>item.id===from),key)].id
assert.equal(walk('person','ArrowDown'),'stage');assert.equal(walk('stage','ArrowUp'),'person')
assert.equal(walk('graphics','ArrowDown'),'chat');assert.equal(walk('chat','ArrowUp'),'graphics')
assert.equal(walk('code','Home'),'chat');assert.equal(walk('code','End'),'graphics')
assert.equal(arrowTarget(0,-1,'ArrowDown'),-1);assert.equal(arrowTarget(3,-1,'ArrowDown'),0);assert.equal(arrowTarget(3,-1,'ArrowUp'),2)
assert.match(app,/e\.target\.closest\('#tabs,#menu'\)\.querySelectorAll\('button'\)/)

// Height of the rail as studio.css lays it out: it fits a 1080p screen, also inside a browser window.
const labels=groupRuns.filter(group=>rail.filter(item=>item.group===group).length>1).length,groups=groupRuns.length
assert.deepEqual([labels,groups,rail.length],[5,7,16])
assert.match(css,/--rail-gap:15px;--rail-fixed:calc\(var\(--rail-labels,5\)\*17px \+ \(var\(--rail-groups,7\) - 1\)\*var\(--rail-gap\) \+ \(var\(--rail-buttons,16\) - var\(--rail-groups,7\)\)\*3px \+ 77px\)/)
assert.match(css,/#tabs button\{height:clamp\(42px,calc\(\(100dvh - var\(--rail-fixed\)\)\/var\(--rail-buttons,16\)\),80px\)/)
assert.match(css,/max-height:1000px\)\{\n  #tabs\{--rail-gap:10px\}/)
const fixed=window=>labels*17+(groups-1)*(window>1000?15:10)+(rail.length-groups)*3+77
const button=window=>Math.min(80,Math.max(42,(window-fixed(window))/rail.length))
for(const window of [1440,1080,940])assert.ok(fixed(window)+rail.length*button(window)<=window+.01,'the rail fits a window '+window+' px high')
assert.ok(button(1080)>=50)
// These sizes are the ones that win in the page, over every earlier rule for the rail.
{
  const body=element('body',{parent:element('html')}),tabs=element('div',{id:'tabs',parent:body})
  const group=element('div',{classes:'nav-group',parent:tabs})
  const heading=element('span',{classes:'nav-group-label',parent:group}),wide=cascade('index.html',{width:1920,height:1080})
  assert.equal(wide(heading,'text-transform'),'none');assert.equal(wide(heading,'letter-spacing'),'0')
  for(const height of [1080,940]){
    const value=cascade('index.html',{width:1920,height})
    assert.equal(value(tabs,'padding'),'10px 4px')
    for(const id of ['chat','stream','more','settings']){
      const b=element('button',{attrs:{value:id},parent:group})
      assert.match(value(b,'height'),/^clamp\(42px,calc/);assert.equal(value(b,'min-height'),'42px');assert.equal(value(b,'margin-top','0'),'0',id)
    }
  }
}
assert.ok(fixed(768)+rail.length*button(768)>768,'a low window still scrolls')
// The last spacing rules for the groups: 4 + 7 px, tighter on a low window, and Settings at the bottom.
const spacing=[...css.matchAll(/#tabs \.nav-group\+\.nav-group(?:\[[^\]]*\])?\{([^}]*)\}/g)].map(([,rule])=>rule)
assert.deepEqual(spacing.slice(-4),['margin-top:4px;padding-top:7px;border-color:#c6ddff1c','margin-top:2px;padding-top:4px','margin-top:2px;padding-top:4px','margin-top:auto'])
console.log('Panel command filtering, target lookup and complete navigation map passed')
