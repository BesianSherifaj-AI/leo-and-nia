// The kind=Valley camera retains the near half of the shell. Use &mode=Top for the overhead view.
import {loadMaterials} from '../../web/materials.js'
import {refreshSky} from '../../web/clock.js'

export default async (s,{room,query,report})=>{
  const bank=await loadMaterials()
  report.surfaceTier=bank?.quality
  if(query.has('clock'))refreshSky(s)
  if(query.has('lights'))s.sky.lights=query.get('lights')
  if(query.has('empty'))for(const p of Object.values(s.people))p.away=true
  if(query.has('beds'))s.garden=['tomato','basil','sunflower','strawberry'].map((seed,i)=>({seed,grown:.68+.1*i,water:.6,at:1}))
  if(query.has('cook'))s.pot={state:'done just right',parts:['tomato','carrot','corn','water'],at:s.time-9}

  // Count reachable buffers only once, including unused art and the shared material bank.
  // Excludes driver overhead, shadow, environment and post targets owned by Picture.
  window.placeBytes=()=>{
    const buffers=new Set(),textures=new Set(),scene=room.decor.room.parent
    let maps=0,geometry=0
    function add(a){
      const b=a?.array?.buffer
      if(!b||buffers.has(b))return
      geometry+=b.byteLength;buffers.add(b)
    }
    function addTexture(map){
      if(!map?.isTexture||textures.has(map)||!map.image)return
      textures.add(map)
      const {width,height,depth=1}=map.image
      maps+=width*height*depth*4*(map.generateMipmaps?4/3:1)
    }
    addTexture(bank?.base);addTexture(bank?.normal)
    scene.traverse(o=>{
      if(o.geometry){
        for(const a of Object.values(o.geometry.attributes))add(a)
        add(o.geometry.index);add(o.instanceMatrix);add(o.instanceColor)
      }
      if(o.material)for(const v of Object.values(o.material))addTexture(v)
    })
    for(const texture of room.decor.placeMaps)addTexture(texture)
    return {geometry,maps:Math.ceil(maps),estimatedMB:+((maps+geometry)/1e6).toFixed(2)}
  }
}
