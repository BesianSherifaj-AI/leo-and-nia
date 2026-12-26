// The telescope stands on a tall tripod and has an angled eyepiece. Whoever wants to see something
// brings an eye to it: this finds the place for the feet, the bend of the knees and of the trunk.
import {solids} from './places.js'
const {PI,sin,cos,min,max}=Math,rad=PI/180
export const pivot={x:solids.telescope.x,y:1.43,z:solids.telescope.z}
// In the frame of the tube, z towards the object: the corner of the diagonal, and its direction up and back.
export const corner=-.352,slant=PI/4,eyecup=.075
const relief=.03 // from the cup to the middle of the eyeball
const behind=(alt,along)=>({
  back:-corner*cos(alt)+along*(cos(slant)*cos(alt)+sin(slant)*sin(alt)),
  y:pivot.y+corner*sin(alt)+along*(sin(slant)*cos(alt)-cos(slant)*sin(alt))
})
export const eyepieceAt=(alt,along=eyecup)=>behind(alt*rad,along)
// Where the eyes of a body of size 1 are, measured on the real skeletons: height, and distance before the feet.
export const eyesOf=(bow,bend,pitch)=>({y:1.583+.09*pitch-bend-.25*bow*bow,ahead:.14+.497*bow-.083*bow*bow-.27*bend-.055*pitch})
export function stance(alt,size=1){
  const a=max(-20,min(90,alt))*rad,eye=behind(a,eyecup+relief),pitch=max(-.75,min(.6,a-slant))
  let bow=0,bend=0,q
  // First the trunk, then the knees. A steep view needs more trunk, or the feet would stand in the tripod.
  for(bow=0;;bow+=.02){
    const want=max(0,(eyesOf(bow,0,pitch).y*size-eye.y)/size)
    bend=min(.62,want);q=eyesOf(bow,bend,pitch)
    if(bow>=.94||eye.back+q.ahead*size>=.5&&bend<=.12+.42*bow)break
  }
  return {bow,bend,pitch,distance:eye.back+q.ahead*size,miss:q.y*size-eye.y}
}
// The focus knobs left and right of the tube.
export function knob(alt,side){
  const a=alt*rad
  return {back:.241*cos(a),y:pivot.y-.241*sin(a),side:side*.112}
}
