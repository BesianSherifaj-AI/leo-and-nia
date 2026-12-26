// Lab only. Show the measured cells and forms from mind_trials in a new world.
// Pass the artifact as gzip JSON in a URL-safe base64 query parameter.
export default async function setup(s,{query,report}){
  const data=query.get('artifact').replaceAll('-','+').replaceAll('_','/')
  const bytes=Uint8Array.from(atob(data),ch=>ch.charCodeAt(0))
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  const {cells,types=[],forms=[]}=await new Response(stream).json()
  s.grid.cells=cells
  s.grid.types=Object.fromEntries(types.map(d=>[d.id,d]))
  s.forms=forms
  report.blocks=Object.keys(cells).length
  report.forms=forms.length
}
