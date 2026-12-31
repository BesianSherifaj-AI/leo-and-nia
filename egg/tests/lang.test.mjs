import assert from 'node:assert/strict'
import {readFile,readdir,writeFile} from 'node:fs/promises'
import {gzipSync} from 'node:zlib'
import {test} from 'node:test'
import {date,dateMessage,getLanguage,languages,localize,matchLanguage,msg,number,preferredLanguage,setLanguage,startLanguage,t} from '../web/lang.js'
import {panelPages} from '../web/panel-pages.js'
import {deskglanceHostKeys} from '../web/deskglance.js'

const web=new URL('../web/',import.meta.url),dir=new URL('./lang/',web)
const codes='en sq de it es fr pt nl pl ro el tr ru uk ar hi id vi zh-Hans ja ko'.split(' ')
const read=async url=>new TextDecoder('utf-8',{fatal:true}).decode(await readFile(url))
const english=JSON.parse(await read(new URL('en.json',dir)))
const keys=Object.keys(english).sort()
const placeholders=value=>[...value.matchAll(/\{(\w+)\}/g)].map(([,name])=>name).sort()
const invariant={
  // Product names, loanwords and identically spelled words in the target language.
  sq:'Auto|Arena',de:'AI World · Studio|Layouts|AI World · Live|Chat|Stream|Name|Computer|Garage|Block|Links|Orbit|Terminal|Album|Arena|Hand|Outfit|Radio|Tempo|Form|Material',
  es:'Chat|No|Piano|Terminal|Base|Arena|Idea|Inventor|Radio|Tempo|Material',fr:'AI World · Studio|Message…|Message|Pause|Piano|Garage|Votes|Habitat|Terminal|Conversations|Base|Auto|Gadgets|Messages|Album|Application|Copies|Imagination|Latitude|Longitude|Radio|Tempo|Source|Machines|Relations',
  id:'AI World · Studio|Chat|Model|Piano|Program|Orbit|Habitat|Terminal|Keyboard|Album|Arena|Radio|Target|Tempo|Material',it:'AI World · Studio|Chat|No|Computer|Garage|Habitat|Password|Base|Album|Arena|Idea|Mix|Radio|Tempo',
  nl:'AI World · Studio|Camera|AI World · Live|Chat|Stream|Model|Piano|Computer|Garage|Focus|Links|Open {panel}|Computers|Terminal|Model offline|High five|Album|Arena|Hand|Object|Outfit|Radio|Tempo|Machines|Code|Database|Wiki|Printer',
  pl:'AI World · Studio|Model|Program|Terminal|Model offline|Auto|Album|Arena|Radio|Tempo',pt:'Chat|Piano|Habitat|Terminal|Base|Arena|Inventor|Latitude|Longitude|Material',
  ro:'AI World · Studio|Model|Program|Habitat|Terminal|Model offline|Auto|Album|Fabricator|Radio|Tempo|Material',tr:'Model|Program|Terminal|Arena|Tempo',vi:'AI World · Studio|Album'
}
// Read by hand: the same word is used in that language.
const sameWords={
  de:"Position (m)|Normal|Engine|Bob|Layout|Studio|Position|Radius|Gujarati|Hindi|Internet|Kannada|Malayalam|Marathi|Odia|Tagalog|Tamil|Telugu|Urdu|Journal|Neon|Countdown|Details|Live",
  es:"Reversible|Inspector|Internet|Local (m)|ERROR|Panel|Normal",
  fr:"Local (m)|Position (m)|CONSOLE|Direct|Normal|2 minutes|24 minutes|48 minutes|8 minutes|96 minutes|10 minutes|20 minutes|30 minutes|5 minutes|Long|Gadget|Machine|Studio|Dimensions|Position|Rotation|code|imports|table|Internet|Match|Angle|Journal|Neon|Table|Question",
  id:"Internet|Edit {name}|Folder|Normal|PRINTER|Bob|Neon|Panel|Studio|Radius|Transfer|orbit|Bengali|Hindi|Kannada|Malayalam|Marathi|Odia|Punjabi|Tagalog|Tamil|Telugu|Thai|Urdu",
  it:"cinema|Internet|CONSOLE|Studio|Neon|Spray",
  nl:"Filters|Effect: {effect}|Labels|CONSOLE|Later|PRINTER|Man|Close-up|Neon|Machine|Studio|west|code|hand|Gujarati|Hindi|Internet|Kannada|Malayalam|Marathi|Odia|Punjabi|Tagalog|Tamil|Telugu|Urdu|Details",
  pl:"Bob|Marker|Neon|Spray|Panel|Studio|Internet|Folder",
  tr:"Risk|Normal|Neon|Panel|Kannada|Malayalam|Odia|Telugu",
  vi:"Internet|Neon|Studio",
  pt:"cinema|Internet|Local (m)|CONSOLE|Normal",
  ro:"cinema|Inspector|Internet|Local (m)|Normal|Bob|Marker|Neon|Studio",
  sq:"Hindi|Internet|Kannada|Odia|Urdu|Neon|Panel|Studio",
  "zh-Hans":"Arch"
}
const buttonKeys='Add|Remove|Save|Save and close|Open|Close|Stop everyone|Set free|Send privately|Send publicly|Help|Search|Order|Ask|Select|Move|Build|Step in|Step out|Follow|Full screen|Save report|Call everybody|Change password|Upload|Refresh|Start|Stop|Pause|Resume|Reset|Delete|Apply outfit|Apply hair|Cancel|Next|Previous|Add an animal|Open materials|Give base|Clear drawing'.split('|')
const glyphWidth=char=>/\p{Mark}/u.test(char)?0:/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(char)?14:/\s/u.test(char)?4:/[ilI.,’']/u.test(char)?4.5:8.5
const width=value=>[...value].reduce((sum,char)=>sum+glyphWidth(char),0)
// The formatting patterns keep units, model names and technical notation as entered.
// The desk labels with a colon are the same loanwords as the plain ones above.
for(const [code,same] of Object.entries({de:'Radio:|Block:',es:'Radio:',id:'Radio:',it:'Radio:',nl:'Machines:|Radio:',pl:'Radio:',ro:'Radio:'}))invariant[code]+='|'+same
const technicalKeys=new Set(['#{id} · {person} · {count} × {name} · {seconds} s','{axes}  ·  {distance} m','Arch Linux','LM Studio','Voxel {number}','{count} s','{length} m','Linux','Hindi','HUD','D','I','X {x} · Y {y} · Z {z} m','gpu-fence','three-async','sync'])
const technical=key=>technicalKeys.has(key)||!/[\p{L}]/u.test(key.replace(/\{\w+\}/g,''))

test('all catalogs have matching safe messages and fit the transfer and panel budgets',async()=>{
  assert.deepEqual(languages.map(entry=>entry.code),codes)
  assert.deepEqual(languages.filter(entry=>entry.dir==='rtl').map(entry=>entry.code),['ar'])
  assert.deepEqual((await readdir(dir)).filter(name=>name.endsWith('.json')).sort(),codes.map(code=>code+'.json').sort())
  for(const code of codes){
    const raw=await read(new URL(`${code}.json`,dir)),data=JSON.parse(raw)
    const missing=keys.filter(key=>!Object.hasOwn(data,key)),extra=Object.keys(data).filter(key=>!Object.hasOwn(english,key))
    assert.equal(missing.length+extra.length,0,`${code}: ${missing.length} missing keys, ${extra.length} extra keys`)
    assert.equal([...raw.matchAll(/^  "(?:[^"\\]|\\.)+":/gm)].length,keys.length,`${code} duplicate keys`)
    // One catalog is loaded, for the chosen language only. The budget went from 48 to 56 KiB
    // with the Day 0 repairs, which added about 130 texts (Greek reached 48.5 KiB), and to 68 KiB
    // with the spatial HUD, which added 248 (Greek reached 59.9 KiB).
    assert.ok(gzipSync(raw).length<68*1024,`${code} gzip budget`)
    const terms=new Set(((invariant[code]||'')+'|'+(sameWords[code]||'')).split('|'))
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
        assert.ok(code==='en'||value!==key||key==='The Egg'||key==='AI World'||technical(key)||terms.has(key),`${code}: unchanged English ${key}`)
      }
    }
    for(const key of buttonKeys)assert.ok(width(data[key])+32<=244,`${code}: ${key} panel width`)
  }
})

