// Drawing commands (undo, change, etc.) stay atomic. A malformed individual
// mark need not discard unrelated marks or undo an already streamed prefix.
import {brushStroke,compile,written} from './strokes.js'
const edit=/^(look|undo|change|remove|guides off|scrap|return|keep page|study page|save brush)$/
export function checkMarks(row,by,brushes=[]){
  if(!row.strokes?.length||row.strokes.length>24||row.strokes.some(t=>!t.d||edit.test(t.d)))return
  row.strokes=row.strokes.map(written)
  try{compile(row.strokes.map(t=>brushStroke(t,brushes)),{by});return}catch{}
  const kept=[]
  for(const [i,t] of row.strokes.entries()){
    try{compile([brushStroke(t,brushes)],{by});kept.push(t)}
    catch(e){(row.skipped??=[]).push('stroke '+(i+1)+(t.part?' ('+t.part+')':'')+': '+e.message.replace(' No marks made.',''))}
  }
  // The editor still enforces its cumulative quotas on the whole batch.
  row.strokes=kept
}
// One line for each reason, with every stroke it concerns.
export function leftOut(skipped){
  const why=new Map()
  for(const line of skipped){
    const [,who,text]=line.match(/^(stroke \d+(?: \([^)]*\))?): ([^]*)$/)||[0,'',line]
    why.set(text,[...(why.get(text)||[]),who.replace('stroke ','')])
  }
  return [...why].slice(0,4).map(([text,who])=>(who[0]?(who.length>1?'strokes ':'stroke ')+who.join(', ')+': ':'')+text).join(' / ')
}
// How a mark looks. A filled shape without an outline is there to see.
export function inked(m){
  const line=m.color==='none'?'':(m.color||'dark'),fill=m.fill&&m.fill!=='none'?(m.fill===true?line:m.fill):''
  return (m.tool||'ink')+' '+(fill?(line?line+' line, '+fill+' fill':fill+' fill, no outline'):line+' line')
}
