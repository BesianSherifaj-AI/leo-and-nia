import * as T from './vendor/three.module.min.js'

// A common program and material can draw a crowd when the small set of
// joint targets is looked up by wearer. Row zero is the flat Studio preview.
const width=13,capacity=64,stride=width*4
const pixels=new Float32Array(stride*capacity)
const free=Array.from({length:capacity-1},(_,i)=>capacity-1-i)
export const motionMap=new T.DataTexture(pixels,width,capacity,T.RGBAFormat,T.FloatType)
motionMap.needsUpdate=true

export function motionSlot(){
  let row=free.pop()
  if(row===undefined)throw Error('Wardrobe pose table full')
  const offset=row*stride
  return {row,
    write(mix,drift,lift,points){
      if(!row)return
      mix.toArray(pixels,offset)
      drift.toArray(pixels,offset+4)
      lift.toArray(pixels,offset+8)
      if(points)for(let i=0;i<10;i++)points[i].toArray(pixels,offset+12+i*4)
      motionMap.needsUpdate=true
    },
    dispose(){
      if(!row)return
      pixels.fill(0,offset,offset+stride)
      free.push(row)
      row=0
      motionMap.needsUpdate=true
    }}
}

