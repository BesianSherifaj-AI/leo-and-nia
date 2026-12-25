// Plain body requests that work without a language model. Each one still runs
// through the engine and can fail like any other movement.
export function reflex(goal,text,body){
  const t=text.toLowerCase()
  const up=body?.seated||body?.sitProgress?[{op:'stand'}]:[]
  if(/\b(?:come (?:here|to me|over)|follow me)\b/.test(t))return [...up,{op:'approach',target:'You'}]
  if(/\bwave\b/.test(t))return [{op:'wave',target:'right'}]
  if(/\b(?:clap|cheer|bow|laugh|stretch)\b/.test(t))return [...up,{op:'emote',target:t.match(/\b(clap|cheer|bow|laugh|stretch)\b/)[1]}]
  if(!goal)return null
  switch(goal.kind){
    case 'sit':return [{op:'sit',target:'bench'}]
    case 'stand':return [{op:'stand'}]
    case 'center':return [...up,{op:'approach',target:'center'}]
    case 'approach':return [...up,{op:'approach',target:goal.target}]
    case 'raise':return [{op:'raise',target:goal.side||'right',amount:goal.overhead?1.94:1.6}]
    case 'take':return goal.item?[...up,{op:'approach',target:goal.item},{op:'take',target:goal.item,hand:goal.side||'right'}]:null
    case 'drop':{const side=goal.side||(body?.held?'right':body?.heldLeft?'left':null);return side?[{op:'drop',hand:side}]:null}
    case 'movement':{
      if(['jump','wave','salute'].includes(goal.op))return [...up,{op:goal.op,...(goal.op==='jump'?{}:{target:'right'})}]
      return Number.isFinite(goal.amount)?[...up,{op:goal.op,amount:goal.amount}]:null
    }
  }
  return null
}
