import {createBodies} from './bodies.js'
import {looks} from './cast.js'
import {clothReady} from './cloth.js'
import {prepareHair} from './hair.js'
import {nextTask} from './picture-tasks.js'

// Start the two rigs before the world connects. The light pool must be
// attached before any material is compiled, including the portrait.
export function startPeople(){
  let attach,holder,prepare,hostHeaders
  const world=new Promise(resolve=>{attach=resolve})
  const loaded=Promise.all([world,clothReady()])
  nextTask().then(prepareHair).catch(e=>console.warn('Hair maps:',e.message))
  const bodies=createBodies({add:root=>holder.add(root)},{
    // Wear starts before the host connects its scene. Read the headers only
    // after preparation so the stream and the simulation stay on standard rigs.
    studioHeaders:()=>hostHeaders,
    parallelWear:true,
    prepare:async root=>{await loaded;return prepare(root,true)}
  })
  // Their approved files hold head, hair and skin. The original parts load only with a body that uses them.
  for(const name of ['Leo','Nia'])bodies.wear(name,looks[name])
  return (scene,warm,headers)=>{
    hostHeaders=headers
    holder=scene;prepare=warm;attach()
    return bodies
  }
}