test('host deskglance messages are present with matching placeholders',async()=>{
  for(const key of deskglanceHostKeys){
    assert.ok(Object.hasOwn(english,key),`English catalog missing deskglance key: ${key}`)
    for(const code of codes){
      const data=JSON.parse(await read(new URL(`${code}.json`,dir)))
      assert.ok(Object.hasOwn(data,key),`${code}: missing deskglance key ${key}`)
      const values=typeof data[key]==='string'?[data[key]]:Object.values(data[key])
      for(const value of values)assert.deepEqual(placeholders(value),placeholders(key),`${code}: ${key} placeholders`)
    }
  }
})

test('browser choice, lazy loading, plural rules, fallback, live text and RTL',async()=>{
  const saved=new Map(),seen=[]
  const attr=()=>({nodeType:1,attributes:new Map(),setAttribute(key,value){this.attributes.set(key,value)},hasAttribute(key){return this.attributes.has(key)}})
  const html=attr(),host=attr(),choice=attr(),label={nodeType:3,data:''},shadowLabel={nodeType:3,data:''}
  const initial={...attr(),dataset:{i18n:'text'},textContent:'Search'}
  const toggle={...attr(),dataset:{i18n:'title'},getAttribute(){return 'Toggle residents'}}
  const cache={...attr(),nodes:[],replaceChildren(...nodes){this.nodes=nodes}}
  const cached={nodeType:3,data:''}
  const pages=panelPages(id=>({nodes:[id==='cached'?localize(cached,msg('Phone')):{nodeType:3}],enter(){},leave(){},refresh(){}}),()=>null)
  host.shadowRoot={nodes:[shadowLabel]};html.nodes=[label,choice,host,initial,toggle,cache]
  choice.setAttribute('data-lang-choice','')
  globalThis.document={documentElement:html,querySelectorAll:()=>[initial,toggle],createTreeWalker(root){
    function* walk(nodes){for(const node of nodes||[]){yield node;yield* walk(node.nodes)}}
    const nodes=walk(root.nodes);return {nextNode:()=>nodes.next().value}
  }}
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
    pages.open('cached',cache)
    const cachedInChinese=cached.data
    assert.equal(cachedInChinese,t('Phone'))
    pages.open('another',cache)
    const slow=setLanguage('it')
    assert.equal(await setLanguage('ar'),true)
    assert.equal(cached.data,cachedInChinese)
    pages.open('cached',cache)
    assert.equal(cache.nodes[0],cached)
    assert.equal(cached.data,t('Phone'))
    assert.notEqual(cached.data,cachedInChinese)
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
    assert.equal(cached.data,'Phone')
    assert.deepEqual(seen,['zh-Hans.json','it.json','ar.json','es.json'])
  }finally{
    pages.dispose()
    globalThis.fetch=originalFetch
    delete globalThis.document
    delete globalThis.localStorage
    delete globalThis.navigator
  }
})

