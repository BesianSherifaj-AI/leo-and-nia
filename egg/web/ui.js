// Small building blocks for the studio. No framework: an element, a few controls,
// and controls that never overwrite what the host is changing right now.
import {translate,raw,isRaw,onLanguageChange,startLanguage,getLanguage,languages,setLanguage} from './lang.js'
export const $=id=>document.getElementById(id)
const localized=new Set(['title','placeholder','aria-label','aria-description','aria-valuetext','alt'])
const sourceMark=Symbol('studio source')
function sourceOf(value){return {[sourceMark]:true,value:String(isRaw(value)?value.value??'':value??''),raw:isRaw(value)}}
function content(value){
  if(isRaw(value))value=sourceOf(value)
  else if(typeof value==='string'||typeof value==='number')value=sourceOf(value)
  if(value&&typeof value==='object'&&value[sourceMark]){
    const n=document.createTextNode(value.raw?value.value:translate(value.value));n.__eggUiSource=value.value;n.__eggUiRaw=value.raw;return n
  }
  return value
}
export function h(tag,props,...kids){
  const [name,...cls]=tag.split('.'),n=document.createElement(name||'div')
  if(cls.length)n.className=cls.join(' ')
  for(const [k,v] of Object.entries(props||{})){
    if(v===undefined||v===null||v===false)continue
    if(k==='style')for(const [a,b] of Object.entries(v))n.style.setProperty(a,b)
    else if(localized.has(k)){
      const src=sourceOf(v);(n.__eggUiAttrs||=Object.create(null))[k]=src
      if(k in n)n[k]=src.raw?src.value:translate(src.value);else n.setAttribute(k,src.raw?src.value:translate(src.value))
    }
    else if(k.startsWith('on')||['value','checked','disabled','textContent','htmlFor','type','title','placeholder','min','max','step','maxLength','rows','width','height'].includes(k))n[k]=v
    else n.setAttribute(k,v===true?'':v)
  }
  n.append(...kids.flat(3).filter(k=>k!==undefined&&k!==null&&k!==false).map(content));return n
}
export const text=(n,v,...values)=>{const src=sourceOf(v),shown=src.raw?src.value:translate(src.value,...values);n.__eggUiText={...src,values};if(n.textContent!==shown)n.textContent=shown}
export const button=(label,run,cls='',props)=>h('button'+(cls?'.'+cls.split(' ').join('.'):''),{type:'button',onclick:run,...props},label)
export {raw,getLanguage,translate as t}
export function languagePicker(props={}){
  const n=h('select',{'aria-label':'Studio language',...props},languages.map(({code,name})=>h('option',{value:code},raw(name))))
  n.value=getLanguage();n.onchange=()=>{void setLanguage(n.value)}
  onLanguageChange(()=>{n.value=getLanguage()})
  return n
}
function syncLanguage(root=document){
  const html=root.documentElement||document.documentElement
  if(html){const code=getLanguage();html.lang=code;html.dir=code==='ar'?'rtl':'ltr'}
  const filter=document.defaultView?.NodeFilter||globalThis.NodeFilter
  const walk=document.createTreeWalker(root,filter.SHOW_ELEMENT|filter.SHOW_TEXT)
  let n=root.nodeType===1?root:walk.nextNode()
  while(n){
    if(n.nodeType===3){
      if(n.__eggUiSource===undefined)n.__eggUiSource=n.nodeValue
      const src=n.__eggUiSource,trimmed=src.trim(),at=src.indexOf(trimmed)
      n.nodeValue=!trimmed?src:src.slice(0,at)+(n.__eggUiRaw?trimmed:translate(trimmed))+src.slice(at+trimmed.length)
    }else if(n.nodeType===1){
      if(n.__eggUiText){const src=n.__eggUiText,shown=src.raw?src.value:translate(src.value,...(src.values||[]));if(n.textContent!==shown)n.textContent=shown}
      for(const [key,src] of Object.entries(n.__eggUiAttrs||{})){
        const value=src.raw?src.value:translate(src.value)
        if(key in n)n[key]=value;else n.setAttribute(key,value)
      }
      for(const key of localized)if(!n.__eggUiAttrs?.[key]&&n.hasAttribute(key)){
        const src=n.getAttribute(key);(n.__eggUiAttrs||=Object.create(null))[key]={value:src,raw:false};
        if(key in n)n[key]=translate(src);else n.setAttribute(key,translate(src))
      }
    }
    n=walk.nextNode()
  }
}
if(typeof document!=='undefined'){onLanguageChange(()=>syncLanguage());syncLanguage();startLanguage()}
const NS='http://www.w3.org/2000/svg'
const paths={
  mic:'M12 3.500a2.800 2.800 0 0 0-2.800 2.800v5a2.800 2.800 0 0 0 5.600 0v-5A2.800 2.800 0 0 0 12 3.500zM6.500 11a5.500 5.500 0 0 0 11 0M12 16.500V20M9 20h6',lock:'M6.500 11h11v8.500h-11zM8.500 11V8a3.500 3.500 0 0 1 7 0v3',unlock:'M6.500 11h11v8.500h-11zM8.500 11V8a3.500 3.500 0 0 1 6.800-1.200',
  smell:'M8 4c-2 3 2 4 0 7s2 4 0 7M14 4c-2 3 2 4 0 7s2 4 0 7',hand:'M8 12V6.500a1.500 1.500 0 0 1 3 0V11M11 10.500V5a1.500 1.500 0 0 1 3 0v6M14 11V7a1.500 1.500 0 0 1 3 0v7c0 4-2 6.500-5.500 6.500S7 18.500 5 14.500c-.7-1.500 1-2.500 2-1.300l1 1.300',taste:'M5 9c4-3 10-3 14 0-1 6-4 9-7 9S6 15 5 9zM12 10v5',
  code:'M4 5h16v11H4zM9 20h6M12 16v4M8.500 8.500L6.500 10.500l2 2M12 8l-1 5M15.500 8.500l2 2-2 2',shape:'M4 14l5-9 5 9zM14 12h6v6h-6zM8 17a2.500 2.500 0 1 0 0 .1',
  chat:'M4 5h16v11H9l-5 4z',person:'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 3.6-7 8-7s8 3 8 7',build:'M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9',things:'M5 16h14l-1.5-6h-11zM7.500 19.500a1.800 1.800 0 1 0 0-3.600M16.500 19.500a1.800 1.800 0 1 0 0-3.600M8 10l1.500-4h5L16 10',
  world:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',board:'M3 4h18v12H3zM8 21l2-5M16 21l-2-5M7 12c2-5 4 2 6-2 1-2 3-1 4 0',mind:'M9 4a3 3 0 0 0-3 3 3 3 0 0 0-1.500 5.500A3 3 0 0 0 7 18a3 3 0 0 0 5 1V5.500A2.500 2.500 0 0 0 9 4zM15 4a3 3 0 0 1 3 3 3 3 0 0 1 1.500 5.500A3 3 0 0 1 17 18a3 3 0 0 1-5 1',
  stream:'M12 13a1.500 1.500 0 1 0 0-3 1.500 1.500 0 0 0 0 3zM7.500 16a6 6 0 0 1 0-9M16.500 7a6 6 0 0 1 0 9M4.500 19a10 10 0 0 1 0-15M19.500 4a10 10 0 0 1 0 15',settings:'M4 7h9M17 7h3M4 17h3M11 17h9M15 9.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM9 19.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z',
  select:'M6 3l13 9-6 1.200L10 20z',move:'M12 3v18M3 12h18M12 3l-2.500 2.500M12 3l2.500 2.500M12 21l-2.500-2.500M12 21l2.500-2.500M3 12l2.500-2.500M3 12l2.500 2.500M21 12l-2.500-2.500M21 12l-2.500 2.500',dig:'M5 19L15 9M9 4c5-1 10 4 9 9-1.500-3.500-5.500-7.500-9-9z',use:'M9 20c-3-2-4-5-5-8 0-1.500 2-1.500 2.500 0L8 14V5.500a1.500 1.500 0 0 1 3 0V11l6 1.500c1.500.4 2 1.500 1.700 3L18 20z',walk:'M13 5.500a1.700 1.700 0 1 0 0-3.400 1.700 1.700 0 0 0 0 3.400zM12 8l-1.500 6 3.500 3 1 4.500M10.500 14l-2 7M12 8l-4 2-1 3M12 8l3.500 3.500 3 .5',
  flag:'M6 21V4M6 4h12l-3 4 3 4H6',sound:'M4 9.500v5h4l5 4v-13l-5 4zM16.500 9a4 4 0 0 1 0 6M19 6.500a8 8 0 0 1 0 11',mute:'M4 9.500v5h4l5 4v-13l-5 4zM17 10l4 4M21 10l-4 4',crew:'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 19c0-3 2.700-5 6-5s6 2 6 5M16 5.500a3 3 0 0 1 0 5.500M17.500 14c2 .6 3.500 2.300 3.500 5',
  up:'M6 14l6-6 6 6',down:'M6 10l6 6 6-6',close:'M6 6l12 12M18 6L6 18',play:'M8 5l11 7-11 7z',pause:'M8 5v14M16 5v14',eye:'M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12zM12 14.800a2.800 2.800 0 1 0 0-5.600 2.800 2.800 0 0 0 0 5.600z',again:'M20 11a8 8 0 1 0-2.300 6.300M20 5v6h-6',undo:'M9 5L4 10l5 5M4 10h10a6 6 0 0 1 0 12h-3'
}
export function icon(name){
  const s=document.createElementNS(NS,'svg'),p=document.createElementNS(NS,'path')
  s.setAttribute('viewBox','0 0 24 24');s.setAttribute('aria-hidden','true');p.setAttribute('d',paths[name]);s.append(p);return s
}
// A block as a small picture: three visible faces in three shades of its own colour.
export function cube(color,flat){
  const s=document.createElementNS(NS,'svg');s.setAttribute('viewBox','0 0 32 32');s.setAttribute('aria-hidden','true')
  const n=parseInt(color.slice(1),16),shade=f=>'rgb('+[n>>16,n>>8&255,n&255].map(v=>Math.round(f>1?v+(255-v)*(f-1):v*f)).join()+')',top=flat?16:7,low=flat?20:25
  for(const [d,f] of [[`M16 ${top-6}L28 ${top}L16 ${top+6}L4 ${top}Z`,1.22],[`M4 ${top}L16 ${top+6}V${low+6}L4 ${low}Z`,.94],[`M28 ${top}L16 ${top+6}V${low+6}L28 ${low}Z`,.72]]){const p=document.createElementNS(NS,'path');p.setAttribute('d',d);p.setAttribute('fill',shade(f));s.append(p)}
  return s
}
// ---------- Controls ----------
export const busy=n=>document.activeElement===n&&!/range|checkbox|color/.test(n.type)||performance.now()-(n.touched||-1e9)<1600
export const fill=(n,v)=>{if(!busy(n)&&n.value!==String(v??''))n.value=v??''}
const later=(run,ms)=>{let t,last=0;return (...a)=>{clearTimeout(t);const go=()=>{last=performance.now();run(...a)};if(performance.now()-last>ms)go();else t=setTimeout(go,ms)}}
export function field(label,node,note){return h('label.field',null,h('span',null,label),node,note&&h('small',null,note))}
export function controls(refreshers){
  const bind=f=>{refreshers.push(f);return f}
  const pressed=(b,on)=>{if(b.getAttribute('aria-pressed')!==String(on))b.setAttribute('aria-pressed',on)}
  return {
    bind,
    slider(label,{min,max,step=1,get,set,show=v=>v,note}){
      const value=h('b'),n=h('input',{type:'range',min,max,step}),send=later(v=>set(v),90)
      n.oninput=()=>{n.touched=performance.now();text(value,show(Number(n.value)));send(Number(n.value))}
      bind(()=>{if(busy(n))return;const v=get();if(v===undefined||v===null)return;n.value=v;text(value,show(Number(v)))})
      return h('label.field.range',null,h('span',null,label,value),n,note&&h('small',null,note))
    },
    toggle(label,get,set,note){
      const n=h('input',{type:'checkbox'});n.onchange=()=>{n.touched=performance.now();set(n.checked)}
      bind(()=>{if(!busy(n))n.checked=!!get()});return h('label.switch',null,n,h('span',null,label,note&&h('small',null,note)))
    },
    pick(label,options,get,set,note){
      const n=h('select',null,options.map(([v,t])=>h('option',{value:v},t)));n.onchange=()=>{n.touched=performance.now();set(n.value)}
      bind(()=>fill(n,get()));return label?field(label,n,note):n
    },
    line(label,get,set,props,note){
      const n=props?.rows?h('textarea',props):h('input',props);n.onchange=()=>set(n.value)
      if(!props?.rows)n.onkeydown=e=>{if(e.key==='Enter')n.blur()}
      bind(()=>fill(n,get()));return field(label,n,note)
    },
    color(label,get,set){const n=h('input',{type:'color'}),send=later(v=>set(v),160);n.oninput=()=>{n.touched=performance.now();send(n.value)};bind(()=>fill(n,get()||'#888888'));return h('label.swatch',null,n,h('span',null,label))},
    segments(options,get,set,label){
      const all=options.map(([v,t,props])=>button(t,()=>{set(v);paint(v)},'',{value:v,...props})),paint=now=>{for(const [i,b] of all.entries())pressed(b,String(options[i][0])===String(now))}
      bind(()=>paint(get()));return h('div.segments',{role:'group','aria-label':label},all)
    },
    chips(options,get,set){const all=options.map(([v,t])=>button(t,()=>set(v)));if(get)bind(()=>{const now=get();all.forEach((b,i)=>pressed(b,options[i][0]===now))});return h('div.chips',null,all)},
    // Rebuilds a list only when something in it changed, and never under the host's hands.
    list(make,sign,cls='ul.rows'){
      const root=h(cls);let old
      bind(()=>{const id=sign();if(id===old||root.contains(document.activeElement)&&/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName))return;old=id;const at=root.scrollTop;root.replaceChildren(...[make()].flat(2).filter(Boolean));root.scrollTop=at});return root
    }
  }
}
// Destructive buttons ask once more on the button itself.
export function sure(label,run,ask='Sure? Click again'){
  let armed=0;const b=button(label,()=>{if(Date.now()-armed<3500){armed=0;text(b,label);b.classList.remove('armed');run();return}armed=Date.now();text(b,ask);b.classList.add('armed');setTimeout(()=>{if(armed&&Date.now()-armed>=3400){armed=0;text(b,label);b.classList.remove('armed')}},3500)},'quiet')
  return b
}
// A title may bring something along for its right side: [title, element].
export const group=(title,...kids)=>h('section.group',null,title&&h('h3',null,title),...kids)
export const row=(...kids)=>h('div.row',null,...kids)
export const note=(...kids)=>h('p.note',null,...kids)
export const cap=t=>t?t[0].toUpperCase()+t.slice(1):''
export const small=(name,run,title)=>h('button.icon',{type:'button',onclick:run,title,'aria-label':title},icon(name))
