export function openDesk(s,app,doc={},by='',title=app,caret=null){
  const old=s.desk,windows=[...(old?.windows||[]).filter(id=>id!==app),app].slice(-12)
  // Inactive documents stay in the worker. Only the foreground document crosses the wire.
  const cache=s.deskWindows??={}
  if((app==='code'||app==='games')&&s.screen?.program&&!doc.typing)cache.code={...s.screen}
  if(app==='workshop'&&s.screen?.work)cache.workshop={...s.screen}
  if(app==='calculator'&&doc.expression)cache.calculator=doc
  if(['music','paint','blocks'].includes(app)&&Object.keys(doc).length)cache[app]=doc
  s.desk={app,title,doc,by,at:s.time||0,caret,windows,rev:(old?.rev||0)+1,screen:s.screen?.id||0}
  return s.desk
}
