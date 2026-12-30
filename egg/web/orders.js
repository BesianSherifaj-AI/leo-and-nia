// Everyday orders in plain English that need no thinking: "follow me", "walk around the
// table three times and then wave". Only sentences that are understood completely are
// taken here. Anything else goes to the resident's own mind.
import {surroundings} from './agent.js'

const numbers={once:1,twice:2,thrice:3,one:1,a:1,an:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10}
const count=v=>v===undefined?1:numbers[v]??(Number(v)||1)
const times='(?:\\s+(once|twice|thrice|(?:\\d+|one|two|three|four|five|six|seven|eight|nine|ten)(?=\\s+times?)))?(?:\\s+times?)?'
const the='(?:the |a |an |your |my )?'
// The host says "the table", the list says "table". Longer names win.
function finder(s,n){
  const near=surroundings(s,n),all=[...near.people,...near.small,...near.rides,...near.places,...near.usable]
  const more={soccer:'football','soccer ball':'football',ball:near.small.includes('basketball')&&!near.ball?'basketball':'football',board:'big board','whiteboard':'big board',me:'You',here:'You','host':'You',outside:'terrace','outdoors':'terrace',inside:'bench','football pitch':'pitch','football field':'pitch','soccer field':'pitch','fire':'campfire','fireplace':'campfire',lake:'pond','game':'game table'}
  return v=>{
    const t=v.toLowerCase().trim().replace(/^(?:the|a|an|your|my)\s+/,'')
    if(t==='me'||t==='here')return near.people.includes('You')?'You':null
    return all.find(o=>o.toLowerCase()===t)||(all.includes(more[t])?more[t]:null)
  }
}
const still={right_arm:'rest',left_arm:'rest',fingers:'open',head:'straight',lean:'none',legs:'stand',tenths:6}
const poses=(...list)=>({do:'body',relax:true,host:true,poses:list.map(p=>({...still,...p}))})
const moves={
  wave:()=>poses({right_arm:'wave',tenths:20}),nod:()=>poses({head:'nod',tenths:12}),bow:()=>poses({lean:'forward',head:'down',tenths:9},{lean:'forward',head:'down',tenths:6}),
  'shake your head':()=>poses({head:'shake',tenths:12}),'thumbs up':()=>poses({right_arm:'forward',fingers:'thumb up',tenths:16}),
  'raise your hands':()=>poses({right_arm:'up',left_arm:'up',tenths:20}),'raise your right hand':()=>poses({right_arm:'up',tenths:20}),'raise your left hand':()=>poses({left_arm:'up',tenths:20}),
  crouch:()=>poses({legs:'crouch',tenths:20})
}
const alias={'wave to me':'wave','wave at me':'wave','wave hello':'wave','nod your head':'nod','take a bow':'bow','give me a thumbs up':'thumbs up','hands up':'raise your hands','put your hands up':'raise your hands','raise both hands':'raise your hands','raise your arms':'raise your hands','lift your right hand':'raise your right hand','lift your left hand':'raise your left hand','crouch down':'crouch','duck':'crouch'}
function clause(raw,find,n){
  // Reuse the counted-step and signed-turn grammar for complete short commands.
  const t=raw.toLowerCase().replace(/[.!]+$/,'').trim()
    .replace(/^(?:walk (forward|back)|move (forward|backward)|step (forward|left|right))$/, 'take one step $1$2$3')
    .replace(/^rotate (left|right)$/, 'turn $1')
  let m
  const is=(re,use)=>{m=t.match(new RegExp('^(?:'+re+')$','i'));return m?use(...m.slice(1)):null}
  const known=(v,use)=>{const o=find(v);return o&&o!==n?use(o):null}
  if(alias[t]||moves[t])return [moves[alias[t]||t]()]
  return is('(?:follow|come with) (.+)',v=>known(v,o=>/^\w/.test(o)&&[{do:'follow',who:o,seconds:0}]))
    ||is('come (?:over )?(?:here|to me|closer)|come',()=>known('me',o=>[{do:'go',to:o,run:false}]))
    ||is('(?:go|walk|run|move|come)(?: over| back)? (?:to|towards|near|next to) (.+?)( quickly| fast)?',(v,q)=>known(v,o=>[{do:'go',to:o,run:!!q||/^run/.test(t)}]))
    ||is('(?:go|come|walk)(?: back)? (outside|outdoors|inside)',v=>known(v,o=>[{do:'go',to:o,run:false}]))
    ||is('(?:walk|go|run|circle|rotate|move|turn)(?: around| round| in circles around)? '+the+'(.+?)'+times,(v,c)=>/around|round|circle|rotate/.test(t)?known(v,o=>[{do:'circle',around:o,times:count(c),run:/^run/.test(t)}]):null)
    ||is('point (?:your finger |a finger |fingers )?(?:at|to|towards) (.+)',v=>known(v,o=>[{do:'point',at:o,seconds:3}]))
    ||is('look (?:at|to|towards) (.+)',v=>known(v,o=>[{do:'look',at:o}]))
    ||is('(?:shake hands|give a handshake|do a handshake) (?:with|to) (.+)|shake (.+?)(?:\'s|s\'|’s) hand|shake my hand',(a,b)=>known(a||b||'me',o=>[{do:'greet',who:o,how:'handshake'}]))
    ||is('(?:give|do) (.+?) a (high ?five|hug|handshake|fist ?bump)',(v,h)=>known(v,o=>[{do:'greet',who:o,how:h.replace('highfive','high five').replace('fistbump','fist bump')}]))
    ||is('(?:high ?five|hug|fist ?bump) (.+)',v=>known(v,o=>[{do:'greet',who:o,how:/hug/.test(t)?'hug':/fist/.test(t)?'fist bump':'high five'}]))
    ||is('jump(?: up)?'+times,c=>[{do:'jump',times:Math.min(10,count(c))}])
    ||is('turn around',()=>[{do:'turn',degrees:180}])
    ||is('(?:spin|turn) (?:around )?(?:in a circle)?'+times,c=>/spin/.test(t)?[{do:'turn',degrees:360*Math.min(1,count(c))}]:null)
    ||is('turn (left|right)',v=>[{do:'turn',degrees:v==='left'?-90:90}])
    ||is('(?:take|walk|go) (?:(\\d+|one|two|three|four|five|six) )?(?:steps?|met(?:er|re)s?) (forward|forwards|back|backward|backwards|left|right|to the left|to the right)',(c,v)=>{const d=count(c)*(/step/.test(t)?.6:1);return [{do:'walk',forward:/for/.test(v)?d:/back/.test(v)?-d:0,right:/right/.test(v)?d:/left/.test(v)?-d:0}]})
    ||is('sit(?: down)?(?: on the bench)?',()=>[{do:'sit'}])||is('sit(?: down)? on the (?:ground|floor|grass)',()=>[{do:'sit on the ground'}])||is('stand(?: up)?|get up',()=>[{do:'stand'}])
    ||is('(?:take|pick up|grab|get) '+the+'(.+)',v=>known(v,o=>[{do:'take',what:o}]))
    ||is('(?:give|bring|hand) (?:me '+the+'(.+)|'+the+'(.+?) to (.+))',(a,b,c)=>known(a||b,o=>known(c||'me',q=>[{do:'take',what:o},{do:'give',who:q}])))
    ||is('(?:drop|put down) (?:it|'+the+'.+)',()=>[{do:'drop'}])
    ||is('kick '+the+'(?:foot|soccer )?ball (?:to|at|towards|into) (.+)',v=>known(v,o=>[{do:'kick',to:o,power:/goal/.test(o)?70:35}]))
    ||is('throw (?:it|'+the+'(.+?)) (?:to|at) (.+)',(a,v)=>known(v,o=>[...(a?[{do:'take',what:find(a)||a}]:[]),{do:'throw',at:o,power:50}]))
    ||is('(?:press|use|pull|flip|open|close) '+the+'(.+)',v=>known(v,o=>[{do:'use',what:o,at:'nothing'}]))
}
// A single, explicitly counted request. Read the same grammar as quick commands,
// but leave every choice of body action to the resident.
export function countedCircle(s,n,text){
  if(!/\b(?:around|round|circle|rotate)\b/i.test(text))return null
  const countWord=text.toLowerCase().replace(/[.!\s]+$/, '').match(new RegExp(times+'$'))?.[1]
  if(!countWord||!Number.isSafeInteger(count(countWord))||/^0+$/.test(countWord))return null
  const steps=quick(s,n,text)?.steps
  return steps?.length===1&&steps[0].do==='circle'&&steps[0].times===count(countWord)?steps[0]:null
}
export function quick(s,n,text){
  if(text.length>160||/\?/.test(text)||/\b(?:not|don't|don’t|never|if|when|until|while|because|both)\b/i.test(text))return null
  const crew=Object.keys(s.minds).map(k=>k.replace(/[^\p{L}\p{N} ]/gu,'\\$&')).join('|')
  let t=' '+text.trim().replace(/\s+/g,' ');const lead=new RegExp('^[\\s,!]*(?:hey|hi|hello|ok|okay|now|please|just|can you|could you|would you|will you|you|everyone|everybody|all|and|'+crew+')\\b[\\s,:!]*','i')
  while(lead.test(t))t=t.replace(lead,'')
  t=t.replace(/[\s,]*(?:please|now|for me|thanks|thank you|right now)[.!\s]*$/i,'')
  const find=finder(s,n),steps=[]
  for(const part of t.split(/\s*(?:,?\s+and then\s+|,?\s+then\s+|\s*;\s*|,\s*|\s+and\s+|\.\s+)\s*/i)){
    if(!part)continue
    const got=clause(part.replace(/^(?:then|and|first|after that|afterwards)\s+/i,''),find,n)
    if(!got)return null
    steps.push(...got)
  }
  return steps.length&&steps.length<=8?{steps}:null
}