const literal=String.raw`(?:'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*")`
const direct=new RegExp(String.raw`\b(?:button|group|field|note|sure|toast|alert|confirm|slider|toggle|pick|line)\(\s*(${literal})(?=\s*[,\)])`,'g')
const exception={
  'The Egg':'name of the house','AI World':'product name','PRIVATE Director':'window name, the same in every language','LM Studio':'product name',Leo:'resident name',Nia:'resident name',
  'GPU':'hardware abbreviation','RAM':'hardware abbreviation','Ctrl K':'keyboard shortcut',
  'PNG':'file type','SVG':'file type','GLB':'file type','STL':'file type','OBJ':'file type','JSON':'file type',
  'AI World · Engine':'hidden simulation worker page',
  'zinc or #496981':'material syntax example with a required English input name'
}
const internal={
  'residentpanel.js:Focus':'stable ID selected by the view button',
  'residentpanel.js:Now':'stable ID of the initial resident section'
}
const decode=value=>value.replaceAll('&amp;','&').replaceAll('&#39;',"'").replaceAll('&quot;','"')
const jsString=String.raw`(?:${literal}|\x60(?:[^\x60\\]|\\.)*\x60)`
const asLiteral=new RegExp(`^${jsString}$`)
const literalValue=value=>value.slice(1,-1).replace(/\\(?:u([a-f\d]{4})|x([a-f\d]{2})|(.))/gi,(_,unicode,byte,char)=>
  unicode||byte?String.fromCharCode(parseInt(unicode||byte,16)):({n:'\n',r:'\r',t:'\t'}[char]??char))

// Split control arguments and option pairs while ignoring commas inside callbacks and strings.
function parts(source,start){
  const tokens=new RegExp(String.raw`${jsString}|//[^\n]*|/\*[\s\S]*?\*/|[()[\]{},]`,'g')
  const closes={'(':')','[':']','{':'}'},stack=[]
  const result=[]
  tokens.lastIndex=start
  for(let token; (token=tokens.exec(source));){
    const value=token[0]
    if(closes[value])stack.push(closes[value])
    else if(value===stack.at(-1))stack.pop()
    else if(!stack.length&&/[),\]}]/.test(value[0])&&value.length===1){
      result.push(source.slice(start,token.index).trim())
      if(value!==',')return result
      start=tokens.lastIndex
    }
  }
  return result
}

