import * as T from './vendor/three.module.min.js'

// A common program and material can draw a crowd when the small set of
// joint targets is looked up by wearer. Row zero is the flat Studio preview.
const width=13,capacity=64,stride=width*4
// The dress keeps its palm contacts on a second row. Sharing their slots
// with the upper arms made the contact surface jump when a sleeve moved.
const pixels=new Float32Array(stride*capacity*2)
const free=Array.from({length:capacity-1},(_,i)=>capacity-1-i)
export const motionMap=new T.DataTexture(pixels,width,capacity*2,T.RGBAFormat,T.FloatType)
motionMap.needsUpdate=true

export function motionSlot(){
  let row=free.pop()
  if(row===undefined)throw Error('Wardrobe pose table full')
  const offset=row*stride
  return {row,
    write(mix,drift,lift,points,gait,hands,support,load){
      if(!row)return
      mix.toArray(pixels,offset)
      drift.toArray(pixels,offset+4)
      lift.toArray(pixels,offset+8)
      if(points)for(let i=0;i<10;i++)points[i].toArray(pixels,offset+12+i*4)
      if(hands){
        const extra=offset+stride*capacity
        gait.toArray(pixels,extra)
        support.toArray(pixels,extra+20)
        pixels[extra+24]=load
        for(let i=0;i<4;i++)hands[i].toArray(pixels,extra+4+i*4)
      }
      motionMap.needsUpdate=true
    },
    dispose(){
      if(!row)return
      pixels.fill(0,offset,offset+stride)
      pixels.fill(0,offset+stride*capacity,offset+stride*(capacity+1))
      free.push(row)
      row=0
      motionMap.needsUpdate=true
    }}
}

