// Contact shadows share one instanced mesh with a fixed number of places.
// A print whose object left the scene must give its place back, even when it was
// hidden at that moment. Only a print that is merely hidden keeps it.
export function printShown(prints,print,scene){
  let shown=true,p=print
  while(p&&p!==scene){
    if(!p.visible)shown=false
    p=p.parent
  }
  if(!p)prints.delete(print)
  return !!p&&shown
}
