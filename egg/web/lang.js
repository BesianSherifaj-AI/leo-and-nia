export const languages=[
  ['en','English'],['sq','Shqip'],['de','Deutsch'],['it','Italiano'],['es','Español'],
  ['fr','Français'],['pt','Português'],['nl','Nederlands'],['pl','Polski'],['ro','Română'],
  ['el','Ελληνικά'],['tr','Türkçe'],['ru','Русский'],['uk','Українська'],['ar','العربية'],
  ['hi','हिन्दी'],['id','Bahasa Indonesia'],['vi','Tiếng Việt'],['zh-Hans','简体中文'],
  ['ja','日本語'],['ko','한국어']
].map(([code,name])=>({code,name,dir:code==='ar'?'rtl':'ltr'}))

const preference='egg-language',choices=new Map(languages.map(entry=>[entry.code.toLowerCase(),entry.code]))
const bindings=new WeakMap(),messageMark=Symbol('GUI message')
let active='en',catalog={},request=0,plural=new Intl.PluralRules('en')
let numbers=new Intl.NumberFormat('en'),dates=new Map(),pending

export function matchLanguage(tag){
  const [base,...rest]=String(tag||'').toLowerCase().replaceAll('_','-').split('-')
  if(base==='zh')return rest.some(part=>['hant','tw','hk','mo'].includes(part))?undefined:'zh-Hans'
  return choices.get(base)
}

export function preferredLanguage(){
  let saved
  try{saved=globalThis.localStorage?.getItem(preference)}catch{}
  for(const value of [saved,...(globalThis.navigator?.languages||[]),globalThis.navigator?.language]){
    const code=matchLanguage(value)
    if(code)return code
  }
  return 'en'
}

export const getLanguage=()=>active
export const number=value=>numbers.format(value)
export function date(value,options={}){
  const key=JSON.stringify(options)
  if(!dates.has(key)){
    if(dates.size===16)dates.clear()
    dates.set(key,new Intl.DateTimeFormat(active,options))
  }
  return dates.get(key).format(value)
}

// English phrases are their own keys, including when the dictionary is unavailable.
export function t(english,values){
  const source=typeof english==='string'?english:english[values?.count===1?'one':'other']??english.other
  const key=typeof english==='string'?english:english.other
  const entry=Object.hasOwn(catalog,key)?catalog[key]:undefined
  const pattern=(typeof entry==='string'?entry:entry?.[plural.select(values?.count)]??entry?.other)??source
  return values?pattern.replace(/\{([\w]+)\}/g,(raw,name)=>{
    if(!Object.hasOwn(values,name))return raw
    const value=values[name]
    return typeof value==='number'?number(value):String(value??'')
  }):pattern
}

export const msg=(english,values)=>({[messageMark]:true,english,values,toString(){return t(this.english,this.values)}})
// The engine reports whom somebody waits for in plain English.
export const statusLabel=label=>{const name=/^Waiting for (?!the )(.+)$/.exec(label||'')?.[1];return name?msg('Waiting for {name}',{name}):label}
export const dateMessage=(value,options)=>({[messageMark]:true,toString(){return date(value,options)}})
export const isMessage=value=>value?.[messageMark]===true

function render(node,attribute,value){
  const translated=String(value)
  if(attribute)node.setAttribute(attribute,translated)
  else if(node.nodeType===3)node.data=translated
  else if(node.textContent!==translated)node.textContent=translated
}

export function localize(node,value,attribute=''){
  if(!bindings.has(node))bindings.set(node,new Map())
  bindings.get(node).set(attribute,value)
  render(node,attribute,value)
  return node
}

// Cached panels are detached while the host changes language. Refresh their
// bound messages when they return to the document.
export function refreshLanguage(root){
  const doc=globalThis.document
  if(doc&&root)updateTree(doc,root)
}

export function clearMessage(node,attribute=''){
  bindings.get(node)?.delete(attribute)
}

function updateTree(doc,root){
  const walker=doc.createTreeWalker(root,5)
  for(let node=walker.nextNode();node;node=walker.nextNode()){
    const messages=bindings.get(node)
    if(messages)for(const [attribute,value] of messages)render(node,attribute,value)
    if(node.nodeType===1){
      if(node.hasAttribute('data-lang-choice'))node.value=active
      if(node.shadowRoot)updateTree(doc,node.shadowRoot)
    }
  }
}

function updateDocument(){
  const doc=globalThis.document
  if(!doc?.documentElement)return
  doc.documentElement.lang=active
  doc.documentElement.dir=active==='ar'?'rtl':'ltr'
  updateTree(doc,doc.documentElement)
}

export async function setLanguage(tag,{save=true}={}){
  const code=matchLanguage(tag)||'en',generation=++request
  let next={}
  if(code!==active&&code!=='en'){
    try{
      const response=await fetch(new URL(`./lang/${code}.json`,import.meta.url))
      if(!response.ok)return false
      next=await response.json()
    }catch{return false}
    if(!next||typeof next!=='object'||Array.isArray(next))return false
  }else if(code===active)next=catalog
  if(generation!==request)return false
  if(code!==active){
    active=code
    catalog=next
    plural=new Intl.PluralRules(code)
    numbers=new Intl.NumberFormat(code)
    dates=new Map()
  }
  if(save)try{globalThis.localStorage?.setItem(preference,code)}catch{}
  updateDocument()
  return true
}

export function translateMarkup(root){
  for(const node of root?.querySelectorAll('[data-i18n]')||[]){
    for(const attribute of node.dataset.i18n.split(' ')){
      const text=attribute==='text',name=text?'':attribute
      if(bindings.get(node)?.has(name))continue
      const english=text?node.textContent:node.getAttribute(attribute)
      if(english)localize(node,msg(english),name)
    }
  }
}

export function startLanguage(){
  if(pending)return pending
  translateMarkup(globalThis.document)
  const sync=event=>{
    if(event.key===preference)void setLanguage(preferredLanguage(),{save:false})
  }
  const dispose=event=>{
    if(event.persisted)return
    globalThis.removeEventListener('storage',sync)
    globalThis.removeEventListener('pagehide',dispose)
  }
  globalThis.addEventListener?.('storage',sync)
  globalThis.addEventListener?.('pagehide',dispose)
  pending=setLanguage(preferredLanguage(),{save:false})
  return pending
}

export function languagePicker(){
  const label=document.createElement('label'),globe=document.createElement('span'),select=document.createElement('select')
  label.className='language-picker'
  globe.textContent='🌐'
  globe.setAttribute('aria-hidden','true')
  select.setAttribute('data-lang-choice','')
  localize(select,msg('Language'),'aria-label')
  for(const {code,name,dir} of languages){
    const option=document.createElement('option')
    option.value=code
    option.lang=code
    option.dir=dir
    option.textContent=name
    select.append(option)
  }
  select.value=active
  select.onchange=async()=>{
    if(!await setLanguage(select.value))select.value=active
  }
  label.append(globe,select)
  return label
}
