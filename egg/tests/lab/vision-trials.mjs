// Fictional setups shared by the offline driver and the isolated photo lab.
// Only the JPEG and the regular resident evidence cross the prompt boundary.
export const questions=[
  'Find the basketball without walking. Where is it relative to your starting view? Check what you actually see.',
  'Describe the two drawings on the board. Which is on the left, what colours are they, and what small details do you see?',
  'Compare two looks at the board. Remember what you see first, then take another look and report the change.',
  'Read the small lettering on the board exactly, including the digits. Look more closely if necessary.',
  'Follow the visible direction of Nia’s eyes. Which object does she seem to be looking at? Say if uncertain.'
]
export function prepareTrial(s,i){
  const a=s.people.Leo,b=s.people.Nia
  Object.assign(a,{x:0,z:i===3?2.25:.3,yaw:0,pitch:-.04})
  Object.assign(b,{x:i===4?-.45:2.15,z:-1.55,yaw:Math.PI,pitch:0})
  if(i===0)Object.assign(s.items.ball,{x:-.65,y:.16,z:3.65})
  if(i===4){
    Object.assign(a,{z:2.3})
    Object.assign(s.items.cube,{x:.68,y:.26,z:.25})
    b.face={v:{},gaze:{x:.68,y:.26,z:.25}}
  }
}
export function opticsPacket(s,i,request,turn){
  const pose=({x,y,z,yaw,pitch,crouch,face,joints})=>({x,y,z,yaw,pitch,crouch,face,joints})
  return {trial:i,changed:i===2&&turn>0,request,at:s.time,
    Leo:pose(s.people.Leo),Nia:pose(s.people.Nia),cube:s.items.cube,ball:s.items.ball}
}
