// What the 45-minute run showed about dancing: after a tried dance draft, every next question about
// the dance failed in a few milliseconds and the resident read “That answer was unclear”. The model
// was never asked: the picture of the tried moves was a PNG, and the Egg sends JPEG pictures only.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {reviewImage} from '../web/moves.js'

test('the picture of a tried dance is one the Egg will send to the mind',()=>{
  const asked=[]
  const pen=new Proxy({},{get:(_,name)=>name==='measureText'?()=>({width:10}):()=>{},set:()=>true})
  const before=globalThis.document
  globalThis.document={createElement:kind=>{
    assert.equal(kind,'canvas')
    return {width:0,height:0,getContext:()=>pen,toDataURL(type='image/png'){asked.push(type);return 'data:'+type+';base64,AAAA'}}
  }}
  try{
    const at=(x,y,z)=>({x,y,z})
    const frame=t=>({t,x:0,y:0,z:0,yaw:0,hand:at(.3,1.1,.2),left:at(-.3,1.1,.2),feet:{left:at(-.1,0,0),right:at(.1,0,0)},
      elbows:{left:at(-.25,1.2,0),right:at(.25,1.2,0)},knees:{left:at(-.1,.5,0),right:at(.1,.5,0)}})
    const s={minds:{Leo:{}},people:{Leo:{x:0,y:0,z:0,yaw:0}},
      moveTrials:{Leo:{frames:[frame(0),frame(.5),frame(1)],draft:{keys:[{t:0,values:{}},{t:.5,values:{right:[.2,.3,.2]}}]},report:{}}}}
    const url=reviewImage(s,'Leo')
    // The server's own rule, read from where it is written (inference._messages).
    const rule=/prefix != "(data:image\/[a-z]+;base64)"/.exec(readFileSync(new URL('../inference.py',import.meta.url),'utf8'))
    assert.ok(rule,'the rule for inline pictures is still where this test reads it')
    assert.equal(url.split(',')[0],rule[1])
    assert.deepEqual(asked,['image/jpeg'])
  }finally{
    if(before===undefined)delete globalThis.document;else globalThis.document=before
  }
})
