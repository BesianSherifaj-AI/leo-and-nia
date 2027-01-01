// Subpages: a long panel shows one topic at a time, and every control can be found by its name.
// The sections stay where their panel built them. Only an attribute hides those of the other pages,
// so a panel keeps refreshing all of its controls and no section can get lost.
import {h,button} from './ui.js'
import {msg} from './lang.js'

// Panel, its pages, and the English headings on each page. '' stands for sections without a heading.
// A heading that no page names gets a page of its own.
export const topics={
  world:[['Camera',['Directing','Camera on the game screen','Go to']],['Time and weather',['Time','Where your PC is','Weather']],
    ['Door and lights',['Door of the Egg','Lights in the Egg']],['Land',['Land','The valley','Flag']]],
  build:[['Blocks',['','Block library']],['Design a block',['Design a block','Fabricator']],['Free shapes',['Free shapes']],
    ['Ready machines',['Ready machines']],['Flying printer',['Flying printer','Buildings']]],
  things:[['Workshop',['Workshop']],['Shared library',['Shared library']],['Library',['Model library']],
    ['Gadgets',['Host override · Invent a gadget','Drop a gadget into the world','Gadgets in the world']],['Chests',['Chests','Loose things']],['Pantry',['Pantry']]],
  code:[['Apps and programs',['{name} · Egg workspace']],['Program',['','On the screen','Commands']],['Files',['Files','Chips in the world']]],
  mind:[['Model',['Active provider','Model selection','Your LM Studio models','Quick orders','']],['Free will',['Free will','How they think','Motion memory']],
    ['Memory limits',['Memory limits']]],
  stream:[['On air',['On air','On screen']],['Camera',['Stream camera','Resident facts']],['Put it in OBS',['Put it in OBS']],
    ['Requests',['Twitch chat','Requests']],['Votes',['Votes','Goal']]],
  settings:[['This window',['Graphics','Language','This window','Motion memory']],['Speech and sound',['Speaking to them','Sound in this window']],
    ['Energy',['Energy and focus']],['Keys',['Keys']],['Save',['Save','Start over']]]
}

const openers=new WeakMap()
// A part that can be out of sight says how it is opened.
export function onReveal(node,open){openers.set(node,[...openers.get(node)||[],open])}
export function uncover(node){
  const path=[]
  for(let at=node;at;at=at.parentElement)path.unshift(at)
  for(const at of path){
    for(const open of openers.get(at)||[])open()
    if(at.tagName==='DETAILS')at.open=true
  }
}
let marked,timer
export function reveal(node){
  uncover(node)
  const box=node.closest('label')||node
  clearTimeout(timer);marked?.classList.remove('control-hit')
  marked=box;box.classList.add('control-hit')
  timer=setTimeout(()=>box.classList.remove('control-hit'),2400)
  box.scrollIntoView?.({block:'center'})
  if(node.tagName!=='H3')node.focus?.({preventScroll:true})
}

const headingOf=group=>group.querySelector('h3')
const titleOf=group=>{const head=headingOf(group);return head?.dataset.enLabel||head?.textContent||''}
const isNode=node=>typeof node?.matches==='function'

export function subpages(id,nodes,memory={}){
  const plan=topics[id]
  if(!plan)return nodes
  const pages=new Map(plan.map(([label])=>[label,[]]))
  for(const node of nodes){
    if(!isNode(node)||node.matches('h2')||node.matches('.segments'))continue
    const title=node.matches('.group')?titleOf(node):null
    const label=title===null?plan[0][0]:plan.find(([,titles])=>titles.includes(title))?.[0]||title||plan[0][0]
    if(!pages.has(label))pages.set(label,[])
    pages.get(label).push(node)
  }
  for(const [label,parts] of pages)if(!parts.length)pages.delete(label)
  if(pages.size<2)return nodes
  const nav=h('div.subpages',{role:'group','aria-label':msg(id==='settings'?'Settings sections':'Controls')}),buttons=new Map()
  function open(label){
    memory[id]=label
    for(const [name,parts] of pages){
      buttons.get(name).setAttribute('aria-pressed',String(name===label))
      for(const part of parts)if(name===label)part.removeAttribute('data-off');else part.setAttribute('data-off','')
    }
  }
  for(const [label,parts] of pages){
    const pick=button(msg(label),()=>{open(label);if(nav.parentElement)nav.parentElement.scrollTop=0})
    buttons.set(label,pick);nav.append(pick)
    for(const part of parts)onReveal(part,()=>open(label))
  }
  open(pages.has(memory[id])?memory[id]:pages.keys().next().value)
  const title=nodes.find(node=>isNode(node)&&node.matches('h2'))
  return [title,nav,...nodes.filter(node=>node!==title)].filter(Boolean)
}

// ---------- Finding a control ----------
const plain=value=>String(value??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/\s+/g,' ').trim()
// A heading may carry a count beside its words.
const captionOf=head=>(head?.firstChild?.textContent||head?.textContent||'').trim()
function labelOf(node){
  if(node.tagName==='H3')return captionOf(node)
  if(node.tagName==='BUTTON')return (node.textContent||'').trim()||node.getAttribute('aria-label')||''
  const caption=node.closest('label')?.querySelector('span')
  return (caption?.firstChild?.textContent||'').trim()||node.getAttribute('aria-label')||node.placeholder||''
}
// Every named control of one built panel. Lists of things in the world are not controls.
export function findControls(nodes,panel,panelLabel){
  const found=[],seen=new Set()
  for(const top of nodes){
    if(!isNode(top)||top.matches('.subpages')||top.matches('.catalog'))continue
    const all=[...top.querySelectorAll('h3,button,input,select,textarea')]
    if(top.tagName==='BUTTON')all.push(top)
    const section=top.matches('.group')?captionOf(headingOf(top)):''
    for(const node of all){
      if(node.closest('.section-list')||node.matches('.icon'))continue
      const label=String(labelOf(node)).replace(/\s+/g,' ').slice(0,90)
      const head=captionOf(node.closest('.group')?.querySelector('h3'))||section
      if(!label||seen.has(label+'\n'+head))continue
      seen.add(label+'\n'+head)
      const options=node.tagName==='SELECT'?[...node.querySelectorAll('option')].slice(0,60).map(option=>option.textContent):[]
      const english=node.dataset.enLabel||node.closest('label')?.dataset.enLabel||''
      found.push({node,panel,panelLabel,label,section:head===label?'':head,name:plain(label+' '+english),
        index:plain([label,english,head,panel,panelLabel,...options].join(' '))})
    }
  }
  return found
}
export function searchControls(entries,query,limit=40){
  const terms=plain(query).split(' ').filter(Boolean)
  if(!terms.length)return []
  const rank=entry=>entry.name.startsWith(terms.join(' '))?0:terms.every(term=>entry.name.includes(term))?1:2
  return entries.filter(entry=>terms.every(term=>entry.index.includes(term)))
    .map(entry=>[rank(entry),entry]).sort((a,b)=>a[0]-b[0]).slice(0,limit).map(([,entry])=>entry)
}
