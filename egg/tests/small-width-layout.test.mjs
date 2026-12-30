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
