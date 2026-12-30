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
    if(studio&&repaired){
      const repair=read('gui-repair.css')
      assert.match(repair,/#body:not\(\[hidden\]\)\{[^}]*height:auto/)
      assert.match(repair,/#seat-status\{[^}]*grid-column:1\/-1/)
      const limit=width<=720?3:9
      const media=width<=720?'@media(max-width:720px)':'@media(min-width:721px) and (max-width:980px) and (max-height:560px)'
      const section=repair.slice(repair.lastIndexOf(media)+media.length).split('@media')[0]
      assert.match(section,new RegExp(`#body:not\\(\\[hidden\\]\\)\\{grid-template-columns:repeat\\(${limit},minmax\\(0,1fr\\)\\)`))
      const gap=3,padding=8,noticeHeight=32,rows=Math.ceil(9/limit)
      const reserve=Number(section.match(/body:has\(#body:not\(\[hidden\]\)\)\{--step:(\d+)px/)[1])
      assert.ok(reserve>=rows*(32+gap)+noticeHeight+padding)
    }
    if(studio&&!repaired&&width<=390){
      assert.match(css,/@container\(max-width:440px\)\{\s*#body:not\(\[hidden\]\)\{display:grid;width:100%;grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/)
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
test('7: the Studio flash rule follows the base and hover button rules',()=>{
  const css=read('style.css')
  assert.ok(css.indexOf('#body button.seat-flash')>css.indexOf('#body button:hover'))
})
test('1: compact Studio offsets the crosshair and picture by the same tray',()=>{
  const css=read('studio.css'),compact=css.split('@container (max-width:700px)')[1]?.split('@container')[0]
  assert.match(css,/#stage #world\{height:calc\(100% - var\(--tray\)\)\}/)
  assert.match(css,/#stage #cross\{top:calc\(50% - var\(--tray\)\/2\)\}/)
  assert.match(compact,/#stage>:is\(#world,#cross\)\{--tray:144px\}/)
})
