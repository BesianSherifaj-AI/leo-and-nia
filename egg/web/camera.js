// The tracked camera follows at the render rate, independent of snapshot gaps.
export function easeFollow(pan,person,dt){
  const k=dt?1-Math.exp(-dt*5):1
  pan.x+=(person.x-.42-pan.x)*k
  pan.y+=(person.y-pan.y)*k
  pan.z+=(person.z-.15-pan.z)*k
  return pan
}

// Authored shots are sampled on the caller's frame and retain their exact path.
export function copyShot(shot,next){
  shot.pos.copy(next.pos);shot.target.copy(next.target);shot.fov=next.fov
  shot.kind=next.kind||'Live';shot.near=next.near||.04
  shot.focus=next.focus;shot.blur=next.blur;shot.manual=!!next.manual;shot.type=next.type
  return shot
}
