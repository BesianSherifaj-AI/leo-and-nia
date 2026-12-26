// Only the photo service exposes /bodies/. Opt in to staged modules before integration.
const query=new URLSearchParams(location.search)
if(query.get('models')==='/bodies/'&&query.has('modules')){
  const imports={'/bodies/':'../../web/'}
  for(const id of query.get('modules').split(',')){
    if(!['human','motion','face','soft','express'].includes(id))throw Error('Unknown staged module')
    imports['../../web/'+id+'.js']='/bodies/'+id+'.js'
    imports['/bodies/'+id+'.js']='/bodies/'+id+'.js'
  }
  const map=document.createElement('script')
  map.type='importmap';map.textContent=JSON.stringify({imports})
  document.head.append(map)
}
