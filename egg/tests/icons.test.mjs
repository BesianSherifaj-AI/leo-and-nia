// Every panel button has a sign that is really drawn.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {test} from 'node:test'
const read=name=>readFileSync(new URL('../web/'+name,import.meta.url),'utf8')
const table=(text,start)=>{const body=text.slice(text.indexOf(start));return new Set([...body.slice(0,body.indexOf('\n}')).matchAll(/(?:^|[,{\s])([a-z][\w]*):\s*'M/gi)].map(q=>q[1]))}
test('every panel and tool sign has a drawing',()=>{
  const known=new Set([...table(read('ui.js'),'const paths={'),...table(read('studiopanel.js'),'const strokes={')])
  const list=read('panels.js').match(/const list=\[\['chat'.*\]\]/)[0],used=[...list.matchAll(/\['[^']*','[^']*','([^']*)'\]/g)].map(q=>q[1])
  used.push(...[...read('app.js').matchAll(/\['computers','[^']*','([^']*)'\]/g)].map(q=>q[1]))
  const tools=read('app.js').match(/const tools=\[.*\]\]/)[0];used.push(...[...tools.matchAll(/\['([^']*)','/g)].map(q=>q[1]))
  assert.ok(used.length>18);assert.deepEqual(used.filter(name=>!known.has(name)),[])
})
