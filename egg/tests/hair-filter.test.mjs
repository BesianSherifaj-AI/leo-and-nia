import assert from 'node:assert/strict'
import {clipSize as n,clipTile} from '../web/hair-filter.js'

// The renderer builds linear mipmaps from these two data channels.
// Their last mip must have zero net effect on coverage and hair dye.
const tile=clipTile()
assert.equal(tile.length,2*n*n)
assert.deepEqual(tile,clipTile())
for(let channel=0;channel<2;channel++){
  let mip=Float64Array.from(tile.filter((_,i)=>i%2===channel),v=>v-128)
  const power=a=>a.reduce((sum,v)=>sum+v*v,0)/a.length
  const detail=power(mip)
  assert.ok(detail>20**2,'close strokes are missing')

  // A regular comb remains correlated after translating it by one
  // period. Check horizontal, vertical and diagonal shifts past a tuft.
  for(const [dx,dy] of [[1,0],[0,1],[1,1],[1,-1]]){
    for(let lag=channel?28:10;lag<=n/2;lag++){
      let dot=0
      for(let y=0;y<n;y+=2)for(let x=0;x<n;x+=2){
        const i=(x+dx*lag+n)%n,j=(y+dy*lag+n)%n
        dot+=mip[y*n+x]*mip[j*n+i]
      }
      assert.ok(4*Math.abs(dot)/(n*n*detail)<.10,'periodic stubble at '+lag)
    }
  }
  for(let size=n;size>1;size/=2){
    const next=new Float64Array(size*size/4)
    for(let j=0;j<next.length;j++){
      const i=2*(j%(size/2))+2*size*Math.floor(j/(size/2))
      next[j]=(mip[i]+mip[i+1]+mip[i+size]+mip[i+size+1])*.25
    }
    assert.ok(power(next)<power(mip),'unresolved detail must lose contrast')
    mip=next
  }
  assert.ok(Math.abs(mip[0])<.5,'the fade changes colour at a distance')
}
