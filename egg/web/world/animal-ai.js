// What an animal without a mind would do next: shelter, roost, drink, forage or idle.
// Only a choice comes out. animals.js stays the owner of hunger, sleep, trust, mode and movement,
// and of everything a dog does on an order; call this only for animals that are free to choose.
// Own state, to live under s.worldSim.animalAi: {version:1,byId:{[id]:{thirst,lastChoice,holdS}}}.
//
// view.animals: [{id,kind,hunger,sleep,trustMax,env}], all animals each time, since a missing one is
// forgotten. env: {lux,rainMmH,windMps,tempC,nearFoodM,nearWaterM,nearShelterM}. A distance is null
// where there is none. Food means food this kind eats, water means the edge of the water.
export const dtMax=.5
const LIMIT=40,DT_LIMIT=3600
// In the order that settles equal scores.
const order=['shelter','roost','drink','forage','idle']
// hunger and foodM are the limits of animals.js. Birds of the day do nothing else in the dark;
// dogs and cats still eat then. nap is the sleep from which a cat lies down by day.
const fowl={hunger:34,foodM:8,day:true}
const kinds={
  hen:fowl,cock:fowl,bird:{hunger:-1,foodM:14,day:true},
  dog:{hunger:38,foodM:8,nap:Infinity},cat:{hunger:30,foodM:6,nap:55},
  fish:{hunger:-1,foodM:7,water:true}
}
// Game values, not measurements. Thirst runs from 0 to 100 and rises faster above 20 degrees.
const THIRSTY=30,QUENCHED=5,START=20,THIRST_PER_S=.03,DRINK_PER_S=10,DRINK_REACH_M=.5,SEARCH_M=30
const IDLE=.2,REST=.3,LEAST=.45
// A new choice is held HOLD_S seconds. After that another one must lead by MARGIN, before it by URGENT.
const HOLD_S=4,MARGIN=.05,URGENT=.3

const finite=(n,name)=>{
  if(!Number.isFinite(n))throw RangeError('Invalid '+name)
  return n
}
const atLeast=(n,min,name)=>{
  if(finite(n,name)<min)throw RangeError('Invalid '+name)
  return n
}
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v))
const ramp=(v,a,b)=>clamp((v-a)/(b-a),0,1)
const percent=(n,name)=>clamp(finite(n,name),0,100)
// 0 up to its limit, then from LEAST to most, so a need that has begun already beats idling.
const need=(v,limit,most)=>v>limit?LEAST+(most-LEAST)*ramp(v,limit,100):0
// Full at hand, 60 percent at the end of the reach, nothing beyond it.
function near(m,reach,name){
  if(m===null)return 0
  return atLeast(m,0,name)>reach?0:1-.4*m/reach
}

export function create(){return {version:1,byId:{}}}

export function scoreNeeds(animal,env){
  const k=Object.hasOwn(kinds,animal.kind??'')?kinds[animal.kind]:null
  if(!k)throw RangeError('Not an animal that chooses: '+animal.kind)
  const hunger=percent(animal.hunger,'hunger'),sleep=percent(animal.sleep,'sleep'),thirst=percent(animal.thirst,'thirst')
  const trust=clamp(finite(animal.trustMax,'trustMax'),0,10),tempC=finite(env.tempC,'tempC')
  const lux=atLeast(env.lux,0,'lux'),rain=atLeast(env.rainMmH,0,'rainMmH'),wind=atLeast(env.windMps,0,'windMps')
  const food=near(env.nearFoodM,k.foodM,'nearFoodM'),water=near(env.nearWaterM,SEARCH_M,'nearWaterM')
  const cover=near(env.nearShelterM,SEARCH_M,'nearShelterM')
  // Night from 10 lux down, day from 400 lux up, even to the eye in between.
  const dark=1-ramp(Math.log(Math.max(1,lux)),Math.log(10),Math.log(400)),awake=k.day?1-dark:1
  const wet=ramp(rain,.5,3.5),blown=ramp(wind,5.5,9)*(1-.02*trust),harsh=Math.max(ramp(-tempC,5,20),ramp(tempC,32,40))
  return {
    forage:need(hunger,k.hunger,.9)*food*awake,
    drink:k.water?0:need(thirst,THIRSTY,.95)*water*awake,
    shelter:k.water?0:(1-(1-wet)*(1-blown)*(1-harsh))*cover,
    roost:k.water?0:k.day?dark:Math.max(REST*dark,sleep>k.nap?REST+REST*ramp(sleep,k.nap,100):0),
    idle:IDLE
  }
}

// animals.js numbers its animals after their kind. A resident has a name, so none gets through,
// whatever kind is claimed.
const isAnimal=a=>!!a&&Object.hasOwn(kinds,a.kind??'')&&typeof a.id==='string'&&
  a.id.startsWith(a.kind)&&/^\d*$/.test(a.id.slice(a.kind.length))

function decide(q,animal,dt){
  const {env}=animal,drinking=q.lastChoice==='drink'&&env.nearWaterM!==null&&env.nearWaterM<=DRINK_REACH_M
  const heat=clamp(1+.05*(finite(env.tempC,'tempC')-20),1,3)
  q.thirst=kinds[animal.kind].water?0:clamp(q.thirst+dt*(drinking?-DRINK_PER_S:THIRST_PER_S*heat),0,100)
  q.holdS=Math.max(0,q.holdS-dt)
  const scores=scoreNeeds({kind:animal.kind,hunger:animal.hunger,sleep:animal.sleep,trustMax:animal.trustMax,thirst:q.thirst},env)
  let best='idle',own=scores[q.lastChoice]??0
  for(const k of order)if(scores[k]>scores[best]||scores[k]===scores[best]&&order.indexOf(k)<order.indexOf(best))best=k
  // Whoever is at the water drinks until it is enough, not just until the thirst drops below its limit.
  if(drinking&&q.thirst>QUENCHED)own=Math.max(own,LEAST)
  if(best!==q.lastChoice&&(!own||scores[best]>own+(q.holdS?URGENT:MARGIN))){q.lastChoice=best;q.holdS=HOLD_S}
  return scores
}

// A longer dt is split. The inputs of the view count as constant over it.
export function step(state,view,dt){
  if(atLeast(dt,0,'dt')>DT_LIMIT)throw RangeError('Invalid dt')
  state??=create()
  if(state.version!==1)return {state,decisions:[]}
  const next=create(),decisions=[]
  for(const animal of view.animals){
    if(decisions.length===LIMIT)break
    if(!isAnimal(animal)||Object.hasOwn(next.byId,animal.id))continue
    const was=Object.hasOwn(state.byId,animal.id)?state.byId[animal.id]:{thirst:START,lastChoice:null,holdS:0}
    const q=next.byId[animal.id]={thirst:percent(was.thirst,'thirst'),
      lastChoice:order.includes(was.lastChoice)?was.lastChoice:null,holdS:clamp(finite(was.holdS,'holdS'),0,HOLD_S)}
    let left=dt,scores
    do{const h=Math.min(left,dtMax);scores=decide(q,animal,h);left-=h}while(left>0)
    decisions.push({id:animal.id,choice:q.lastChoice,scores})
  }
  return {state:next,decisions}
}

export function read(state,id){
  return state?.version===1&&Object.hasOwn(state.byId,id)?{...state.byId[id]}:undefined
}
