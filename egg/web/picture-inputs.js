// On Direct3D the browser builds each vertex shader a second time, inside the
// first real draw and with every picture waiting behind it, when a float input
// is fed from plain bytes or shorts (bone numbers, hair fibres, seam rows).
// The same whole numbers as floats use the shader that was linked ahead of
// time. Normalized data and true integer inputs already do, and stay as they are.
import {BufferAttribute,InstancedBufferAttribute,IntType} from './vendor/three.module.min.js'

const narrow=a=>a instanceof Uint8Array||a instanceof Uint16Array||a instanceof Int8Array||
  a instanceof Int16Array||a instanceof Uint8ClampedArray

export function needsFloat(a){
  return !!a&&a.isBufferAttribute===true&&!a.isInterleavedBufferAttribute&&!a.normalized&&
    a.gpuType!==IntType&&narrow(a.array)
}

// Every value up to 65535 is exact in a float, so the picture does not change.
// Three's Uint16BufferAttribute and its kin turn whatever they are given back into
// shorts, so the copy is made from the plain kinds.
export function asFloat(a){
  const array=new Float32Array(a.array)
  const b=a.isInstancedBufferAttribute?new InstancedBufferAttribute(array,a.itemSize,false,a.meshPerAttribute):new BufferAttribute(array,a.itemSize,false)
  b.name=a.name;b.usage=a.usage
  if(a.onUploadCallback!==BufferAttribute.prototype.onUploadCallback)b.onUploadCallback=a.onUploadCallback
  return b
}

// New data reaches the graphics card when Three next looks at its geometry, which is not
// always before the next draw: a geometry is looked at once per picture, and for a thing
// that casts a shadow that look can fall before the data was replaced. A draw in between
// would leave the input unbound, and Three would not bind it again afterwards. So each
// replaced attribute is remembered until the card has it.
const waiting=new WeakMap()
function track(geometry,name,b){
  let wait=waiting.get(geometry)
  if(!wait)waiting.set(geometry,wait={inputs:new Map(),skipped:0})
  wait.inputs.set(b,name)
  const told=b.onUploadCallback
  b.onUploadCallback=function(){wait.inputs.delete(b);return told.call(this)}
}
// True while a draw of this geometry must wait. An attribute that somebody replaced again
// is no longer waited for. Three uploads in its next render call that looks at the thing,
// never inside a draw, so the wait normally lasts for the rest of one render call. Should
// the upload never come, the wait ends after a few pictures: a thing that is drawn the old
// way is better than a thing that is never drawn. `picture` is the number of the render
// call. One call draws a geometry several times (each shadow, each material group, the
// picture itself), and those must not use the patience up before Three had its chance.
// Without a number every draw counts.
export function awaitsUpload(geometry,patience=8,picture){
  const wait=waiting.get(geometry)
  if(!wait)return false
  const list=geometry.attributes
  for(const [b,name] of wait.inputs)if(list[name]!==b)wait.inputs.delete(b)
  if(wait.inputs.size){
    if(picture===undefined){if(wait.skipped++<patience)return true}
    else{
      if(wait.picture!==picture){wait.picture=picture;wait.skipped++}
      if(wait.skipped<=patience)return true
    }
  }
  waiting.delete(geometry)
  return false
}

// Returns how many attributes were replaced. A second call finds nothing to do.
export function floatInputs(geometry,count){
  const list=geometry?.attributes
  let changed=0
  if(!list)return changed
  for(const name in list){
    const a=list[name]
    if(!needsFloat(a))continue
    const b=asFloat(a)
    list[name]=b;changed++
    track(geometry,name,b)
    if(count)count.bytes+=b.array.byteLength-a.array.byteLength
  }
  return changed
}

// One look per geometry for the draw path. True when the draw must wait: something was
// replaced just now, or was replaced earlier and is not uploaded yet.
// `picture` tells the number of the current render call, if the renderer has one.
export function inputGate(count,picture){
  const seen=new WeakMap()
  return geometry=>{
    const list=geometry.attributes
    if(seen.get(geometry)!==list){
      seen.set(geometry,list)
      floatInputs(geometry,count)
    }
    return awaitsUpload(geometry,8,picture?.())
  }
}
