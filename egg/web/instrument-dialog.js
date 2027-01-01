import {openInstrumentPicker} from './instrument-picker.js'

// Inventory is a one-shot reply to this window. Invalidate even an open picker
// when its world or connection goes away.
export function instrumentDialog(send,{open=openInstrumentPicker,now=()=>performance.now(),nonce=()=>crypto.randomUUID()}={}){
  let pending,dialog,ticket
  function reset(){
    pending=null
    ticket=null
    if(dialog?.open)dialog.close()
    dialog=null
  }
  function ask(){
    if(dialog?.open)return
    const id=nonce()
    pending={id,until:now()+10000}
    if(send('thing','instrument choices',id)===false)pending=null
  }
  function receive(reply){
    if(!pending||reply?.nonce!==pending.id)return
    const {id,until}=pending
    pending=null
    const choices=reply.choices
    if(now()>until||!choices||!['readers','lamps'].every(k=>Array.isArray(choices[k])))return
    ticket=id
    dialog=open(choices,(op,request)=>{
      if(ticket!==id||!dialog?.open||op!=='meter-install')return false
      const sent=send('thing',op,request)
      if(sent!==false)ticket=null
      return sent
    })
  }
  return {ask,receive,reset}
}
