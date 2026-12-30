// Keep a bottom-anchored speech sprite inside a perspective camera's picture.
export function fitSpeechBubble(sprite,camera,margin=.96){
  if(!camera?.isPerspectiveCamera)return false
  camera.updateMatrixWorld()
  const p=sprite.position.clone().applyMatrix4(camera.matrixWorldInverse),depth=-p.z,e=camera.projectionMatrix.elements
  if(depth<=camera.near||!e[0]||!e[5])return false
  const halfW=depth/e[0],halfH=depth/e[5],left=halfW*(e[8]-margin),right=halfW*(e[8]+margin),bottom=halfH*(e[9]-margin),top=halfH*(e[9]+margin)
  const scale=Math.min(1,(right-left)/sprite.scale.x,(top-bottom)/sprite.scale.y)
  sprite.scale.x*=scale;sprite.scale.y*=scale
  p.x=Math.max(left+sprite.scale.x/2,Math.min(right-sprite.scale.x/2,p.x))
  p.y=Math.max(bottom,Math.min(top-sprite.scale.y,p.y))
  sprite.position.copy(p.applyMatrix4(camera.matrixWorld))
  return true
}
