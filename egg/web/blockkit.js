// A cell points at a version, never a mutable draft. Names resolve within one save.
import {installSamples,sampleBlock} from './material-blocks.js'
import {kinds,palette,dirNames} from './grid.js'
import {art,pigment} from './blockart.js'
import {blockForms} from './blockcatalog.js'
import {compileSolid} from './solids.js'
import {compile} from './code.js'

const norm=v=>String(v??'').trim().toLowerCase().replace(/[-_\s]+/g,' ')
const alias={'oak':'oak','wood plank':'plank','wooden plank':'plank','glass pane':'pane','glass panel':'pane','stairs':'stair','corner stairs':'corner stair','roof ridge':'ridge','roof slab':'roof slope','framed window':'window','plant pot':'plant box','planter':'plant box','floor tile':'porcelain tile','timber':'wood','grey':'gray','grass block':'grass','wooden fence':'fence','sand stone':'sandstone','stone path':'path','cloth':'linen','metal':'steel','conveyor belt':'belt','light bulb':'lamp','soil block':'soil'}
const table=s=>s?.grid?.types||s?.types||{}
const known=new WeakMap()
export function bindTypes(s){
  installSamples(kinds,s)
  const types=table(s)
  if(known.has(types))return
  for(const [id,d] of Object.entries(types))if(id===d.id&&id.startsWith('@')&&d.version)kinds[id]=d
  known.set(types,true)
}
const plain=k=>Object.hasOwn(kinds,k)&&!kinds[k].version&&!kinds[k].hidden
// A part called door or gate with a wall material as its kind is meant to open.
export function opening(s,w){
  const part=/^(door|gate|trapdoor)$/i.exec(String(w?.part||'').trim())?.[1].toLowerCase(),is=part&&resolveBlock(s,w.kind)
  return is&&resolveBlock(s,part)&&!kinds[is]?.use&&!kinds[is]?.clear&&!['gate','trapdoor'].includes(kinds[is]?.form)?resolveBlock(s,part):null
}
export function resolveBlock(s,name){
  if(typeof name==='string'&&name.startsWith('~'))return sampleBlock(kinds,s,name)
  if(plain(name))return name
  const types=table(s)
  if(name&&Object.hasOwn(types,name)){if(!kinds[name])bindTypes(s);return name}
  const word=norm(name)
  if(!word)return null
  for(const k of new Set([word,word.replace(/ies$/,'y').replace(/xes$/,'x').replace(/s$/,'')])){
    if(plain(k))return k
    if(Object.hasOwn(alias,k))return alias[k]
    const d=Object.values(types).findLast(d=>norm(d.name)===k||norm(d.name)+' v'+d.version===k)
    if(d){bindTypes(s);return d.id}
  }
  return sampleBlock(kinds,s,name)
}
export function blockLabel(id){const k=kinds[id];return k?.version?k.name+' v'+k.version:id}
export function familyText(name){
  const family=norm(name)
  const list=palette.filter(k=>!family||kinds[k].family===family)
  return list.length?list.join(', '):'Families include '+[...new Set(palette.map(k=>kinds[k].family))].join(', ')+'.'
}
const fail=m=>{throw Error(m)}
function number(v,min,max,fallback,label){
  if(v===undefined)return fallback
  if(!Number.isFinite(v)||v<min||v>max)fail(label+' must be '+min+' to '+max+'.')
  return v
}
function bool(v,label){
  if(v!==undefined&&typeof v!=='boolean')fail(label+' must be true or false.')
  return !!v
}
function noise(text){
  if(text==null||text==='')return null
  if(typeof text==='number')text='note '+text
  const m=String(text).match(/^(?:note ([0-9]|1[0-9]|2[0-4])|(noise|thump|pop|boing|place|dig))$/i)
  if(!m)fail('Sound must be note 0 to 24, noise, thump, pop, boing, place or dig.')
  return m[1]!==undefined?['note',+m[1]]:[m[2].toLowerCase()==='noise'?'dig':m[2].toLowerCase(),1]
}
function rule(text){
  const m=String(text).trim().toLowerCase().match(/^when (stepped on|powered|touched)\s*:\s*(.+)$/)
  if(!m)fail('A rule starts with when stepped on, when powered or when touched, followed by a colon.')
  const when=m[1],action=m[2],light=action.match(/^glow(?:\s+(\d+(?:\.\d+)?)\s*(?:s|seconds?))?$/)
  if(light)return {when,seconds:number(+(light[1]||2),.1,60,2,'Glow duration')}
  if(action==='bounce')return {when,bounce:true}
  return {when,sound:noise(action.replace(/^play /,''))}
}
function carving(s,d,form){
  if(form==='custom'){
    if(s.work?.shelf?.[d.ref]?.kind!=='solid')fail('Choose a saved workshop solid by ID.')
    const shape=compileSolid(s.work.shelf,d.ref)
    let bits=''
    for(let y=0;y<8;y++)for(let z=0;z<8;z++)for(let x=0;x<8;x++)bits+=shape.inside((x-3.5)/8,(y-3.5)/8,(z-3.5)/8)?'1':'0'
    if(!bits.includes('1'))fail('Too thin to sample on the 8×8×8 block grid.')
    return bits
  }
  const bits=Array.isArray(d.voxels)?d.voxels.flat(2).join(''):d.voxels
  if(typeof bits!=='string'||!/^[01.#]{512}$/.test(bits)||!/[1#]/.test(bits))fail('Carve 8 layers of 8 rows of 8 cells, bottom first, with 1 for solid and 0 for air. Leave at least one cell.')
  return bits.replaceAll('#','1').replaceAll('.','0')
}
function face(s,raw,base={}){
  if(typeof raw==='string')raw={material:raw}
  if(!raw||typeof raw!=='object'||Array.isArray(raw))fail('A face needs a material or a surface object.')
  const material=resolveBlock(s,raw.material??base.material??'plaster')
  if(!material||kinds[material].part||kinds[material].version||kinds[material].form!=='cube')fail('Unknown surface '+raw.material+'. Ask for a material family.')
  const color=pigment(raw.color??(raw.material?null:base.color)??kinds[material].color)
  return {material,color,...art(s,raw)}
}
export function checkBlock(s,d){
  const name=typeof d?.name==='string'?d.name.trim().replace(/\s+/g,' '):''
  if(/ v\d+$/i.test(name))fail('save the name “'+name+'” with a version in it. Versions count by themselves: the same name again makes the next one.')
  if(!/^[\p{L}\d][\p{L}\d _'-]{0,31}$/u.test(name))fail('use this name. It takes 1–32 letters, digits, spaces, hyphens or apostrophes.')
  if(resolveBlock(null,name)||['air','head','constructor','prototype'].includes(norm(name)))fail(name+' is already a standard or reserved name.')
  const form=norm(d.form??(d.voxels?'carved':d.ref?'custom':'cube')).replace(/^stairs$/,'stair')
  if(!blockForms.includes(form))fail('Unknown form '+form+'. Choose '+blockForms.join(', ')+'.')
  const base=face(s,d),faces={}
  if(d.faces&&(!Object.keys(d.faces).every(k=>dirNames.includes(k))))fail('Sides are north, east, south, west, up and down.')
  for(const side of dirNames)if(d.faces?.[side]!=null)faces[side]=face(s,d.faces[side],base)
  let voxels
  if(form==='carved'||form==='custom')voxels=carving(s,d,form)
  const rules=(Array.isArray(d.rules)?d.rules:d.rules?[d.rules]:[]).map(rule)
  if(rules.length>6)fail('At most six rules per type.')
  const chip=d.chip??''
  if(typeof chip!=='string'||chip.length>1000||chip&&rules.length)fail('Use up to 1000 characters of chip code or up to six rules, one option per block.')
  if(chip){const p=compile(chip);if(!p.ok)fail('Chip line '+p.line+' '+p.message)}
  const sound=noise(d.sound),lit=rules.some(r=>r.seconds)
  const litColor=d.glow&&d.glow!==true?pigment(d.glow):base.color
  const clear=d.seeThrough===true?.38:d.seeThrough===false?undefined:number(d.opacity,.05,1,kinds[base.material].clear,'Opacity')
  const bouncy=typeof d.bouncy==='boolean'?+d.bouncy:number(d.bouncy,0,1,0,'Bounce')
  const soft=bool(d.soft,'Soft'),warm=bool(d.warm,'Warm'),slick=bool(d.slippery,'Slippery')
  if(d.smell!=null&&(typeof d.smell!=='string'||d.smell.length>48||/[\u0000-\u001f]/.test(d.smell)))fail('Use at most 48 characters of plain text for smell.')
  const weight=number(d.weight,.01,500,1,'Weight in kg'),hardness=number(d.hardness,0,10,soft?1:5,'Hardness')
  const volume=voxels?(voxels.split('1').length-1)/512:['cube','stair','corner stair'].includes(form)?1:.5
  const price=Math.min(12,Math.ceil(volume*3+weight/100)+(lit||d.glow?1:0)+(chip?2:0)+Number(Object.keys(faces).length>0))
  const type={name,form,base,faces,color:base.color,material:base.material,family:kinds[base.material].family,dir:true,
    solid:!['water','curtain','chain'].includes(form),weight,hardness,slick,bouncy,soft,warm,smell:d.smell||'',rules,chip,sound,price,
    use:true}
  if(chip||rules.length||bouncy||sound||['gate','trapdoor'].includes(form))type.part=chip?'gate':'use'
  if(lit||d.glow)Object.assign(type,{glow:!!d.glow&&!lit,litColor})
  if(clear!=null&&clear<1)type.clear=clear
  if(voxels)type.voxels=voxels
  if(form==='custom'){
    // Carry the dependency closure so a viewer or old version needs no live workshop draft.
    const assets={}
    function include(id){
      if(!id||Object.hasOwn(assets,id))return
      const asset=assets[id]=s.work.shelf[id]
      for(const node of asset.data.nodes||[])if(node.op==='use')include(node.ref)
    }
    include(d.ref)
    type.ref=d.ref;type.assets=assets
  }
  return type
}
export function saveBlock(s,by,d){
  const type=checkBlock(s,d),types=table(s),list=Object.values(types)
  if(list.length>=128)fail('This library holds 128 block versions.')
  const prev=list.findLast(q=>norm(q.name)===norm(type.name))
  if(prev&&by!==prev.by&&by!=='You')fail('That name belongs to '+prev.by+'. Save your version under a new name.')
  const version=(prev?.version||0)+1
  // The suffix keeps simultaneous viewers of different worlds from sharing a mesh.
  let hash=17
  for(const ch of JSON.stringify([by,type]))hash=(Math.imul(31,hash)+ch.charCodeAt(0))>>>0
  const id='@'+hash.toString(36)+'.'+version
  if(Object.hasOwn(types,id))fail('This identifier is taken. Choose another name.')
  const asset={...type,id,version,by,at:s.time||0,parent:prev?.id||null}
  const next={...types,[id]:asset}
  if(new TextEncoder().encode(JSON.stringify(next)).length>800000)fail('Block library limit is 800000 bytes. Use a smaller picture.')
  s.grid.types=next;bindTypes(s);s.heavy=(s.heavy||0)+1
  return asset
}
export function react(s,c,when,emit,feet=[]){
  const d=kinds[c[0]],effects=[]
  if(d.sound&&when!=='powered'){emit(...d.sound);effects.push(d.sound.join(' '))}
  for(const r of d.rules)if(r.when===when){
    if(r.seconds){
      if(!['gate','trapdoor'].includes(d.form))c[2]=1
      c[8]=Math.max(c[8]||0,s.time+r.seconds);effects.push('glow '+r.seconds+' s')
    }
    if(r.sound){emit(...r.sound);effects.push(r.sound.join(' '))}
    if(r.bounce)for(const p of feet)if(!p.vy){p.vy=5.5;effects.push('bounce')}
  }
  return effects.join(', ')
}
