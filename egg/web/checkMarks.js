// Drawing commands (undo, change, etc.) stay atomic. A malformed individual
// mark need not discard unrelated marks or undo an already streamed prefix.
import {compile} from './strokes.js'
const edit=/^(look|undo|change|remove|guides off|scrap|return|keep page|study page)$/
export function checkMarks(row,by){
  if(!row.strokes?.length||row.strokes.length>24||row.strokes.some(t=>!t.d||edit.test(t.d)))return
  try{compile(row.strokes,{by});return}catch{}
  const kept=[]
  for(const [i,t] of row.strokes.entries()){
    try{compile([t],{by});kept.push(t)}
    catch(e){(row.skipped??=[]).push('stroke '+(i+1)+(t.part?' ('+t.part+')':'')+': '+e.message.replace(' No marks made.',''))}
  }
  // The editor still enforces its cumulative quotas on the whole batch.
  row.strokes=kept
}
