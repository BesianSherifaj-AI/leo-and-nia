import {hearthGeometry} from './hearth.js'
import {quarryGeometry} from './quarry.js'
import {pondBank,tarnBank} from './pondview.js'

// Generate once off the render thread. Transfer ownership, including the index.
for(const [name,build] of Object.entries({hearth:hearthGeometry,quarry:quarryGeometry,pond:pondBank,tarn:tarnBank})){
  const g=build(),index=g.index.array
  const attributes=Object.entries(g.attributes).map(([key,a])=>[key,a.array,a.itemSize])
  const {center,radius}=g.boundingSphere
  postMessage({name,index,attributes,center:center.toArray(),radius},
    [index.buffer,...attributes.map(a=>a[1].buffer)])
}
close()
