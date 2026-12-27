import assert from 'node:assert/strict'
import {readFile,readdir,writeFile} from 'node:fs/promises'
import {dirname,join,relative,resolve} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {languages,isRaw,raw,setLanguage,translate,getLanguage} from '../../web/lang.js'

const here=dirname(fileURLToPath(import.meta.url))
const web=resolve(here,'../../web'),langDir=join(web,'lang')
const decode=s=>s.replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&nbsp;/g,' ')
const human=s=>s.length<=160&&!/[\r\n#{}<>\\_$=;\[\]|`]/u.test(s)&&/^[\p{L}\p{M}\p{N}\s.,?!:'"()&+%/-]+$/u.test(s)&&(/^[\p{Lu}\p{Lt}]/u.test(s)||/[^\x00-\x7f]/u.test(s)||/[?!]/u.test(s))
function literalValue(raw){
  const q=raw[0],body=raw.slice(1,-1)
  if(q==='"'){try{return JSON.parse(raw)}catch{}}
  return body.replace(/\\([\\'"`])/g,'$1').replace(/\\n/g,'\n').replace(/\\r/g,'\r').replace(/\\t/g,'\t').replace(/\\u\{([\da-f]+)\}/gi,(_,hex)=>String.fromCodePoint(parseInt(hex,16))).replace(/\\u([\da-f]{4})/gi,(_,hex)=>String.fromCharCode(parseInt(hex,16))).replace(/\\x([\da-f]{2})/gi,(_,hex)=>String.fromCharCode(parseInt(hex,16)))
}
function lex(source){
  const out=[];let i=0
  while(i<source.length){
    const c=source[i],n=source[i+1]
    if(/\s/.test(c)){i++;continue}
    if(c==='/'&&n==='/'){i+=2;while(i<source.length&&source[i]!=='\n')i++;continue}
    if(c==='/'&&n==='*'){i+=2;while(i<source.length&&!(source[i]==='*'&&source[i+1]==='/'))i++;i+=2;continue}
    if(c==='\''||c==='"'||c==='`'){
      const start=i++,quote=c;let escaped=false,interpolated=false
      while(i<source.length){
        const x=source[i]
        if(escaped){escaped=false;i++;continue}
        if(x==='\\'){escaped=true;i++;continue}
        if(quote==='`'&&x==='$'&&source[i+1]==='{')interpolated=true
        if(x===quote){i++;break}i++
      }
      const raw=source.slice(start,i)
      out.push({type:'string',value:interpolated?null:literalValue(raw),start,end:i});continue
    }
    if(/[\p{L}_$]/u.test(c)){
      const start=i++;while(i<source.length&&/[\p{L}\p{N}_$]/u.test(source[i]))i++
      out.push({type:'id',value:source.slice(start,i),start,end:i});continue
    }
    out.push({type:'punct',value:c,start:i,end:++i})
  }
  return out
}
function argsAt(tokens,open){
  const args=[];let start=open+1,round=0,curly=0,square=0
  for(let i=open+1;i<tokens.length;i++){
    const v=tokens[i].value
    if(v===')'&&!round&&!curly&&!square){args.push([start,i]);return args}
    if(v===','&&!round&&!curly&&!square){args.push([start,i]);start=i+1;continue}
    if(v==='(')round++;else if(v===')')round--
    else if(v==='{')curly++;else if(v==='}')curly--
    else if(v==='[')square++;else if(v===']')square--
  }
  return []
}
const oneString=(tokens,[a,b])=>b===a+1&&tokens[a]?.type==='string'?tokens[a].value:null
function callStrings(source,file,add,scanPhrases=false){
  const tokens=lex(source),names=new Set(['h','text','button','field','group','note','row','sure','toast','alert','confirm','slider','toggle','pick','line','color','segments','chips'])
  for(let i=0;i<tokens.length-1;i++){
    if(tokens[i].type!=='id'||!names.has(tokens[i].value)||tokens[i+1].value!=='(')continue
    const args=argsAt(tokens,i+1),name=tokens[i].value
    if(name==='toggle'&&args.length<3)continue
    const take=idx=>{if(args[idx]){const value=oneString(tokens,args[idx]);if(value!==null)add(value,file,true)}}
    if(name==='h'){
      const [props,...kids]=args.slice(1)
      if(props){
        for(let j=props[0];j<props[1]-2;j++){
          const key=tokens[j].value
          if(tokens[j+1].value===':'&&['title','placeholder','aria-label','aria-description','aria-valuetext','alt'].includes(key)&&tokens[j+2].type==='string')add(tokens[j+2].value,file,true)
        }
      }
      for(const arg of kids){const value=oneString(tokens,arg);if(value!==null)add(value,file)}
    }else if(name==='text')take(1)
    else if(name==='sure'){take(0);take(2)}
    else if(['toast','alert','confirm'].includes(name))take(0)
    else if(['slider','toggle','pick','line','color','segments','chips'].includes(name)){
      take(name==='segments'?3:0)
      for(const [a,b] of args.slice(0,2))for(let j=a;j<b;j++){
        if(tokens[j].value==='['&&tokens[j+1]?.type==='string'&&tokens[j+2]?.value===','&&tokens[j+3]?.type==='string')add(tokens[j+3].value,file,true)
      }
    }else{
      take(0)
      if(name==='note'||name==='row')for(let j=1;j<args.length;j++)take(j)
    }
  }
  for(let i=0;i<tokens.length-2;i++){
    const key=tokens[i].value
    if(['label','title','placeholder','aria-label','aria-description','aria-valuetext','alt','caption','hint','message'].includes(key)&&tokens[i+1].value===':'&&tokens[i+2].type==='string')add(tokens[i+2].value,file,true)
  }
  if(scanPhrases)for(const token of tokens)if(token.type==='string'&&token.value&&human(token.value))add(token.value,file)
}
async function importedFiles(){
  const seen=new Set(),pending=[join(web,'app.js')]
  while(pending.length){
    const file=pending.pop();if(seen.has(file))continue;seen.add(file)
    const source=await readFile(file,'utf8')
    for(const match of source.matchAll(/(?:import|export)\s+(?:[^;]*?\s+from\s*)?["'](\.\/[^"']+)["']/g)){
      const target=resolve(dirname(file),match[1])
      if(target.startsWith(web)&&!relative(web,target).split(/[\\/]/).includes('vendor')&&target.endsWith('.js'))pending.push(target)
    }
  }
  return [...seen].sort()
}
export async function collectStudioStrings(){
  const found=new Map(),add=(value,file,force=false)=>{
    const text=String(value).trim()
    const codeSample=/^[{[]\s*["'][\w-]+["']\s*:/u.test(text)
    if(!text||codeSample||(!force&&!human(text)))return
    if(!found.has(text))found.set(text,new Set())
    found.get(text).add(relative(web,file).replaceAll('\\','/'))
  }
  const files=await importedFiles()
  for(const file of files){
    const source=await readFile(file,'utf8')
    const studioModule=file===join(web,'app.js')||/(?:from\s*)["']\.\/ui\.js["']/.test(source)
    if(studioModule)callStrings(source,file,add,true)
  }
  const htmlFiles=[]
  for(const name of ['studio.html','index.html']){
    const file=join(web,name)
    try{await readFile(file,'utf8');htmlFiles.push(file);if(name==='studio.html')break}catch{}
  }
  for(const file of htmlFiles){
    const source=await readFile(file,'utf8')
    for(const match of source.matchAll(/(?:title|placeholder|aria-label|aria-description|alt)=["']([^"']*)["']/gi))add(decode(match[1]),file,true)
    for(const match of source.matchAll(/>([^<>]+)</g))add(decode(match[1]),file,true)
  }
  return found
}
const placeholders=text=>[...String(text).matchAll(/\{(\d+)\}/g)].map(match=>match[1]).sort().join(',')
const reportMissing=(file,missing,found)=>missing.map(key=>`${file}: ${key} (${[...found.get(key)].join(', ')})`)

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const found=await collectStudioStrings(),englishFile=join(langDir,'en.json')
  if(process.argv.includes('--write-english')){
    await writeFile(englishFile,JSON.stringify(Object.fromEntries([...found.keys()].sort().map(key=>[key,key])),null,2)+'\n','utf8')
    console.log(`English keys written: ${found.size}`)
  }else{
    const files=(await readdir(langDir)).filter(name=>name.endsWith('.json')).sort()
    assert.ok(files.includes('en.json'),'English key file is missing')
    assert.equal(languages.length,20,'the studio must list all 20 requested languages')
    assert.equal(new Set(languages.map(({code})=>code)).size,20,'language codes must be unique')
    assert.equal(languages.find(({code})=>code==='ar')?.dir,'rtl','Arabic must use right-to-left layout')
    assert.equal(languages.find(({code})=>code==='es')?.name,'Español','language names must keep their native spelling')
    assert.equal(languages.find(({code})=>code==='ru')?.name,'Русский','non-Latin language names must be intact')
    assert.equal(isRaw(raw('foreign')),true,'raw text marker is not recognized')
    const oldFetch=globalThis.fetch,oldDocument=globalThis.document,oldFilter=globalThis.NodeFilter,requests=[]
    try{
      globalThis.fetch=async url=>{
        const path=new URL(url).pathname;requests.push(path)
        return path.endsWith('/fr.json')?{ok:true,json:async()=>({'Hello {0}':'Bonjour {0}'})}:{ok:false}
      }
      await setLanguage('fr')
      assert.equal(translate('Hello {0}','Nia'),'Bonjour Nia','translated patterns must keep values')
      assert.equal(translate('Missing text'),'Missing text','missing keys must stay English')
      assert.equal(translate(raw('Room')),'Room','raw text must bypass translation')
      const makeElement=tag=>({nodeType:1,tagName:tag,attributes:Object.create(null),children:[],style:{setProperty(){}},setAttribute(key,value){this.attributes[key]=String(value)},getAttribute(key){return this.attributes[key]??null},hasAttribute(key){return Object.hasOwn(this.attributes,key)},append(...kids){this.children.push(...kids)},get textContent(){return this._text??this.children.map(k=>k.nodeValue??k.textContent??'').join('')},set textContent(value){this._text=String(value);this.children=[]}})
      const staticText={nodeType:3,nodeValue:'Hello {0}'},staticButton=makeElement('button')
      staticButton.nodeType=1;staticButton.setAttribute('title','Hello {0}')
      const nodes=[staticText,staticButton],filter={SHOW_ELEMENT:1,SHOW_TEXT:4},html=makeElement('html')
      globalThis.NodeFilter=filter
      globalThis.document={nodeType:9,documentElement:html,defaultView:{NodeFilter:filter},createTreeWalker(){let i=0;return{nextNode:()=>nodes[i++]||null}},createElement:makeElement,createTextNode:value=>({nodeValue:String(value)})}
      const ui=await import('../../web/ui.js')
      assert.equal(staticText.nodeValue,'Bonjour {0}','studio.html text must translate')
      assert.equal(staticButton.getAttribute('title'),'Bonjour {0}','studio.html titles must translate')
      const made=ui.h('button',{title:'Hello {0}','aria-label':'Hello {0}'},'Hello {0}')
      nodes.push(made)
      assert.equal(made.children[0].nodeValue,'Bonjour {0}','h must translate child text')
      assert.equal(made.getAttribute('aria-label'),'Bonjour {0}','h must translate aria labels')
      const rawNode=ui.h('span',null,ui.raw('Hello {0}'))
      nodes.push(rawNode)
      assert.equal(rawNode.children[0].nodeValue,'Hello {0}','raw child text must bypass translation')
      const input=makeElement('input');input.value='draft'
      assert.equal(ui.h('label',null,input).children[0],input,'h must keep control nodes as nodes')
      ui.text(made,'Hello {0}','Nia')
      assert.equal(made.textContent,'Bonjour Nia','text must format translated patterns')
      await setLanguage('ar')
      assert.equal(getLanguage(),'ar','the selected language must persist after a missing file')
      assert.equal(html.dir,'rtl','Arabic must switch the studio direction')
      assert.equal(staticText.nodeValue,'Hello {0}','switching must update static studio text')
      assert.equal(staticButton.getAttribute('title'),'Hello {0}','switching must update static titles')
      assert.equal(made.textContent,'Hello Nia','switching must keep values in translated patterns')
      assert.deepEqual(requests.map(path=>path.split('/').at(-1)),['fr.json','ar.json'],'only the selected language file may load')
    }finally{
      globalThis.fetch=oldFetch
      if(oldDocument===undefined)delete globalThis.document;else globalThis.document=oldDocument
      if(oldFilter===undefined)delete globalThis.NodeFilter;else globalThis.NodeFilter=oldFilter
    }
    for(const file of files){
      const data=JSON.parse(await readFile(join(langDir,file),'utf8'))
      assert.ok(data&&typeof data==='object'&&!Array.isArray(data),`${file} must contain a string map`)
      for(const [key,value] of Object.entries(data)){
        assert.equal(typeof value,'string',`${file}: ${key} must map to a string`)
        assert.equal(placeholders(value),placeholders(key),`${file}: placeholder mismatch for ${key}`)
      }
      const missing=[...found.keys()].filter(key=>!Object.hasOwn(data,key))
      if(missing.length)console.error(reportMissing(file,missing,found).join('\n'))
      assert.equal(missing.length,0,`${file} misses ${missing.length} studio strings`)
      const extra=Object.keys(data).filter(key=>!found.has(key))
      if(extra.length)console.error(extra.map(key=>`${file}: unused key ${key}`).join('\n'))
      assert.equal(extra.length,0,`${file} has ${extra.length} strings outside the studio source`)
    }
    const en=JSON.parse(await readFile(englishFile,'utf8'))
    for(const [key,value] of Object.entries(en))assert.equal(value,key,`English key must map to itself: ${key}`)
    console.log(`Studio strings: ${found.size}; language files checked: ${files.length}`)
  }
}
