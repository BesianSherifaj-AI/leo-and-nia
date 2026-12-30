import {localize,msg} from './lang.js'

// Preserve server diagnostics verbatim. Translate the studio's own messages
// in each window, including when the host switches language after a failure.
const prefix='This world cannot be saved right now. Keep the studio open. '
export const saveFailure=error=>prefix+(error.message||'The server did not confirm the save.')
export const closeFailure='The save failed, so the room stays open.'
export const building='The model edit is still being built. Save again when it finishes.'

export function saveMessage(value){
  if(value===closeFailure)return msg('The save failed, so the room stays open.')
  if(value===building)return msg('The model edit is still being built. Save again when it finishes.')
  if(value==='The server did not confirm the save.')return msg('The server did not confirm the save.')
  if(value?.startsWith(prefix))return msg('This world cannot be saved right now. Keep the studio open. {reason}',
    {reason:saveMessage(value.slice(prefix.length))})
  return value
}

export function showSaveWarning(node,host){
  if(!('saveError' in host))return
  localize(node,saveMessage(host.saveError)||'')
  node.hidden=!host.saveError
}
