import assert from 'node:assert/strict'
import {test} from 'node:test'
import {PerspectiveCamera,Vector3} from '../web/vendor/three.module.min.js'
test('automatic speech bubble stays inside landscape and portrait pictures',async()=>{
  const {fitSpeechBubble}=await import('../web/speech-frame.js')
  for(const aspect of [16/9,9/16]){
    // A bottom-anchored bubble above this speaker extends beyond the old frame.
    assert.ok(1.8+1>3*Math.tan(Math.PI/8))
    const camera=new PerspectiveCamera(45,aspect,.1,100);camera.updateProjectionMatrix();camera.updateMatrixWorld()
    for(const position of [new Vector3(0,1.8,-3),new Vector3(2,0,-3),new Vector3(0,0,-3)]){
      const sprite={position:position.clone(),scale:new Vector3(2,1,1)}
      assert.equal(fitSpeechBubble(sprite,camera),true)
      const p=sprite.position.clone().applyMatrix4(camera.matrixWorldInverse),halfH=-p.z*Math.tan(Math.PI/8),halfW=halfH*aspect
      assert.ok(p.x-sprite.scale.x/2>=-halfW*.96-1e-6);assert.ok(p.x+sprite.scale.x/2<=halfW*.96+1e-6)
      assert.ok(p.y>=-halfH*.96-1e-6);assert.ok(p.y+sprite.scale.y<=halfH*.96+1e-6)
    }
    assert.equal(fitSpeechBubble({position:new Vector3(0,0,2),scale:new Vector3(1,1,1)},camera),false)
  }
})
