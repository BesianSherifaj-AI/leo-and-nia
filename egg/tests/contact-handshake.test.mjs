// The handshake, measured on the figures the game draws: the skin of each right hand and forearm against the skin of
// the other, on the way in, through the hold with its shake, and on the way out. The palms and fingers press a few
// millimetres into each other, as the limits say; before, each hand cut 20 to 24 mm through the other.
import test from 'node:test'
import assert from 'node:assert/strict'
const {figures,clasp}=await import('./lab/contact-yard.mjs')
const figs=await figures()
for(const [d,o,deepest,hold] of [
  [.7,{},6,6],[.86,{},6,5],[1,{},6,5],[.86,{angle:.15},6,5],[.86,{fps:30},6,5],
  // The smallest hand in the largest presses deepest: a clasp is one shape, scaled.
  [.86,{heights:[1.55,1.95]},9,9],[.86,{heights:[1.95,1.55]},6.5,6.5],
  // From too close they first step back; and both stand turned away by 24 degrees.
  [.58,{},9.5,9.5],[.94,{both:.42},6,5]]){
  test('handshake at '+d+' m '+JSON.stringify(o)+' is hand against hand, not hand through hand',t=>{
    const r=clasp(figs,d,o)
    t.diagnostic(JSON.stringify({...r,gaps:undefined}))
    assert.ok(r.joined&&r.holdFrames>=.9*(o.fps||60),'they hold for about a second: '+r.holdFrames+' frames')
    assert.ok(Math.max(r.wayInMm,r.wayOutMm)<=deepest&&r.holdMm<=hold,'way in '+r.wayInMm+', hold '+r.holdMm+', way out '+r.wayOutMm+' mm: '+r.where)
    assert.equal(r.intoBodyMm,0,'the rest of the other body stays clear')
    assert.ok(r.palmTouchPercent.every(x=>x>=7),'both palms lie on the other hand: '+r.palmTouchPercent+' percent')
    for(const g of r.gaps){
      assert.ok(Math.min(g.middle.far,g.ring.far,g.pinky.far)<.005,'the closing fingers reach the other hand')
      assert.ok(g.thumb.far<.02,'the thumb closes over it')
    }
  })
}
