export function blockReplayShortcut(e){
  if(!(e.ctrlKey||e.metaKey)||e.altKey)return null
  if(e.code==='KeyY')return 'redo'
  if(e.code==='KeyZ')return e.shiftKey?'redo':'undo'
  return null
}

export const undoSession='Undo only covers changes made since the world was opened'
export const blockHistoryNotice=text=>[undoSession,'There is nothing to redo.','Leo is standing there.','Nia is standing there.','You are standing there.','The building has changed since it was stamped.','That building already exists.','This area is locked.','That cell is occupied.'].includes(text)
