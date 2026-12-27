// Several files patch the same skin shader by text. A lost target or a name
// used twice makes the whole skin invisible in the browser, so check both here.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import * as T from '../web/vendor/three.module.min.js'
import {skinMaterial} from '../web/skin.js'
import {acquireSurface} from '../web/surface.js'
import {skinBounce} from '../web/skin-bounce.js'

globalThis.fetch=async r=>new Response(await readFile(new URL(r.url||r)))
T.TextureLoader.prototype.loadAsync=async()=>new T.Texture()
const base=new URL('../web/models/',import.meta.url).href
const fits=JSON.parse(await readFile(new URL('../web/models/studio-body.json',import.meta.url)).catch(()=>'null'))
const fit=who=>fits?.[who]?.skin?fits[who]:{skin:{face:'#d9a48c',neck:'#d9a48c'},portraitScale:1,portraitOffset:[0,0,0]}

const type=String.raw`(?:float|int|bool|vec[234]|mat[234])`
// Declarations per scope of main(). Code behind #include is not expanded.
export function twice(source){
  const code=source.slice(source.indexOf('void main()')).replace(/\/\/.*|\/\*[\s\S]*?\*\//g,'')
  const scopes=[new Set()],out=[]
  for(const t of code.matchAll(new RegExp(String.raw`[{}]|(?<=[;{}\n]\s*)\b${type}\s+(\w+)\s*(?==|;|,)`,'g'))){
    if(t[0]==='{')scopes.push(new Set())
    else if(t[0]==='}'){if(scopes.length>1)scopes.pop()}
    else if(scopes.at(-1).has(t[1]))out.push(t[1])
    else scopes.at(-1).add(t[1])
  }
  return out
}
// Text replacements that found nothing, only those with a fixed target.
function compile(m){
  const lib=T.ShaderLib.physical,s={uniforms:T.UniformsUtils.clone(lib.uniforms),vertexShader:lib.vertexShader,fragmentShader:lib.fragmentShader}
  const real=String.prototype.replace,lost=[]
  String.prototype.replace=function(a,b){
    if(this.length>3000&&typeof a==='string'&&!this.includes(a))lost.push(a.slice(0,80))
    return real.call(this,a,b)
  }
  try{m.onBeforeCompile(s,{})}finally{String.prototype.replace=real}
  return {...s,lost}
}

for(const who of ['leo','nia']){
  test(who+' body skin compiles with every patch in place and no name twice',async()=>{
    const surface=await acquireSurface(who,base+'skin-2/')
    const m=new T.MeshPhysicalMaterial({name:'Arms',map:new T.Texture()})
    surface.apply(m,'arms',false)
    skinBounce(m,'Arms',fit(who),who)
    const s=compile(m)
    assert.deepEqual(twice(s.fragmentShader),[])
    // Only Leo has the arm hair shader.
    assert.deepEqual(s.lost.filter(t=>!/PORE_DETAIL/.test(t)&&!(who==='nia'&&t.startsWith('float wide='))),[])
    for(const name of ['fleck','returnLight','dustPore'])assert.match(s.fragmentShader,new RegExp('float '+name+'='),name)
    assert.ok(s.fragmentShader.indexOf('float fleck=')<s.fragmentShader.indexOf('dFdx(fleck)'))
    surface.dispose()
  })
  test(who+' face and neck skin compile with every patch in place and no name twice',()=>{
    for(const part of ['Head','Neck','Scalp']){
      const m=skinMaterial({maps:{name:part,map:new T.Texture()},quality:'high'})
      skinBounce(m,part,fit(who),who)
      const s=compile(m)
      assert.deepEqual(twice(s.fragmentShader),[],part)
      assert.deepEqual(s.lost,[],part)
      assert.match(s.fragmentShader,/float dustPore=/)
    }
  })
}
test('the check itself finds a name used twice, also inside a block',()=>{
  assert.deepEqual(twice('void main(){\n float pore=1.;\n {float a=1.;}\n float a=2.;\n float pore=2.;\n}'),['pore'])
})
