import {createBodies} from './bodies.js'
import {looks} from './cast.js'
import {acquireSurface} from './surface.js'
import {clothReady} from './cloth.js'
import {prefetchHead} from './head.js'
import {prepareHair,prefetchGroom} from './hair.js'
import {nextTask} from './picture-tasks.js'

// Start the two rigs before the world connects. The light pool must be
// attached before any material is compiled, including the portrait.
export function startPeople(){
  let attach,holder,prepare
  const world=new Promise(resolve=>{attach=resolve})
  const loaded=Promise.all([world,clothReady()])
  nextTask().then(prepareHair).catch(e=>console.warn('Hair maps:',e.message))
  const bodies=createBodies({add:root=>holder.add(root)},{
    parallelWear:true,
    prepare:async root=>{await loaded;return prepare(root,true)}
  })
  const base=new URL('./models/skin-2/',import.meta.url).href
  for(const name of ['Leo','Nia']){
    const who=name.toLowerCase(),release=prefetchHead(who)
    const clear=prefetchGroom(who,looks[name].style)
    const finish=acquireSurface(who,base).catch(()=>null)
    bodies.wear(name,looks[name]).finally(async()=>{release();clear();(await finish)?.dispose()})
  }
  return (scene,warm)=>{
    holder=scene;prepare=warm;attach()
    return bodies
  }
}
