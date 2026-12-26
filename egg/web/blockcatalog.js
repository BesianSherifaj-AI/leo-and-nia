// Catalogue names are also the words accepted by the workbench and the site.
const families={
  wood:{oak:'b68a58','oak plank':'bc9263',walnut:'75503b','walnut plank':'805f48',cedar:'aa6748',pine:'dbb783','charred wood':'433c38',bamboo:'c5ac68'},
  stone:{limestone:'c9bca6',slate:'59606a',granite:'908b89',marble:'dedbd3',basalt:'474748',sandstone:'cdab7e',cobblestone:'888580'},
  brick:{'red brick':'a1523f','buff brick':'c6a076','dark brick':'6a4842','white brick':'dad3c6',terracotta:'bf704f'},
  concrete:{concrete:'aaa9a4','dark concrete':'706f6b','white concrete':'d6d3cb',terrazzo:'c7baae'},
  plaster:{plaster:'e4daca',limewash:'ebe3d1','clay plaster':'b77c61','sage plaster':'9ca693'},
  metal:{steel:'a3abb0','brushed steel':'b9c0c4',iron:'5a6065',copper:'b9714d',brass:'bc975a',zinc:'818c91','hammered bronze':'927254'},
  glass:{'smoked glass':'64727b','blue glass':'73adc1','green glass':'89baac','frosted glass':'dce6df'},
  roof:{shingle:'5f5751','roof tile':'a44936','slate tile':'4c555f'},
  floor:{parquet:'a27952','clay tile':'c58862','porcelain tile':'ddd4c1',paver:'a69e91'},
  fabric:{linen:'ded2bf',wool:'aaa19b',felt:'657662',canvas:'d6b484'},
  nature:{gravel:'99948c',moss:'738152',soil:'644937',water:'508b9f',snow:'e2e6e9'},
  light:{'warm light':'ffda94','cool light':'c4e4ff','amber light':'ffae47'}
}
const legacy={wood:'wood plank',stone:'stone',brick:'brick',metal:'gold',glass:'glass ice',nature:'leaves grass dirt sand',light:'light'}
const parts={
  slab:'limestone',stair:'oak plank','corner stair':'oak plank',wall:'plaster',pillar:'limestone',beam:'oak',arch:'limestone',window:'oak',
  railing:'steel','roof slope':'roof tile',ridge:'roof tile',fence:'cedar',gate:'cedar',trapdoor:'oak plank',curtain:'linen',awning:'canvas',
  chain:'iron',pipe:'copper',gutter:'zinc','plant box':'terracotta','table top':'walnut',shelf:'oak',seat:'walnut',pane:'glass',path:'paver'
}
export const blockForms=['cube',...Object.keys(parts),'water','carved','custom']
export function extendCatalogue(kinds){
  for(const [family,entries] of Object.entries(families))for(const [name,hex] of Object.entries(entries)){
    kinds[name]={color:'#'+hex,family,material:name,solid:name!=='water',form:name==='water'?'water':'cube'}
    if(family==='glass'||name==='water')kinds[name].clear=name==='frosted glass'?.65:name==='water'?.68:.36
    if(family==='light')kinds[name].glow=true
    if(family==='metal')kinds[name].shine=.72
  }
  for(const [family,names] of Object.entries(legacy))for(const name of names.split(' '))kinds[name].family=family
  for(const [form,material] of Object.entries(parts)){
    kinds[form]={...kinds[material],form,material,dir:true,solid:!['curtain','chain'].includes(form)}
    if(['gate','trapdoor'].includes(form))Object.assign(kinds[form],{part:'use',use:true,about:'opens by hand or with power'})
  }
  for(const [name,k] of Object.entries(kinds)){
    k.name=name;k.family??=k.part?'machine':k.plant?'nature':k.use||k.climb?'utility':'plaster'
    k.material??=k.family==='plaster'?'plaster':name
    k.form??='cube'
  }
}
// Test a vertical ray in the local XZ plane. A partial block can have air
// below its surface, e.g. a beam, an arch or several separate carved layers.
export function section(k,d,u,v,y=1,top=false){
  if(d===1)[u,v]=[v,1-u]
  if(d===2){u=1-u;v=1-v}
  if(d===3)[u,v]=[1-v,u]
  let lo=0,hi=1
  const x=Math.abs(u-.5),z=Math.abs(v-.5)
  switch(k.form){
    case 'slab':case 'seat':hi=.5;break
    case 'stair':case 'corner stair':hi=1-Math.min(2,Math.floor(3*(k.form==='stair'?v:Math.min(u,v))))/3;break
    case 'wall':case 'window':case 'pane':case 'railing':case 'fence':case 'gate':
      if(z>({wall:.12,window:.08,pane:.04,railing:.06,fence:.075,gate:.08})[k.form])return 0
      break
    case 'pillar':if(Math.max(x,z)>.19)return 0;break
    case 'beam':if(z>.17)return 0;lo=.68;break
    case 'arch':if(x<.34)lo=.48+Math.sqrt(.34**2-x*x);break
    case 'roof slope':hi=1-v;break
    case 'ridge':hi=1-2*x;break
    case 'trapdoor':hi=.12;break
    case 'path':hi=.16;break
    case 'plant box':hi=.6;break
    case 'table top':case 'shelf':lo=.84;break
    case 'pipe':if(x*x+z*z>.15**2)return 0;break
    case 'gutter':if(z>.18)return 0;lo=.8;break
    case 'awning':hi=1-.4*v;lo=hi-.08;break
    case 'custom':case 'carved':{
      const i=Math.min(7,Math.floor(u*8))+8*Math.min(7,Math.floor(v*8))
      for(let j=Math.min(7,Math.floor(y*8));j>=0;j--){
        if(k.voxels[i+64*j]==='1')return (j+1)/8
        if(!top)break
      }
      return 0
    }
  }
  return y>=lo&&(top||y<=hi)?hi:0
}
