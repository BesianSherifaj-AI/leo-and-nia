// Keep credentials in the decision boundary, outside resident and world state.
export function deskDecisions(){
  const passwords=new Map()
  function know(n,value){
    if(typeof value==='string'&&value)passwords.set(n,[value,...(passwords.get(n)||[]).filter(old=>old!==value)].slice(0,2))
  }
  function clean(n,value,privateSteps=false){
    const known=passwords.get(n)||[]
    if(!known.length)return value
    const text=word=>{
      for(const key of known){
        word=word.replaceAll(key,'[private]')
        const encoded=JSON.stringify(key).slice(1,-1)
        if(encoded!==key)word=word.replaceAll(encoded,'[private]')
      }
      return word
    }
    function walk(row){
      if(typeof row==='string')return text(row)
      if(Array.isArray(row))return row.map(walk)
      if(!row||typeof row!=='object')return row
      return Object.fromEntries(Object.entries(row).filter(([k])=>text(k)===k).map(([k,v])=>[k,walk(v)]))
    }
    const out=walk(value)
    if(privateSteps&&out?.do==='pc'&&Array.isArray(value?.steps))out.steps=value.steps.map(step=>{
      const safe=walk(step)
      if(step?.op==='type'&&step.private===true&&typeof step.text==='string'&&known.includes(step.text.replace(/\n+$/,'')))return {...safe,text:step.text}
      if(JSON.stringify(safe)!==JSON.stringify(step))return {op:'error',why:'Use the password only in a private type step.'}
      return safe
    })
    return out
  }
  return {know,clean,forget:n=>passwords.delete(n)}
}
