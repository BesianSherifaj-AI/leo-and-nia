// Decoder runs in a module worker. One padded strip holds four materials,
// with RGB / tangent X / tangent Y / roughness + AO in each 2x2 grid.
export function unpack(data, size, pad, layer, target) {
  const q = size + 2*pad, pitch = q*2*4, rowBelow = q*pitch
  let dst = layer*size*size*4
  for (let y=0; y<size; y++) {
    let p = (y+pad)*pitch + pad*4
    for (let x=0; x<size; x++, dst+=4, p+=4) {
      const px = data[p+4*q], py = data[p+rowBelow]
      const dx = px-127.5, dy = py-127.5
      const aux = p+rowBelow+4*q
      target.base[dst]   = data[p]
      target.base[dst+1] = data[p+1]
      target.base[dst+2] = data[p+2]
      target.base[dst+3] = data[aux]
      target.normal[dst]   = px
      target.normal[dst+1] = py
      target.normal[dst+2] = 128 + Math.sqrt(Math.max(0,127.5*127.5-dx*dx-dy*dy))
      target.normal[dst+3] = data[aux+1]
    }
  }
}

async function decode(depth, size, detail=false) {
  const length = size*size*4*depth
  const result = {base:new Uint8Array(length), normal:new Uint8Array(length), depth, size}
  const pad=detail ? 8 : size/64
  const edge=2*(size+2*pad)
  const canvas = new OffscreenCanvas(edge,edge)
  const ctx = canvas.getContext('2d', {willReadFrequently:true, alpha:false})
  for (let start=0; start<depth; start+=4) {
    const file=detail ? 'detail' : 'set'+String(start/4).padStart(2,'0')
    const url=new URL(file+'.webp',import.meta.url)
    const res=await fetch(url)
    if (!res.ok) throw Error(url.pathname+' HTTP '+res.status)
    const rows=Math.min(depth-start,4)
    const blob=await res.blob()
    const bitmap=await createImageBitmap(blob, {
      resizeWidth:edge, resizeHeight:rows*edge, resizeQuality:'high', colorSpaceConversion:'none'
    })
    try {
      for (let i=0; i<rows; i++) {
        ctx.drawImage(bitmap, 0,-i*edge)
        unpack(ctx.getImageData(0,0,edge,edge).data, size, pad, start+i, result)
      }
    } finally { bitmap.close() }
  }
  return result
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = async ({data:{depth,size,detail,close}}) => {
    try {
      const main = await decode(depth,size)
      const extra = detail ? await decode(2,1024,true) : close ? await decode(8,512) : null
      const transfer = [main.base.buffer,main.normal.buffer]
      if (extra) transfer.push(extra.base.buffer,extra.normal.buffer)
      self.postMessage({main, extra}, transfer)
    } catch (error) {
      self.postMessage({error:String(error)})
    }
  }
}
