import {refreshLanguage} from './lang.js'

function idle(run){
  if(typeof requestIdleCallback==='function'){
    const id=requestIdleCallback(run)
    return ()=>cancelIdleCallback(id)
  }
  const frame=requestAnimationFrame(()=>{timer=setTimeout(()=>run({timeRemaining:()=>8}),0)})
  let timer
  return ()=>{cancelAnimationFrame(frame);clearTimeout(timer)}
}

export function panelPages(build,key,{schedule=idle,available=()=>true}={}){
  const pages=new Map()
  let shown,active=false,visible=true,pending,cancel,closed=false
  function prepare(id){
    const version=key(id),old=pages.get(id)
    if(old&&old.version===version)return old
    const page={id,version,...build(id)}
    pages.set(id,page)
    return page
  }
  function blur(){if(active){active=false;shown.leave()}}
  function focus(){if(visible&&shown&&!active){active=true;shown.enter();shown.refresh()}}
  function warm(ids){
    if(closed||pending)return
    pending=[...new Set(ids)].filter(id=>!pages.has(id))
    function next(){
      if(!pending.length){pending=null;return}
      cancel=schedule(deadline=>{
        cancel=null
        if(closed)return
        if(available()&&deadline.timeRemaining()>=4){
          const id=pending.shift()
          if(!pages.has(id))try{prepare(id)}catch(e){console.error(e)}
        }
        next()
      })
    }
    next()
  }
  return {warm,
    nodes:id=>prepare(id).nodes,
    open(id,root){
      const page=prepare(id)
      if(page!==shown){
        blur();shown=page;root.replaceChildren(...page.nodes);root.scrollTop=0
        refreshLanguage(root)
      }
      const already=active
      focus()
      if(already)page.refresh()
    },
    visible(on){if(visible!==on){visible=on;if(on)focus();else blur()}},
    refresh(){if(active)shown.refresh()},
    dispose(){closed=true;cancel?.();cancel=null;pending=null;blur();shown=null;pages.clear()}
  }
}
