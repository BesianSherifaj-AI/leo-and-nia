// Static equivalents of the two generated Embind call wrappers in the
// bundled Manifold build. Keep the worker's CSP free of string evaluation.
export function bindInvoker(name,types,method,stack,invoke,target,fail,release){
  const first=method?1:2,arity=types.length-2
  function call(...args){
    if(args.length!==arity)fail('function '+name+' called with '+args.length+' arguments, expected '+arity)
    const destructors=stack?[]:null,wire=[]
    if(method)wire.push(types[1].toWireType(destructors,this))
    for(let i=0;i<arity;i++)wire.push(types[i+2].toWireType(destructors,args[i]))
    const result=invoke(target,...wire)
    if(stack)release(destructors)
    else for(let i=first;i<types.length;i++){
      const destroy=types[i].destructorFunction
      if(destroy!==null)destroy(wire[i-first])
    }
    if(types[0].name!=='void')return types[0].fromWireType(result)
  }
  return Object.defineProperty(call,'length',{value:arity})
}

export function bindCaller(types,ret,kind,convert){
  return (obj,func,destructors,ptr)=>{
    const args=[]
    for(const type of types){
      args.push(type.readValueFromPointer(ptr))
      ptr+=type.argPackAdvance
    }
    if(kind===0)args.unshift(obj)
    const result=kind===1?Reflect.construct(func,args):func.call(...args)
    if(!ret.isVoid)return convert(ret,destructors,result)
  }
}
