// The way around the private Director window: categories at the side, the pages of the open one
// below it, and one search field for every control.
import {h,button} from './ui.js'
import {msg} from './lang.js'
import {searchControls} from './subpages.js'

export const categories=[
  ['Residents',[['person','Leo and Nia'],['chat','Chat'],['dressing','Dressing room'],['voices','Voices']]],
  ['World',[['world','World'],['animals','Animals'],['arena','Arena'],['vehicles','Vehicles']]],
  ['Build',[['build','Blocks'],['things','Things'],['machines','Machines'],['models','Models'],['editor','World editor'],['boards','Boards']]],
  ['Computers',[['computers','Computers'],['code','Egg tools']]],
  ['Stream',[['stream','Stream'],['stage','Stage'],['recorder','Recorder'],['music','Music']]],
  ['Mind',[['mind','Mind']]],
  ['Settings',[['settings','Settings'],['graphics','Graphics']]],
  ['More',[['more','All tools']]]
]
export const pageNames=Object.fromEntries(categories.flatMap(([,pages])=>pages))

export function controlNav({tabs,input,results,show,controls,open,signal}){
  const groups=categories.map(([label,pages])=>{
    const alone=pages.length<2
    const list=h('div.nav-pages',{role:'group','aria-label':msg(label)},alone?[]:pages.map(([id,name])=>button(msg(name),()=>show(id),'nav-page',{value:id})))
    const head=button(msg(label),()=>show(group.last),'nav-category',alone?{value:pages[0][0]}:{'aria-expanded':'false'})
    const group={ids:pages.map(([id])=>id),last:pages[0][0],head,list,alone}
    tabs.append(h('div.nav-group',null,head,alone?null:list))
    return group
  })
  function mark(id){
    if(!results.hidden)close()
    for(const group of groups){
      const on=group.ids.includes(id)
      if(on)group.last=id
      group.list.hidden=!on
      if(on)group.head.setAttribute('data-open','');else group.head.removeAttribute('data-open')
      if(!group.alone)group.head.setAttribute('aria-expanded',String(on))
      for(const tab of group.alone?[group.head]:group.list.querySelectorAll('button')){
        if(tab.value===id)tab.setAttribute('aria-current','page');else tab.removeAttribute('aria-current')
      }
    }
  }

  let all=[],found=[],at=0
  const close=()=>{results.hidden=true;results.replaceChildren();input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant')}
  function choose(entry){
    if(!entry)return
    input.value='';close();open(entry)
  }
  function paint(){
    results.replaceChildren(...found.map((entry,i)=>{
      const row=button([h('b',null,entry.label),h('small',null,[entry.panelLabel,entry.section].filter(Boolean).join(' › '))],()=>choose(entry),'',
        {role:'option',id:'control-'+i,tabindex:-1,'aria-selected':String(i===at)})
      return row
    }))
    if(!found.length)results.append(h('p.note',{role:'status'},msg('No match. Try a shorter name or a tool.')))
    results.hidden=false;input.setAttribute('aria-expanded','true')
    if(found.length)input.setAttribute('aria-activedescendant','control-'+at);else input.removeAttribute('aria-activedescendant')
  }
  input.onfocus=()=>{all=[]}
  // A click anywhere else puts the list away. What was typed stays.
  document.addEventListener('pointerdown',event=>{if(!event.target.closest?.('#finder'))close()},{signal})
  input.oninput=()=>{
    if(!input.value.trim())return close()
    if(!all.length)all=controls()
    found=searchControls(all,input.value);at=0;paint()
  }
  input.onkeydown=event=>{
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();if(input.value){input.value='';close()}else input.blur();return}
    if(results.hidden||!found.length)return
    if(event.key==='ArrowDown'||event.key==='ArrowUp'){
      event.preventDefault()
      at=(at+(event.key==='ArrowDown'?1:-1)+found.length)%found.length;paint()
      results.querySelector('[aria-selected=true]')?.scrollIntoView?.({block:'nearest'})
    }else if(event.key==='Enter'){event.preventDefault();choose(found[at])}
  }
  return {mark,close,
    focus(){input.focus();input.select?.()},
    category(number){const group=groups[number-1];if(group)show(group.last)},
    count:groups.length}
}
