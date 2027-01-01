import {placeImported} from './imports.js'
import {liveAssets} from './linuxdesktop.js'

export async function placeLibraryModel(s,id,api,active=()=>true){
  const session=s.session
  const r=await api('resident-pc',{op:'library',id,used:liveAssets(s)})
  if(!r?.ok)return {ok:false,text:r?.why||'The library model is unavailable.'}
  if(!active()||s.session!==session)return {ok:false,text:'The world changed before the model could be placed.'}
  const anchor=s.people.You&&!s.people.You.away?'You':Object.keys(s.minds).find(n=>s.people[n]&&!s.people[n].away)
  if(!anchor)return {ok:false,text:'Enter the world or wait for a resident to return before placing a model.'}
  return placeImported(s,'You',r.asset,{place:'nearby'},anchor)
}
