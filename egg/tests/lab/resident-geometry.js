// Hash the actual source and packed mesh (including bounds and lower detail)
// in each JS engine before any rounding for viewer snapshots.
async function digest(text){
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))
  return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('')
}
export async function fingerprint(source,model){
  const parts=model.parts.map(({name,material,lo,hi,p,i,far})=>({name,material,lo,hi,p,i,far}))
  return {sourceSHA256:await digest(source),geometrySHA256:await digest(JSON.stringify(parts)),triangles:model.triangles}
}

if(typeof process!=='undefined'&&process.versions?.node){
  const {readFileSync}=await import('node:fs')
  const {installNodeModeller}=await import('./node-modeller.mjs')
  const {runModel}=await import('../../web/modellerRun.js')
  const {default:Module}=await import('../../web/vendor/manifold/manifold.js')
  const {fromMesh}=await import('../../web/modellerProfiles.js')
  const {unpack}=await import('../../web/modellerMesh.js')
  const source=readFileSync(0,'utf8'),restore=installNodeModeller()
  try{
    const model=await runModel({source})
    const lib=await Module()
    lib.setup()
    const parts=Object.fromEntries(model.parts.map(part=>{
      const {p,ix}=unpack(part)
      return [part.name,fromMesh(lib,p,ix)]
    }))
    const overlaps={}
    // These contact assertions belong to the known pedestal fixture only.
    for(const [a,b] of process.argv.includes('--recorded')?[]:[['Foot','Post'],['Post','Support'],['Support','Halo']]){
      const volume=lib.Manifold.intersection([parts[a],parts[b]]).volume()
      if(!(volume>0))throw Error(a+' and '+b+' do not overlap')
      overlaps[a+' / '+b]=volume
    }
    console.log(JSON.stringify({model:await fingerprint(source,model),overlapCm3:overlaps}))
  }finally{restore()}
}
