// Visual regression fixture for the real viewer. setup=masonry.mjs&sample=house|pavilion|garden|shop
import {saveBlock} from '../../web/blockkit.js'
export default async function(s,{query,report}){
  if(query.has('surfaces')){
    const surfaces=await import('../../web/materials.js')
    const {useBlockMaterials}=await import('../../web/blockfinish.js')
    useBlockMaterials(surfaces)
    await surfaces.loadMaterials()
  }
  const sample=query.get('sample')||'house',cells=s.grid.cells
  const set=(x,y,z,k,d=0,on=0)=>{cells[[x-38,y,z+8]]=[k,d,on,0]}
  function fill(x,y,z,w,h,d,k,dir=0){
    for(let a=0;a<w;a++)for(let b=0;b<h;b++)for(let c=0;c<d;c++)set(x+a,y+b,z+c,k,dir)
  }
  const floor=(x,z,w,d,k)=>fill(x,0,z,w,1,d,k)
  if(sample==='shop'){
    fill(-7,0,-2,14,8,1,'red brick')
    floor(-8,-1,16,5,'dark concrete')
    for(const x of [-6,5])fill(x,1,-1,1,7,1,'pipe')
    for(const x of [-5,4])fill(x,1,-1,1,6,1,'charred wood')
    for(const y of [1,6])fill(-4,y,-1,8,1,1,'beam')
    const rows=[['lamp','motor','piston','sticky','launcher','lamp'],['fan','display','chip','sensor','battery','fan']]
    for(const [j,list] of rows.entries())for(const [i,k] of list.entries())set(-3+i,2+j*2,-1,k,2,['fan','lamp','motor','display','chip'].includes(k)?1:0)
    for(const x of [-4,3])fill(x,2,-1,1,4,1,'pipe')
    fill(-3,1,0,6,1,1,'belt',1)
    for(let i=0;i<6;i++)set(i-3,1,0,'belt',1,1)
    fill(-3,5,-1,6,1,1,'gutter')
    set(-1,2,-1,'piston',2,1);set(-1,2,0,'head',2)
    fill(-7,7,-1,14,1,3,'walnut plank')
    return
  }
  const garden=sample==='garden',pavilion=sample==='pavilion'
  const path=saveBlock(s,'You',{name:'Basalt paving',form:'path',material:'slate'}).id
  const glass=saveBlock(s,'You',{name:'Fixed glazing',form:'pane',material:'glass',opacity:.18}).id
  const wood=saveBlock(s,'You',{name:'Rafter',form:'beam',material:'walnut'}).id
  const post=saveBlock(s,'You',{name:'Steel post',form:'pillar',material:'iron'}).id
  const table=saveBlock(s,'You',{name:'Table end',form:'carved',material:'walnut',voxels:Array.from({length:512},(_,i)=>i>=448||([3,4].includes(i%8)&&[3,4].includes((i>>3)%8))?'1':'0').join('')}).id
  floor(-8,-6,16,12,'limestone')
  floor(-7,-5,14,10,'oak plank')
  for(const x of [-7,6])for(const z of [-5,3])fill(x,1,z,1,6,1,'pillar')
  for(let y=1;y<7;y++){
    for(let x=-7;x<7;x++){
      set(x,y,-5,pavilion?'pane':'walnut plank')
      if(!pavilion&&(x<-4||x>3))set(x,y,3,x<0?'buff brick':'cedar')
      else if(x!==-1&&x!==0)set(x,y,3,x%3===0?glass:'pane')
    }
    for(let z=-4;z<3;z++)for(const x of [-7,6])set(x,y,z,pavilion?'pane':'limestone',1)
  }
  for(const x of [-7,6])fill(x,1,3,1,6,1,post)
  fill(-8,7,-6,16,1,12,'walnut plank')
  fill(-8,8,-6,16,1,12,'slab')
  for(let i=-5;i<=5;i+=2){
    fill(i,6,-4,1,1,7,wood,1)
    fill(i,6,4,1,1,2,wood,1)
  }
  for(const x of [-5,5])set(x,6,1,'lamp',0,1)
  fill(-3,2,0,6,1,2,'table top')
  for(const x of [-3,2])for(const z of [0,1]){set(x,1,z,post);set(x,2,z,table)}
  for(const x of [-2,1])for(const z of [-1,2])set(x,1,z,'seat')
  for(const x of [-6,5])fill(x,1,4,2,1,1,'plant box')
  floor(-4,6,8,1,'slab')
  for(let z=7;z<19;z++){
    floor(-2,z,4,1,garden?path:'path')
    if(pavilion)floor(-15,z,13,1,'water')
    for(const sign of [-1,1]){
      const x=sign===1?2:-3
      if(!pavilion||sign===1){
        set(x,0,z,'plant box')
        if(z%5===0){set(x,0,z,'basalt');set(x,1,z,'torchlight')}
        else if(garden){set(x+sign,0,z,z%3?'grass':'plant box');if(z%3===1)set(x+sign,1,z,'flower')}
      }
    }
  }
  if(pavilion)floor(-15,6,12,1,'water')
  if(garden)for(let z=7;z<18;z++)for(const x of [4,-5])set(x,0,z,'fence',1)
  if(!pavilion)fill(-6,8,-4,2,4,2,'dark brick')
  report.total=Object.keys(cells).length
}
