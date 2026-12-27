// The studio owns its language. Untranslated keys remain readable English.
export const languages=Object.freeze([
  {code:'en',name:'English',dir:'ltr'},
  {code:'sq',name:'Shqip',dir:'ltr'},
  {code:'de',name:'Deutsch',dir:'ltr'},
  {code:'it',name:'Italiano',dir:'ltr'},
  {code:'es',name:'Español',dir:'ltr'},
  {code:'fr',name:'Français',dir:'ltr'},
  {code:'pt',name:'Português',dir:'ltr'},
  {code:'nl',name:'Nederlands',dir:'ltr'},
  {code:'pl',name:'Polski',dir:'ltr'},
  {code:'tr',name:'Türkçe',dir:'ltr'},
  {code:'ru',name:'Русский',dir:'ltr'},
  {code:'uk',name:'Українська',dir:'ltr'},
  {code:'el',name:'Ελληνικά',dir:'ltr'},
  {code:'ar',name:'العربية',dir:'rtl'},
  {code:'hi',name:'हिन्दी',dir:'ltr'},
  {code:'zh',name:'中文',dir:'ltr'},
  {code:'ja',name:'日本語',dir:'ltr'},
  {code:'ko',name:'한국어',dir:'ltr'},
  {code:'id',name:'Bahasa Indonesia',dir:'ltr'},
  {code:'vi',name:'Tiếng Việt',dir:'ltr'}
])
const languageCodes=new Set(languages.map(({code})=>code))
const rawMark=Symbol('raw studio text')
let active='en',messages=Object.create(null),loaded=''
let generation=0
const listeners=new Set()
const safeGet=key=>{try{return globalThis.localStorage?.getItem(key)||''}catch{return ''}}
function browserLanguage(){
  const saved=safeGet('egg-language')
  const candidates=[saved,...(globalThis.navigator?.languages||[]),globalThis.navigator?.language]
  for(const item of candidates){
    const code=String(item||'').toLowerCase().split(/[-_]/)[0]
    if(languageCodes.has(code))return code
  }
  return 'en'
}
active=browserLanguage()
export const getLanguage=()=>active
export function raw(value){return {[rawMark]:true,value,[Symbol.toPrimitive](){return String(this.value??'')}}}
export function isRaw(value){return !!value?.[rawMark]}
export function translate(value,...args){
  if(isRaw(value))return String(value.value??'')
  const key=String(value??''),pattern=Object.hasOwn(messages,key)?messages[key]:key
  if(typeof pattern!=='string')return key
  return pattern.replace(/\{(\d+)\}/g,(whole,index)=>Number(index)<args.length?String(isRaw(args[index])?args[index].value:args[index]??''):whole)
}
export function onLanguageChange(run){listeners.add(run);return ()=>listeners.delete(run)}
export async function setLanguage(code){
  code=String(code||'en').toLowerCase().split(/[-_]/)[0]
  if(!languageCodes.has(code))code='en'
  const request=++generation
  let next=Object.create(null)
  if(typeof fetch==='function'){
    try{
      const response=await fetch(new URL(`./lang/${code}.json`,import.meta.url))
      if(response.ok){const json=await response.json();if(json&&typeof json==='object'&&!Array.isArray(json))next=json}
    }catch{}
  }
  if(request!==generation)return false
  active=code;messages=next;loaded=code
  try{globalThis.localStorage?.setItem('egg-language',code)}catch{}
  for(const run of listeners)run(code)
  return true
}
export function startLanguage(){if(loaded!==active)void setLanguage(active)}
