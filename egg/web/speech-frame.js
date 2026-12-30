// The sprite faces the camera and its tail is at the bottom centre.
export function fitSpeechBubble(sprite,camera,speaker,minHeight=0,margin=.96,top=margin){
  const p=sprite.position.clone().applyMatrix4(camera.matrixWorldInverse),depth=-p.z
  const point=speaker.clone().project(camera)
  if(depth<=camera.near||depth>=camera.far||Math.max(Math.abs(point.x),Math.abs(point.y),Math.abs(point.z))>1)return false
  p.applyMatrix4(camera.projectionMatrix)
  const e=camera.projectionMatrix.elements,units=camera.isPerspectiveCamera?depth:1
  const halfWidth=sprite.scale.x*e[0]/(2*units),height=sprite.scale.y*e[5]/units
  const scale=Math.max(1,minHeight/height)
  if(Math.abs(p.x)+halfWidth*scale>margin||p.y<-margin||p.y+height*scale>Math.min(margin,top))return false
  sprite.scale.x*=scale;sprite.scale.y*=scale
  return true
}

// A bubble already on screen can lose its anchor during the line. Keep the
// rounded panel in the picture and let the speaker label identify it.
export function placeSpeechBubble(sprite,camera,minHeight,top,margin=.96,bottom=-.96){
  const p=sprite.position.clone().applyMatrix4(camera.matrixWorldInverse),e=camera.projectionMatrix.elements
  const offscreen=-p.z<=camera.near||-p.z>=camera.far
  if(offscreen)p.set(0,0,-(camera.near+camera.far)/2)
  const units=camera.isPerspectiveCamera?-p.z:1
  const width=sprite.scale.x*e[0]/units,height=sprite.scale.y*e[5]/units
  const scale=Math.min(Math.max(1,minHeight/height),2*margin/width,(top-bottom)/height)
  const half=width*scale/2
  p.applyMatrix4(camera.projectionMatrix)
  p.x=Math.max(half-margin,Math.min(margin-half,p.x))
  p.y=offscreen?(top+bottom-height*scale)/2:Math.max(bottom,Math.min(top-height*scale,p.y))
  sprite.position.copy(p.unproject(camera));sprite.scale.x*=scale;sprite.scale.y*=scale
}
