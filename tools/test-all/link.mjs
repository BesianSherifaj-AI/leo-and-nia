// Link ESM exports without executing the browser modules.
import {SourceTextModule} from 'node:vm'
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
const base=pathToFileURL(process.cwd()+'/egg/web/'), modules=new Map()
function load(specifier,from={identifier:base.href}){
  const url=new URL(specifier,from.identifier)
  assert(url.href.startsWith(base.href), 'nonlocal import in '+from.identifier)
  const key=url.href
  if(!modules.has(key))modules.set(key,new SourceTextModule(readFileSync(url,'utf8'),{identifier:key}))
  return modules.get(key)
}
for(const file of ['index.html','live.html']){
  const text=readFileSync(new URL(file,base),'utf8')
  for(const [,asset] of text.matchAll(/(?:src|href)="\/([^"?]+\.(?:js|css))"/g)){
    if(asset.endsWith('.js')) load(asset)
    else readFileSync(new URL(asset,base))
  }
}
for(const file of ['worker.js','app.js','live.js','scene.js','worldeditor.js'])load(file)
for(const mod of modules.values())if(mod.status==='unlinked')await mod.link(load)
assert([...modules.values()].every(m=>m.status==='linked'))
console.log(modules.size,'local JS modules linked without execution')
