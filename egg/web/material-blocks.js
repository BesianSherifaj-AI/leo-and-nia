// A prefixed ID lets a sample keep its real colour even when a legacy block
// or a resident's named block has the same name. Never mutate the old palette.
import {catalogueIds,lookup,useMaterials} from './material-data.js'
let installed,revision,previous=[]
export function installSamples(kinds,s){
  useMaterials(s)
  if(installed===s?.materials&&revision===(s?.materialRev||0))return
  for(const id of previous)delete kinds[id]
  previous=[]
  for(const id of [...catalogueIds,...Object.keys(s?.materials||{})]){
    const d=lookup(id,s)
    if(!d||d.id!==id)continue
    const k='~'+id
    kinds[k]={name:d.name,material:id,sample:true,family:d.group,form:'cube',solid:true,
      color:d.color,clear:d.clear||undefined,glow:d.glow>0,slick:d.slippery}
    previous.push(k)
  }
  installed=s?.materials;revision=s?.materialRev||0
}
export function sampleBlock(kinds,s,name){
  if(!s||typeof name!=='string')return null
  installSamples(kinds,s)
  const d=lookup(name.replace(/^~/,''),s)
  return d&&kinds['~'+d.id]?'~'+d.id:null
}
