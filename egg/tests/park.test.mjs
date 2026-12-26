import test from 'node:test'
import assert from 'node:assert/strict'
import {goalNet,netMotion} from '../web/park.js'
import {pitch} from '../web/places.js'

test('both nets fit the same posts, sag between the stays and close the sides',()=>{
  const east=goalNet(1),west=goalNet(-1)
  const a=east.attributes.position,b=west.attributes.position
  assert.ok(east.index.array.every(i=>i<a.count))
  let ends=0,sag=false,side=false
  for(let i=0;i<a.count;i++){
    const x=a.getX(i),y=a.getY(i),z=a.getZ(i)
    assert.ok(x===-b.getX(i)&&y===b.getY(i)&&z===b.getZ(i))
    assert.ok(x>=0&&x<1.21&&y>=0&&y<=pitch.bar)
    if(x===0&&y===pitch.bar&&Math.abs(Math.abs(z)-pitch.goal)<1e-5)ends++
    if(Math.abs(z)<.01&&Math.abs(x-.68)<.002&&y<pitch.bar*.84)sag=true
    if(Math.abs(z)>pitch.goal+.03&&x>.2&&x<.48&&y<1)side=true
  }
  assert.ok(ends>=2&&sag&&side)
  east.dispose();west.dispose()
})

test('a ball stretches only the net it reaches, then the cords settle exactly',()=>{
  for(const side of [-1,1]){
    const g=goalNet(side),move=netMotion(g,side),p=g.attributes.position
    const rest=p.array.slice()
    const hit=Object.freeze({x:pitch.x+side*(pitch.rx+.9),y:.67,z:pitch.z+.27})
    move(hit,.05)
    move({...hit,x:pitch.x-side*(pitch.rx+.9)},.05)
    move({...hit,x:pitch.x+side*(pitch.rx+.04)},.05)
    assert.deepEqual(p.array,rest)
    move(hit,.05)
    let max=0
    for(let i=0;i<p.count;i++){
      const displacement=(p.getX(i)-rest[3*i])*side
      max=Math.max(max,displacement)
      if(rest[3*i]===0||Math.abs(rest[3*i+2])>=pitch.goal)assert.equal(Math.abs(displacement),0)
    }
    assert.ok(max>.14&&max<.37)
    move(hit,1.3)
    assert.deepEqual(p.array,rest)
    move(hit,.05)
    assert.deepEqual(p.array,rest)
    move(null,.04)
    move({...hit,x:pitch.x+side*(pitch.rx+.44),z:pitch.z+pitch.goal},.05)
    assert.ok(p.array.some((v,i)=>i%3===2&&v>rest[i]+.1))
    g.dispose()
  }
})

test('a hidden ball cannot disturb the net, and a strike from behind pushes inward',()=>{
  const g=goalNet(1),move=netMotion(g,1),p=g.attributes.position
  const rest=p.array.slice(),ball={x:pitch.x+pitch.rx+.98,y:.51,z:pitch.z,vx:-3}
  move({...ball,hidden:true},.06)
  assert.deepEqual(p.array,rest)
  move(ball,.06)
  assert.ok(p.array.some((v,i)=>i%3===0&&v<rest[i]-.12))
  assert.ok(p.array.every((v,i)=>i%3===0||v===rest[i]))
  g.dispose()
})
