// The host socket is the only writer. Replay is an event in the current session.
export const screens=['live','start','break','end']
export const themes=['mint','amber','ice']
export function production(previous={},patch={}){
  return {
    screen:screens.includes(patch.screen)?patch.screen:previous.screen||'live',
    theme:themes.includes(patch.theme)?patch.theme:previous.theme||'mint',
    replay:(previous.replay||0)+(patch.replay===true?1:0)
  }
}
export function savedProduction(value){const {screen,theme}=production({},value||{});return {screen,theme}}
// The relay caps individual messages at 12,000 characters. Send one checked
// draft in order. An interrupted transfer never changes the open model.
export function importParts(send,name,parts){
  const data=JSON.stringify(parts)
  if(data.length>290000)throw Error('Choose a simpler mesh. This draft exceeds the import limit.')
  const id=crypto.randomUUID()
  for(let i=0;i<data.length;i+=5000)send('modelPart',id,i,data.slice(i,i+5000),i+5000>=data.length?name.slice(0,40)||'Imported':null)
}
export function receiveParts(apply){
  let current='',data=''
  return (id,offset,part,name)=>{
    if(typeof id!=='string'||id.length>64||typeof part!=='string'||part.length>5000)throw Error('Invalid model part.')
    if(offset===0){current=id;data=''}
    if(!id||id!==current||offset!==data.length||data.length+part.length>290000)throw Error('Model transfer interrupted. Import again.')
    data+=part
    if(name!==null){
      const payload=data;current='';data=''
      return apply({op:'import',parts:JSON.parse(payload),name:String(name).slice(0,40)})
    }
  }
}

