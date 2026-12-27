// Restore measured geometry only. Never fill holes, move a house or run a submitted program.
export default async function(s,{query}){
  const bytes=Uint8Array.from(atob(query.get('site').replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0))
  const data=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))).json()
  s.open=true
  s.grid.cells=data.cells
  s.forms=data.forms
}
