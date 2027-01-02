// The real turn contexts of a short evening with two residents who mostly talk, as the engine sends them.
// No model: the answers are fixed here, only the questions are measured. Prints [{kind,c}], the last of each kind last.
import {createWorld,tick} from '../../web/engine.js'
import {createLife} from '../../web/life.js'

export async function evening({seconds=150,answers={},kinds,setup}={}){
  const s=createWorld();s.settings={...s.settings,voice:false,auto:true,manner:'natural'};s.people.You.away=false
  for(const m of Object.values(s.minds))m.initiative=true
  setup?.(s)
  const seen=[],count={}
  const answer=(kind,c)=>{
    const i=count[c.name+kind]=(count[c.name+kind]||0)+1
    const own=answers[kind]?.(c,i);if(own)return own
    if(kind==='choose')return i%3===1&&c.options.includes('talk')?{do:'talk',with:c.peer}:c.options.includes('telescope')?{do:'telescope'}:c.options.includes('own steps')?{do:'own steps',idea:'look at the table'}:{do:'nothing',minutes:1}
    if(kind==='asked')return {answer:'yes, now'}
    if(kind==='line')return i%4?{say:'I might go and look through the telescope.'}:{say:'Then I will go.',then:'finished'}
    if(kind==='sky')return i%4?{look:'Moon',zoom:'middle',then:'look'}:{look:'Moon',zoom:'middle',then:'leave'}
    if(kind==='act')return {steps:[{do:'look',at:'table'}],then:'finished'}
    if(kind==='hear')return {kind:'talk',reply:'I hear you.'}
    return {mode:'pass'}
  }
  const life=createLife(s,{brain:async(kind,c)=>{const a=answer(kind,c);if(!kinds||kinds.includes(kind))seen.push({kind,at:s.time,name:c.name,c:structuredClone(c),answer:a});return a},
    ready:()=>true,model:()=>({room:16384,slots:4,ready:true,sees:false}),demo:()=>false,engaged:()=>false,changed(){},eyes:()=>null,picture:()=>null,speak(){},random:()=>.4})
  for(let i=0;i<seconds*20;i++){
    tick(s,.05);life.step(.05)
    if(i===1200)life.hear('Leo','Room','Leo, how do you like the evening?','Leo')
    if(i%2===0)await new Promise(resolve=>setImmediate(resolve))
  }
  return {s,life,seen}
}

if(process.argv[1]?.endsWith('turn_contexts.mjs')){
  const {seen}=await evening({seconds:Number(process.argv[2])||240})
  process.stdout.write(JSON.stringify(seen))
}
