import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gridRange} from '../web/panels.js'
import {catalogColumns,catalogRowHeight} from '../web/catalog-layout.js'
const read=f=>readFileSync(new URL('../web/'+f,import.meta.url),'utf8')
const checks=[
  ['animal rows','animalpanel.js',/ul\.rows\.animal-roster/,'style.css',/\.rows\.animal-roster li>div,\.rows\.vehicle-roster li>div,\.rows\.animal-roster li>input\{flex:1 1 100%/],
  ['resident actions','studio.css',/#people \.quick-cameras\{[^}]*flex-wrap:wrap/,'studio.css',/#people small\{white-space:normal;overflow:visible/],
  ['stage reflow','stagepanel.css',/\.stage-console \.segments\{[^}]*flex-wrap:wrap/,'stagepanel.css',/\.stage-console \.segments button\{[^}]*white-space:nowrap/],
  ['build dimensions','panels.js',/div\.two\.build-dimensions/,'studio.css',/\.two\.build-dimensions\{grid-template-columns:repeat\(auto-fit/],
  ['catalog resize','inspectorpanel.js',/ResizeObserver\(draw\)/,'inspectorpanel.js',/gridRange\(catalog.length,root.scrollTop,root.clientHeight,catalogRowHeight,columns,3\)/],
  ['dressing grid','wearpanel.js',/wear-grid/,'style.css',/\.wear-grid\{grid-template-columns:repeat\(auto-fit/],
  ['vehicle rows','inspectorpanel.js',/ul\.rows\.vehicle-roster/,'style.css',/\.rows\.animal-roster li,\.rows\.vehicle-roster li\{flex-wrap:wrap/],
  ['viewer switch','stagepanel.js',/stage-mode-row/,'stagepanel.css',/\.stage-mode-row \.segments\{flex:0 0 auto/],
  ['file status','deskpanel.js',/uploadStatus\.title=name;text\(uploadStatus,name\|\|msg\('No file chosen'\)\)/,'style.css',/\.upload-row\{display:grid/]
]
for(const [name,file,pattern,css,rule] of checks)test(name,()=>{assert.ok(pattern.test(read(file)));assert.ok(rule.test(read(css)))})
test('catalog ranges track the columns and fixed stride',()=>{
  assert.equal(catalogColumns(327),1);assert.equal(catalogColumns(328),2);assert.equal(catalogRowHeight,144)
  for(const width of [200,400]){
    const columns=catalogColumns(width),r=gridRange(100,1440,432,catalogRowHeight,columns,3)
    assert.equal(r.start%columns,0);assert.equal(r.before,(r.start/columns)*catalogRowHeight)
    assert.ok(r.start<=10*columns&&r.end>=13*columns)
  }
})

for(const width of [320,390,800])for(const repaired of [false,true])for(const studio of [false,true]){
  test(`6: ${studio?'Studio':'New screen'} reserves rows and width for Step in at ${width}×500 (layout repair ${repaired})`,()=>{
    const css=read(studio?'style.css':'screen.css')
    const notice=css.match(/#seat-status\{([^}]+)\}/)?.[1]
    assert.match(notice,/flex:0 0 100%/)
    assert.match(notice,/overflow-wrap:anywhere/)
    assert.doesNotMatch(notice,/position:absolute/)
    const buttons=css.match(/#body button\{([^}]*overflow-wrap:anywhere[^}]*)\}/)?.[1]
    assert.match(buttons,/white-space:normal/)
    assert.match(buttons,/min-width:0/)
    if(studio&&!repaired&&width<=390){
      assert.match(css,/body:not\(\.clean\):has\(#body:not\(\[hidden\]\)\) #side\{bottom:min\(370px,calc\(100dvh - 112px\)\)/)
    }
    if(!studio){
      assert.match(css,/#bottom\{[^}]*grid-template-columns:minmax\(0,1fr\)/)
      assert.match(css,/#bottom \.island\{[^}]*max-width:100%[^}]*flex-wrap:wrap/)
      assert.match(css,/#bars\{[^}]*max-width:100%[^}]*flex-wrap:wrap/)
      if(width<=390)assert.match(css,/@media\(max-width:450px\)\{\s*#bottom #body:not\(\[hidden\]\)\{display:grid;width:100%;grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/)
    }
  })
}

const studioCss=read('studio.css'),repairCss=read('gui-repair.css')
const visibleStep='body:has(#body:not([hidden]))'
const stepBar='#stage:not(:has(>.stage-grips)) #body:not([hidden])'
const compactPicture='#stage:has(#body:not([hidden]))>:is(#world,#hud,#tube,#cross)'
const [,compactMaxWidth,compactGrid]=studioCss.match(/@container\(max-width:(\d+)px\)\{(?=\s*:root:not\(\[data-gui="2"\]\) #stage:has\(#body)((?:[^{}]|\{[^{}]*\})*)\}/)
function cssDeclarations(css,selector){
  return Object.assign({},...[...css.replace(/\/\*[\s\S]*?\*\//g,'').matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([,name])=>name.trim()===selector)
    .map(([, ,block])=>Object.fromEntries(block.split(';').filter(Boolean).map(declaration=>declaration.trim().split(':')))))
}
function pixels(value){
  assert.match(value,/^\d+px$/)
  return Number.parseInt(value,10)
}
function activeRepair(width,height){
  return [...repairCss.matchAll(/@media([^{]+)\{((?:[^{}]|\{[^{}]*\})*)\}/g)]
    .filter(([,query])=>[...query.matchAll(/(min|max)-(width|height):(\d+)px/g)]
      .every(([,bound,axis,limit])=>{
        const size=axis==='width'?width:height
        return bound==='min'?size>=+limit:size<=+limit
      }))
    .map(([, ,content])=>content).join('\n')
}

for(const [width,height] of [[320,500],[390,500],[800,500],[800,561],[1100,500],[1440,500]]){
  const layouts=[[false,width],[true,width]]
  if(width>+compactMaxWidth)layouts.push([false,+compactMaxWidth])
  for(const [repaired,stageWidth] of layouts)test('Studio Step in fits at '+width+'×'+height+' (stage '+stageWidth+'px, layout repair '+repaired+')',()=>{
    const repair=repaired?activeRepair(width,height):''
    const compact=!repaired&&stageWidth<=+compactMaxWidth
    const step=Object.assign(cssDeclarations(studioCss,stepBar),cssDeclarations(repair,'body '+stepBar),
      compact?cssDeclarations(compactGrid,':root:not([data-gui="2"]) '+stepBar):{})
    const buttons=Object.assign(cssDeclarations(studioCss,'#stage #body button'),cssDeclarations(repair,'body #stage #body button'))
    const notice=cssDeclarations(studioCss,'#stage #body #seat-status')
    const columns=Number(step['grid-template-columns'].match(/^repeat\((\d+),/)[1])
    const rows=Math.ceil(9/columns)+1 // The visible seat notice uses one full row.
    const rowHeight=Math.max(pixels(buttons['min-height']),pixels(notice['min-height']))
    const needed=rows*rowHeight+(rows-1)*pixels(step.gap)+2*(pixels(step.padding)+pixels(step['border-width']))
    const reserved=pixels(cssDeclarations(repair,visibleStep)['--step']??cssDeclarations(studioCss,visibleStep)[compact?'--step-compact':'--step'])
    assert.equal(step.height,'var(--step)')
    assert.equal(step['box-sizing'],'border-box')
    assert.equal(step['grid-auto-rows'],'minmax(0,1fr)')
    assert.equal(step.flex,'none')
    assert.equal(notice['grid-column'],'1/-1')
    assert.ok(needed<=reserved,needed+'px needed, '+reserved+'px reserved')

    const dockGap=cssDeclarations(repair,'body #stage')['--dock-gap']??cssDeclarations(studioCss,'#stage')['--dock-gap']
    const layout=cssDeclarations(repair,'body')
    // The stage can be compact even in a wide window when the panels are open.
    const compactTray=cssDeclarations(studioCss,compactPicture)['--tray'].match(/^var\(--compact-step-tray,(\d+px)\)$/)[1]
    const tray=layout['--cmd']
      ?pixels(layout['--cmd'])+pixels(layout['--shelf'])
      :Math.max(pixels(cssDeclarations(studioCss,':root')['--tray']),pixels(compactTray))
    const picture=height-tray-pixels(dockGap)-reserved
    assert.ok(picture>=height*.4,picture+'px remaining for the picture of '+height+'px')
  })
}

test('7: the Studio flash rule follows the base and hover button rules',()=>{
  const css=read('style.css')
  assert.ok(css.indexOf('#body button.seat-flash')>css.indexOf('#body button:hover'))
})
test('1: compact Studio offsets the crosshair and picture by the same tray',()=>{
  const css=read('studio.css'),compact=css.split('@container (max-width:700px)')[1]?.split('@container')[0]
  assert.match(css,/#stage #world\{height:calc\(100% - var\(--tray\) - var\(--step-space\)\)\}/)
  assert.match(css,/#stage #cross\{top:calc\(50% - \(var\(--tray\) \+ var\(--step-space\)\)\/2\)\}/)
  assert.match(compact,/#stage>:is\(#world,#cross\)\{--tray:144px\}/)
})
