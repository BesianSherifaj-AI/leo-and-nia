// Manifold's two generated Embind adapters, expressed as closures so the
// modeller runs under the studio's existing script policy. No dynamic JS.
export function bindCpp(types,method,returns,stack,invoke,target,cleanup,error,name){
  const first=method?1:2
  function call(...args){
    if(args.length!==types.length-2)error(name+' expects '+(types.length-2)+' arguments.')
    const drops=stack?[]:null,values=[]
    let result
    try{
      for(let i=first;i<types.length;i++)values.push(types[i].toWireType(drops,i===1?this:args[i-2]))
      result=invoke(target,...values)
    }finally{
      if(drops)cleanup(drops)
      else for(let i=0;i<values.length;i++)types[i+first].destructorFunction?.(values[i])
    }
    if(returns)return types[0].fromWireType(result)
  }
  return Object.defineProperty(call,'length',{value:types.length-2})
}

export function bindJs(types,kind,result,encode){
  return (object,fn,drops,address)=>{
    const args=[]
    for(const t of types){
      args.push(t.readValueFromPointer(address))
      address+=t.argPackAdvance
    }
    const value=kind===1?Reflect.construct(fn,args):Reflect.apply(fn,kind===0?object:args.shift(),args)
    if(!result.isVoid)return encode(result,drops,value)
  }
}
