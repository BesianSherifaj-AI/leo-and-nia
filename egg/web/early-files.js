// Files of the residents that a page already asked for. Nothing is requested here: a page that wants
// a head start puts its promise in, and the place that builds the body takes the bytes out once.
const early=new Map()
export const offered=id=>early.has(id)
export const offerBody=(id,file,cancel)=>{early.set(id,{file,cancel})}
// Null means: nothing came early, ask in the ordinary way.
export async function earlyBody(id,signal){
  const begun=early.get(id)
  if(!begun)return null
  early.delete(id)
  let stop
  try{
    return await Promise.race([begun.file,new Promise((_,reject)=>{
      stop=()=>{begun.cancel();reject(Error('cancelled'))}
      if(signal?.aborted)stop()
      else signal?.addEventListener('abort',stop,{once:true})
    })])
  }finally{signal?.removeEventListener('abort',stop)}
}