function unlocalizedControls(source){
  const findings=[]
  const add=(kind,value,where)=>{
    if(value&&asLiteral.test(value)&&/[A-Za-z]{2}/.test(literalValue(value))&&!exception[literalValue(value)])findings.push({kind,value:literalValue(value),where})
  }
  const options=(value,where)=>{
    if(value?.[0]!=='[')return
    for(const choice of parts(value,1))if(choice[0]==='[')add('option label',parts(choice,1)[1],where)
  }
  for(const call of source.matchAll(/\b(pick|toggle|slider|line|segments|chips|sure|field|h)\(/g)){
    const args=parts(source,call.index+call[0].length),kind=call[1]
    if(kind==='slider'){
      add('slider name',args[0],call.index)
      if(args[1]?.[0]==='{')for(const prop of parts(args[1],1)){
        if(/^note\s*:/.test(prop))add('slider hint',prop.replace(/^note\s*:\s*/,''),call.index)
        if(/^show\s*:.*?=>/s.test(prop)){
          const body=prop.replace(/^show\s*:.*?=>\s*/s,'')
          add('slider display',body,call.index)
        }
      }
    }
    if(kind==='pick'||kind==='segments'||kind==='chips')options(args[kind==='pick'?1:0],call.index)
    if(kind==='pick'||kind==='line')add(`${kind} hint`,args[4],call.index)
    if(kind==='toggle')add('toggle hint',args[3],call.index)
    if(kind==='field')add('field hint',args[2],call.index)
    if(kind==='sure')add('confirmation',args[2],call.index)
    if(kind==='h'&&/^['"]option['"]$/.test(args[0]))add('option label',args[2],call.index)
  }
  return findings
}

function textLookups(source){
  return [...source.matchAll(/\.(?:find(?:Index|Last)?|filter|some)\([^\n;]*(?:\b(?:textContent|innerText)\b[^\n;]*(?:===?|startsWith\(|includes\([^\n;]*|\.match\()|\.test\([^\n;]*\b(?:textContent|innerText)\b)|querySelector(?:All)?\([^\n;]*\[title\s*[*^$|~]?=/g)]
    .filter(match=>!match[0].includes('toLocaleLowerCase().includes(term)'))
}

function messageKeys(source){
  const helpers=['msg']
  for(const [,names] of source.matchAll(/import\s*\{([^}]+)\}\s*from\s*['"][^'"]*\blang\.js['"]/g)){
    for(const name of names.split(',')){
      const match=name.trim().match(/^(msg|t)(?:\s+as\s+(\w+))?$/)
      if(match)helpers.push(match[2]||match[1])
    }
  }
  const calls=new RegExp(String.raw`(?<![\w.])(?:${helpers.join('|')})\(\s*(?:(\{[^\n]*?\bother\s*:\s*)?(${jsString}))`,'g')
  return [...source.matchAll(calls)].filter(match=>!match[2].includes('${')).map(match=>[literalValue(match[2]),match.index])
}

test('options, slider names and displays, control hints and confirmations are localized',async()=>{
  const examples=["pick(msg('Size'),[['big','Large']],get,set,'Choose one')", "toggle(msg('Sound'),get,set,'Turn sound on')",
    "slider('Distance',{min:0,max:5,show:v=>`${v} blocks`,note:'Distance travelled'})", "sure(msg('Remove'),run,'Really?')", "h('option',{value:'stay'},'Stay')"]
  assert.deepEqual(examples.flatMap(value=>unlocalizedControls(value).map(finding=>finding.kind)),
    ['option label','pick hint','toggle hint','slider name','slider display','slider hint','confirmation','option label'])
  const offenders=[]
  for(const file of await readdir(web))if(file.endsWith('.js')){
    const code=await read(new URL(file,web))
    if(!code.includes('./ui.js')&&!/^(?:phonepanel|layout|voiceoffer)\.js$/.test(file))continue
    for(const {kind,value,where} of unlocalizedControls(code))offenders.push(`${file}:${code.slice(0,where).split('\n').length} ${kind}: ${value}`)
  }
  assert.deepEqual(offenders,[])
})

test('button and heading lookups use identifiers that survive a language switch',async()=>{
  assert.equal(textLookups("[...root.querySelectorAll('button')].find(b=>b.textContent==='Open')").length,1)
  assert.equal(textLookups("root.querySelector('[title=Open]')").length,1)
  assert.equal(textLookups("buttons.find(b=>/^Open/.test(b.textContent))").length,1)
  const findings=[]
  const tests=new URL('./',import.meta.url)
  for(const [root,dirs] of [[web,['']], [tests,['','lab/','lab/make/wear/','lab/make/wear/gate/']]])for(const dir of dirs){
    for(const file of await readdir(new URL(dir,root)))if(/\.(?:html|m?js)$/.test(file)&&file!=='lang.test.mjs'){
      const source=await read(new URL(dir+file,root))
      for(const match of textLookups(source))findings.push(`${dir}${file}:${source.slice(0,match.index).split('\n').length} ${match[0]}`)
    }
  }
  assert.deepEqual(findings,[])
})

test('fixed message calls, localized markup and voice UI entries exist in the catalog',async()=>{
  assert.deepEqual(messageKeys("import {t as tr} from './lang.js'; msg('Missing'); tr({one:'One',other:'Many'}, {count:2})").map(([value])=>value),['Missing','Many'])
  const findings=[]
  // The HUD joins readings with patterns such as '{kind} · {age}'. They hold no word, so they are the same everywhere.
  const check=(key,at)=>{if(key&&!Object.hasOwn(english,key)&&!(at.startsWith('hud/')&&technical(key)))findings.push(`${at}: ${key}`)}
  const pages=[...await readdir(web),...(await readdir(new URL('hud/',web))).map(name=>'hud/'+name)]
  for(const file of pages)if(/\.(?:js|html)$/.test(file)){
    const source=await read(new URL(file,web))
    if(file!=='lang.js')for(const [key,index] of messageKeys(source))check(key,`${file}:${source.slice(0,index).split('\n').length}`)
    for(const match of source.matchAll(/<([a-z][\w-]*)\b([^<>]*?\bdata-i18n=(['"])([^'"]+)\3[^<>]*?)>([^<>]*)/gi)){
      for(const attr of match[4].split(' ')){
        const value=attr==='text'?match[5].trim():match[2].match(new RegExp(String.raw`\b${attr}=(['"])([\s\S]*?)\1`))?.[2]
        if(value&&!value.includes('${'))check(decode(value),file)
      }
    }
  }
  assert.deepEqual(findings,[])
})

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

// A real run: desk.js imported t for its labels while its frame function holds the time in a
// local t, so drawing the desk threw “t is not a function” and the eyes of both closed.
test('no file that imports t hides it behind a local of the same name',async()=>{
  const {readdir,readFile}=await import('node:fs/promises')
  const dir=new URL('../web/',import.meta.url),bad=[]
  for(const file of await readdir(dir)){
    if(!file.endsWith('.js'))continue
    const code=await readFile(new URL(file,dir),'utf8')
    if(!/import \{[^}]*(?<![\w$])t(?![\w$]| as )[^}]*\} from '\.\/lang\.js'/.test(code))continue
    if(/\b(?:const|let|var)\s+(?:[^;=\n]*,\s*)?t\s*=/.test(code)||/\b(?:const|let|var)\s+t\s*=/.test(code))bad.push(file)
  }
  assert.deepEqual(bad,[])
})

test('resident hand labels bind complete messages and substitute the item name',async()=>{
  const messages=messageKeys(await read(new URL('panels.js',web))).map(([key])=>key)
  for(const hand of ['Right','Left']){
    for(const status of ['free','working','posed','holding {item}'])
      assert.ok(messages.includes(hand+' hand is '+status),hand+' hand '+status)
    assert.match(english[hand+' hand is holding {item}'],/\{item\}/)
  }
})

// Icon buttons have no visible words: their name is all a screen reader gets.
test('icon buttons and fixed aria labels are localized',async()=>{
  const findings=[]
  for(const file of await readdir(web))if(file.endsWith('.js')){
    const code=await read(new URL(file,web))
    if(!code.includes("'./ui.js'"))continue
    for(const call of code.matchAll(/(?<![\w.])small\('/g)){
      const title=parts(code,call.index+6)[2]
      if(/^'/.test(title||''))findings.push(`${file}: ${title}`)
    }
    for(const [,value] of code.matchAll(/'aria-label':('[A-Z][^']+')/g))findings.push(`${file}: ${value}`)
  }
  assert.deepEqual(findings,[])
})

test('every page carries the product name AI World',async()=>{
  for(const page of ['index','live','screen','journal','worker'])
    assert.match(await read(new URL(page+'.html',web)),/<title[^>]*>AI World/,page)
  for(const code of codes){
    const data=JSON.parse(await read(new URL(`${code}.json`,dir)))
    for(const key of keys.filter(key=>key.includes('AI World')))assert.ok(data[key].includes('AI World'),`${code}: ${key}`)
  }
})
