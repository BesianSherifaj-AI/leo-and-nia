import {createBodies} from './bodies.js'
import {looks} from './cast.js'
import {clothReady} from './cloth.js'
import {prepareHair} from './hair.js'
import {nextTask} from './picture-tasks.js'

// Start the two rigs before the world connects. The light pool must be
// attached before any material is compiled, including the portrait.
export function startPeople(){
  let holder,prepare,hostHeaders
  const loaded=clothReady()
  nextTask().then(prepareHair).catch(e=>console.warn('Hair maps:',e.message))
  const notices=new Map()
  function onLoad(name,error,retry){
    if(typeof document==='undefined'||!document.body)return
    notices.get(name)?.remove()
    notices.delete(name)
    if(!retry)return
    const panel=document.createElement('div')
    panel.setAttribute('role',error?'alert':'status')
    panel.style.cssText='position:fixed;left:1rem;bottom:'+(name==='Leo'?1:4)+'rem;z-index:2147483647;background:#14202d;color:white;padding:.55rem .8rem;border-radius:.45rem'
    panel.textContent=error?name+' could not load. ':'Loading '+name+'...'
    if(error){
      const button=document.createElement('button')
      button.textContent='Retry'
      button.onclick=retry
      panel.append(button)
    }
    notices.set(name,panel)
    document.body.append(panel)
  }
  const bodies=createBodies({add:root=>holder.add(root)},{
    // Decide the asset path once the scene supplies its access headers.
    studioHeaders:()=>hostHeaders,
    parallelWear:true,onLoad,
    prepare:async root=>{await loaded;return prepare(root,true)}
  })
  return (scene,warm,headers)=>{
    hostHeaders=headers
    holder=scene;prepare=warm
    for(const name of ['Leo','Nia'])bodies.wear(name,looks[name])
    return bodies
  }
}
