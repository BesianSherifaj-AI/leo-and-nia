// The sprite faces the camera and its tail is at the bottom centre.
export function fitSpeechBubble(sprite,camera,speaker,minHeight=0,margin=.96){
  const p=sprite.position.clone().applyMatrix4(camera.matrixWorldInverse),depth=-p.z
  const point=speaker.clone().project(camera)
  if(depth<=camera.near||depth>=camera.far||Math.max(Math.abs(point.x),Math.abs(point.y),Math.abs(point.z))>1)return false
  p.applyMatrix4(camera.projectionMatrix)
  const e=camera.projectionMatrix.elements,units=camera.isPerspectiveCamera?depth:1
  const halfWidth=sprite.scale.x*e[0]/(2*units),height=sprite.scale.y*e[5]/units
  const scale=Math.max(1,minHeight/height)
  if(Math.abs(p.x)+halfWidth*scale>margin||p.y<-margin||p.y+height*scale>margin)return false
  sprite.scale.x*=scale;sprite.scale.y*=scale
  return true
}
