// On Direct3D the browser builds each vertex shader a second time, inside the
// first real draw and with every picture waiting behind it, when a float input
// is fed from plain bytes or shorts (bone numbers, hair fibres, seam rows).
// The same whole numbers as floats use the shader that was linked ahead of
// time. Normalized data and true integer inputs already do, and stay as they are.
import {BufferAttribute,IntType} from './vendor/three.module.min.js'

const narrow=a=>a instanceof Uint8Array||a instanceof Uint16Array||a instanceof Int8Array||
  a instanceof Int16Array||a instanceof Uint8ClampedArray

export function needsFloat(a){
  return !!a&&a.isBufferAttribute===true&&!a.isInterleavedBufferAttribute&&!a.normalized&&
    a.gpuType!==IntType&&narrow(a.array)
}

// Every value up to 65535 is exact in a float, so the picture does not change.
export function asFloat(a){
  const b=new a.constructor(new Float32Array(a.array),a.itemSize,false)
  b.name=a.name;b.usage=a.usage
  if(a.isInstancedBufferAttribute)b.meshPerAttribute=a.meshPerAttribute
  if(a.onUploadCallback!==BufferAttribute.prototype.onUploadCallback)b.onUploadCallback=a.onUploadCallback
  return b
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
    if(count)count.bytes+=b.array.byteLength-a.array.byteLength
  }
  return changed
}

// One look per geometry for the draw path. True when something was replaced:
// that draw must wait one picture, because the new data is not uploaded yet.
export function inputGate(count){
  const seen=new WeakMap()
  return geometry=>{
    const list=geometry.attributes
    if(seen.get(geometry)===list)return false
    seen.set(geometry,list)
    return floatInputs(geometry,count)>0
  }
}
