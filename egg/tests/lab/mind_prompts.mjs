/** One fictional world for every prompt review. No worker, model or network. */
import {createWorld,sense} from '../../web/engine.js'
import {createLife} from '../../web/life.js'
import {attention} from '../../web/attention.js'
import {scene,siteKinds} from '../../web/agent.js'
import {targetsByActivity,possible} from '../../web/agenda.js'
import {named} from '../../web/life.js'
import {refreshSky} from '../../web/clock.js'
const s=createWorld()
Object.assign(s,{time:3600,place:{lat:45,lon:0,name:''},settings:{language:'English',auto:false}})
s.people.You.away=true
// Keep the game table inside the real eye field for the focus alias check.
s.people.Leo.yaw=1.72
Object.assign(s.sky,{sync:false,weather:'rain',hour:14,rate:0})
refreshSky(s);sense(s)
const life=createLife(s,{model:()=>({ready:true,room:16384}),ready:()=>true,demo:()=>false,changed(){},engaged:()=>false})
life.happen('It began to rain.')
const att=attention(s,'Leo')
console.log(JSON.stringify({...life.facts('Leo'),...scene(s,'Leo',att),agency:2,explicitPause:true,source:'self',channel:'Room',
  available:possible(s,'Leo'),targetsByActivity:targetsByActivity(s,'Leo'),activityNames:named,kinds:siteKinds.all,plain:siteKinds.plain}))
