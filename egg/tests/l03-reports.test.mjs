import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import {isDay} from '../web/sky-phase.js'
const read=name=>readFileSync(new URL('../web/'+name,import.meta.url),'utf8')
test('clean picture has a full-width stage grid',()=>{
  const css=read('studio.css')
  assert.match(css,/body\.clean\s*\{[^}]*grid-template-columns:\s*minmax\(0,1fr\)[^}]*grid-template-areas:\s*"stage"/)
  assert.match(css,/body\.clean #stage\s*\{[^}]*grid-area:\s*stage/)
})
test('both screen clocks share the sun phase',()=>{
  for(const name of ['screen-app.js','control-app.js'])assert.match(read(name),/isDay\(s(?:ky|\.sky)\)/)
})
test('notebook has a wrapping read view',()=>{
  assert.match(read('panels.js'),/notebook-read/)
  assert.match(read('control.css'),/notebook-read[^}]*white-space:\s*pre-wrap/)
})

test('sun altitude takes precedence and clock fallback remains available',()=>{
  assert.equal(isDay({hour:16+44/60,sun:{alt:-4}}),false)
  assert.equal(isDay({hour:16+44/60,sun:{alt:0}}),true)
  assert.equal(isDay({hour:16+44/60}),true)
  assert.equal(isDay({hour:22}),false)
})

test('Studio offers a directing strip and keeps building tools reachable',()=>{
  const html=read('index.html'),app=read('app.js')
  assert.ok(html.includes('id="directing"'))
  assert.ok(app.includes('Building and object tools'))
})

test('Studio directing buttons act on cameras and return building tools',()=>{
  const source=read('app.js'),part=source.slice(source.indexOf('let directingTools=false'),source.indexOf('function cams(){'))
  const calls=[],root={hidden:true,children:[],replaceChildren(...items){this.children=items}},side={classList:{values:new Set(),toggle(name,on){if(on)this.values.add(name);else this.values.delete(name)}}}
  const $=id=>id==='directing'?root:side,msg=(s,v={})=>s.replace('{name}',v.name||''),button=(label,onclick)=>({label,onclick}),h=(tag,props,...children)=>({tag,children:children.flat()}),room={s:{minds:{Leo:{},Nia:{}}}},scene={resetCamera:()=>calls.push('reset')},app={follow:n=>calls.push('follow '+n)}
  // The real function closes over these two Studio state variables.
  const setup=new Function('$','msg','button','h','room','scene','app','look','redraw','let view="Live",current="build";'+part+';return {syncDirecting,setView:v=>view=v,setCurrent:v=>current=v}')
  const state=setup($,msg,button,h,room,scene,app,n=>calls.push('look '+n),()=>calls.push('redraw'))
  state.syncDirecting();assert.equal(root.hidden,false);assert.equal(side.classList.values.has('directing-only'),true)
  const all=()=>root.children.flatMap(n=>n.children||[n]),find=label=>{const n=all().find(x=>x.label===label);assert.ok(n,label);return n}
  find('Leo\u2019s eyes').onclick();find('Follow Nia').onclick();find('Overhead').onclick();find('Reset').onclick()
  assert.deepEqual(calls,['look Leo','follow Nia','look Top','reset','redraw'])
  find('Building and object tools').onclick();assert.equal(side.classList.values.has('directing-only'),false)
  find('Show directing').onclick();assert.equal(side.classList.values.has('directing-only'),true)
  state.setView('Orbit');state.syncDirecting();assert.equal(root.hidden,true);assert.equal(side.classList.values.has('directing-only'),false)
})
