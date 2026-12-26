// From the measured state of a resident to the bones of a realistic body. Owner: team 4.
export function createMotion(body){
  return {update(p){body.root.position.set(p.x,p.y,p.z);body.root.rotation.y=-p.yaw}}
}
