import assert from 'node:assert/strict'
import {readFile,readdir,writeFile} from 'node:fs/promises'
import {gzipSync} from 'node:zlib'
import {test} from 'node:test'
import {date,dateMessage,getLanguage,languages,localize,matchLanguage,msg,number,preferredLanguage,setLanguage,startLanguage,t} from '../web/lang.js'

const web=new URL('../web/',import.meta.url),dir=new URL('./lang/',web)
const codes='en sq de it es fr pt nl pl ro el tr ru uk ar hi id vi zh-Hans ja ko'.split(' ')
const read=async url=>new TextDecoder('utf-8',{fatal:true}).decode(await readFile(url))
const english=JSON.parse(await read(new URL('en.json',dir)))
const keys=Object.keys(english).sort()
const placeholders=value=>[...value.matchAll(/\{(\w+)\}/g)].map(([,name])=>name).sort()
const invariant={
  // Product names, loanwords and identically spelled words in the target language.
  sq:'Auto|Arena',de:'The Egg · Studio|Layouts|Leo & Nia · Live|Chat|Stream|Name|Computer|Garage|Block|Links|Orbit|Terminal|Album|Arena|Hand|Outfit|Radio|Tempo|Form|Material',
  es:'Chat|No|Piano|Terminal|Base|Arena|Idea|Inventor|Radio|Tempo|Material',fr:'Message…|Message|Pause|Piano|Garage|Votes|Habitat|Terminal|Conversations|Base|Auto|Gadgets|Messages|Album|Application|Copies|Imagination|Latitude|Longitude|Radio|Tempo|Source|Machines|Relations',
  id:'Chat|Model|Piano|Program|Orbit|Habitat|Terminal|Keyboard|Album|Arena|Radio|Target|Tempo|Material',it:'The Egg · Studio|Chat|No|Computer|Garage|Habitat|Password|Base|Album|Arena|Idea|Mix|Radio|Tempo',
  nl:'The Egg · Studio|Camera|Leo & Nia · Live|Chat|Stream|Model|Piano|Computer|Garage|Focus|Links|Open {panel}|Computers|Terminal|Model offline|High five|Album|Arena|Hand|Object|Outfit|Radio|Tempo|Machines',
  pl:'The Egg · Studio|Model|Program|Terminal|Model offline|Auto|Album|Arena|Radio|Tempo',pt:'Chat|Piano|Habitat|Terminal|Base|Arena|Inventor|Latitude|Longitude|Material',
  ro:'Model|Program|Habitat|Terminal|Model offline|Auto|Album|Fabricator|Radio|Tempo|Material',tr:'Model|Program|Terminal|Arena|Tempo',vi:'Album'
}
const buttonKeys='Add|Remove|Save|Save and close|Open|Close|Stop everyone|Set free|Send privately|Send publicly|Help|Search|Order|Ask|Select|Move|Build|Step in|Step out|Follow|Full screen|Save report|Call everybody|Change password|Upload|Refresh|Start|Stop|Pause|Resume|Reset|Delete|Apply outfit|Apply hair|Cancel|Next|Previous|Add an animal|Open materials|Give base|Clear drawing'.split('|')
const glyphWidth=char=>/\p{Mark}/u.test(char)?0:/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(char)?14:/\s/u.test(char)?4:/[ilI.,’']/u.test(char)?4.5:8.5
const width=value=>[...value].reduce((sum,char)=>sum+glyphWidth(char),0)

test('all catalogs have matching safe messages and fit the transfer and panel budgets',async()=>{
  assert.deepEqual(languages.map(entry=>entry.code),codes)
  assert.deepEqual(languages.filter(entry=>entry.dir==='rtl').map(entry=>entry.code),['ar'])
  assert.deepEqual((await readdir(dir)).filter(name=>name.endsWith('.json')).sort(),codes.map(code=>code+'.json').sort())
  for(const code of codes){
    const raw=await read(new URL(`${code}.json`,dir)),data=JSON.parse(raw)
    assert.deepEqual(Object.keys(data).sort(),keys,`${code} keys`)
    assert.equal([...raw.matchAll(/^  "(?:[^"\\]|\\.)+":/gm)].length,keys.length,`${code} duplicate keys`)
    assert.ok(gzipSync(raw).length<25*1024,`${code} gzip budget`)
    const terms=new Set((invariant[code]||'').split('|'))
    for(const key of keys){
      const forms=data[key],plural=typeof english[key]!=='string'
      if(plural){
        assert.ok(forms&&typeof forms==='object'&&!Array.isArray(forms),`${code}: ${key} plural object`)
        assert.deepEqual(Object.keys(forms).sort(),new Intl.PluralRules(code).resolvedOptions().pluralCategories.sort(),`${code} plurals`)
      }else assert.equal(typeof forms,'string',`${code}: ${key} string`)
      for(const value of plural?Object.values(forms):[forms]){
        assert.ok(typeof value==='string'&&value.trim()&&!value.includes('\uFFFD'),`${code}: ${key} text`)
        assert.doesNotMatch(value,/<\/?[a-z!][^>]*>/i,`${code}: ${key} markup`)
        assert.deepEqual(placeholders(value),placeholders(key),`${code}: ${key} placeholders`)
        assert.ok(code==='en'||value!==key||key==='The Egg'||terms.has(key),`${code}: unchanged English ${key}`)
      }
    }
    for(const key of buttonKeys)assert.ok(width(data[key])+32<=244,`${code}: ${key} panel width`)
  }
})

test('browser choice, lazy loading, plural rules, fallback, live text and RTL',async()=>{
  const saved=new Map(),seen=[]
  const attr=()=>({nodeType:1,attributes:new Map(),setAttribute(key,value){this.attributes.set(key,value)},hasAttribute(key){return this.attributes.has(key)}})
  const html=attr(),host=attr(),choice=attr(),label={nodeType:3,data:''},shadowLabel={nodeType:3,data:''}
  const initial={...attr(),dataset:{i18n:'text'},textContent:'Search'}
  const toggle={...attr(),dataset:{i18n:'title'},getAttribute(){return 'Toggle residents'}}
  host.shadowRoot={nodes:[shadowLabel]};html.nodes=[label,choice,host,initial,toggle]
  choice.setAttribute('data-lang-choice','')
  globalThis.document={documentElement:html,querySelectorAll:()=>[initial,toggle],createTreeWalker(root){let i=0;return {nextNode:()=>root.nodes[i++]}}}
  globalThis.localStorage={getItem:key=>saved.get(key),setItem:(key,value)=>saved.set(key,value)}
  Object.defineProperty(globalThis,'navigator',{value:{languages:['zz','zh-CN','en-GB']},configurable:true})
  const originalFetch=globalThis.fetch
  let release
  globalThis.fetch=async url=>{
    const file=url.pathname.split('/').at(-1);seen.push(file)
    if(file==='it.json')await new Promise(resolve=>{release=resolve})
    if(file==='es.json')return {ok:false}
    return {ok:true,json:async()=>JSON.parse(await read(url))}
  }
  try{
    assert.equal(matchLanguage('pt-BR'),'pt')
    assert.equal(matchLanguage('zh-Hant'),undefined)
    assert.equal(matchLanguage('zh_Hans_SG'),'zh-Hans')
    assert.equal(preferredLanguage(),'zh-Hans')
    localize(label,msg('To {name}',{name:'Leo'}))
    localize(shadowLabel,msg('Phone'))
    await startLanguage()
    assert.deepEqual(seen,['zh-Hans.json'])
    assert.equal(html.dir,'ltr')
    assert.equal(initial.textContent,t('Search'))
    assert.notEqual(initial.textContent,'Search')
    assert.equal(toggle.attributes.get('title'),t('Toggle residents'))
    assert.ok(label.data.includes('Leo'))
    assert.equal(shadowLabel.data,t('Phone'))
    assert.equal(t('An English fallback'),'An English fallback')
    assert.equal(t('To {name}',{name:'{keep}'}).includes('{keep}'),true)
    const slow=setLanguage('it')
    assert.equal(await setLanguage('ar'),true)
    release()
    assert.equal(await slow,false)
    assert.equal(await setLanguage('es'),false)
    assert.equal(getLanguage(),'ar')
    assert.equal(preferredLanguage(),'ar')
    assert.equal(html.dir,'rtl')
    assert.equal(choice.value,'ar')
    assert.equal(initial.textContent,t('Search'))
    assert.equal(number(12345),new Intl.NumberFormat('ar').format(12345))
    const data=JSON.parse(await read(new URL('ar.json',dir)))
    for(const [count,category] of [[0,'zero'],[1,'one'],[2,'two'],[5,'few'],[20,'many'],[100,'other']]){
      assert.equal(t({one:'{count} resident',other:'{count} residents'},{count}),data['{count} residents'][category].replace('{count}',number(count)))
    }
    const when=new Date('2025-03-15T09:20:00Z'),options={dateStyle:'short',timeZone:'UTC'}
    assert.equal(date(when,options),new Intl.DateTimeFormat('ar',options).format(when))
    assert.equal(String(dateMessage(when,options)),date(when,options))
    await setLanguage('en')
    assert.equal(html.dir,'ltr')
    assert.equal(initial.textContent,'Search')
    assert.equal(t({one:'{count} resident',other:'{count} residents'},{count:1}),'1 resident')
    assert.deepEqual(seen,['zh-Hans.json','it.json','ar.json','es.json'])
  }finally{
    globalThis.fetch=originalFetch
    delete globalThis.document
    delete globalThis.localStorage
    delete globalThis.navigator
  }
})

const literal=String.raw`(?:'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*")`
const direct=new RegExp(String.raw`\b(?:button|group|field|note|sure|toast|alert|confirm|slider|toggle|pick|line)\(\s*(${literal})(?=\s*[,\)])`,'g')
const exception={
  'The Egg':'product name','GPU':'hardware abbreviation','RAM':'hardware abbreviation','Ctrl K':'keyboard shortcut',
  'PNG':'file type','SVG':'file type','GLB':'file type','STL':'file type','OBJ':'file type','JSON':'file type',
  'Leo & Nia · Engine':'hidden simulation worker page',
  'zinc or #496981':'material syntax example with a required English input name'
}
const internal={
  'residentpanel.js:Focus':'stable ID selected by the view button',
  'residentpanel.js:Now':'stable ID of the initial resident section'
}
const decode=value=>value.replaceAll('&amp;','&').replaceAll('&#39;',"'").replaceAll('&quot;','"')

test('scan fixed HTML and direct JavaScript UI sinks for visible English',async()=>{
  const findings=[]
  for(const file of await readdir(web)){
    if(!/\.(html|js)$/.test(file))continue
    const source=await read(new URL(file,web))
    if(file.endsWith('.html')){
      const page=source.replace(/<(style|script)\b[^>]*>[\s\S]*?<\/\1>/gi,'')
      for(const [,tag,body] of page.matchAll(/(<[a-z][^>]*>)([^<>]+)</gi)){
        const value=decode(body.trim())
        if(/[A-Za-z]{2}/.test(value)&&!exception[value])assert.match(tag,/data-i18n="[^"]*\btext\b/,`${file}: ${value}`)
      }
      for(const [tag] of page.matchAll(/<[a-z][^>]*>/gi))for(const [,attribute,value] of tag.matchAll(/\b(title|aria-label|placeholder|alt)="([^"]+)"/g)){
        if(/[A-Za-z]{2}/.test(value)&&!exception[value])assert.match(tag,new RegExp(`data-i18n="[^"]*\\b${attribute}\\b`),`${file}: ${value}`)
      }
    }else if(/from '\.\/ui\.js'|phonepanel\.js$/.test(source+'\n'+file)){
      for(const match of source.matchAll(direct)){
        const value=match[1].slice(1,-1)
        if(!/^[A-Za-z][\p{L}\p{N} .…?!,'’:/()+-]*$/u.test(value)||exception[value])continue
        // CSS class names and layout identifiers are part of the UI's behavior.
        if(/\b(?:classList|layout)\.$/.test(source.slice(Math.max(0,match.index-16),match.index)))continue
        if(internal[`${file}:${value}`])continue
        findings.push(`${file}:${source.slice(0,match.index).split('\n').length}\t${value}`)
      }
    }
  }
  assert.ok([...('button(\'Example\', run)').matchAll(direct)].length)
  assert.ok(![...('button(msg(\'Example\'), run)').matchAll(direct)].length)
  if(process.env.EGG_LOCALE_AUDIT)await writeFile(process.env.EGG_LOCALE_AUDIT,findings.join('\n')+'\n')
  assert.deepEqual(findings,[],'visible strings in direct UI calls need localizing')
})
