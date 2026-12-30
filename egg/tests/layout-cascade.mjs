// Resolve author rules for the layout fixtures. Pseudo-states and pseudo-elements
// are inactive; viewport and container widths are supplied by the test.
import {readFileSync} from 'node:fs'

export const read=f=>readFileSync(new URL('../web/'+f,import.meta.url),'utf8')
const split=(source,separator)=>source.match(/\([^()]*\)|\[[^\]]*\]|[^()[\]]/g)?.reduce((parts,token)=>{
  if(separator.test(token))parts.push('')
  else parts[parts.length-1]+=token
  return parts
},['']).map(part=>part.trim()).filter(Boolean)||[]
const alternatives=source=>split(source,/^,$/)
const atom=/(::?[\w-]+(?:\([^()]*\))?|[.#][\w-]+|\[[^\]]+\]|[\w-]+|\*)/gy

export function element(tag,{id='',classes='',attrs={},parent,pseudo=''}={}){
  const node={tag,id,classes:classes.split(' '),attrs,parent,pseudo,children:[]}
  parent?.children.push(node)
  return node
}
function compound(selector,node){
  let score=0,end=0
  if(node.pseudo&&!selector.endsWith('::'+node.pseudo))return -1
  for(const {0:part,index} of selector.matchAll(atom)){
    end=index+part.length
    const value=part.slice(1)
    if(part[0]==='#'){if(node.id!==value)return -1;score+=10000}
    else if(part[0]==='.'){if(!node.classes.includes(value))return -1;score+=100}
    else if(part[0]==='['){
      const [name,expected]=value.slice(0,-1).split('=')
      if(!Object.hasOwn(node.attrs,name)||expected!==undefined&&node.attrs[name]!==expected.replace(/["']/g,''))return -1
      score+=100
    }
    else if(part===':root'){if(node.parent)return -1;score+=100}
    else if(part===':last-child'){if(node.parent?.children.at(-1)!==node)return -1;score+=100}
    else if(part==='::'+node.pseudo){score++}
    else if(/^:nth-child\(\d+\)$/.test(part)){
      if(node.parent?.children.indexOf(node)+1!==Number(part.slice(11,-1)))return -1
      score+=100
    }
    else if(part.startsWith(':')){
      const [,kind,args]=/^:(is|where|not|has)\((.*)\)$/.exec(part)||[]
      if(!kind)return -1
      const choices=alternatives(args)
      const match=kind==='has'?choices.some(choice=>node.children.some(child=>specificity(choice.replace(/^>\s*/,''),child)>=0)):
        choices.some(choice=>specificity(choice,node)>=0)
      if(kind==='not'?match:!match)return -1
      if(kind!=='where')score+=Math.max(...choices.map(choice=>specificity(choice.replace(/^>\s*/,''))))
    }
    else if(part!=='*'){if(node.tag!==part)return -1;score++}
  }
  return end===selector.length?score:-1
}
function specificity(selector,node){
  const parts=split(selector.replace(/\s*>\s*/g,'>'),/^[ >]$/)
  const relations=splitRelations(selector)
  function match(index,current){
    if(index<0)return 0
    if(!current)return -1
    const score=compound(parts[index],current)
    if(score<0)return -1
    if(index===0)return score
    for(let parent=current.parent;parent;parent=parent.parent){
      const rest=match(index-1,parent)
      if(rest>=0)return score+rest
      if(relations[index-1]==='>')break
    }
    return -1
  }
  // Specificity of functional pseudo-class arguments uses every selector,
  // including the arguments that don't match this particular element.
  return node?match(parts.length-1,node):parts.reduce((score,part)=>score+selectorWeight(part),0)
}
const splitRelations=selector=>selector.replace(/\([^()]*\)|\[[^\]]*\]/g,'').trim().match(/\s*>\s*|\s+/g)?.map(s=>s.trim())||[]
function selectorWeight(selector){
  let score=0
  for(const [part] of selector.matchAll(atom)){
    if(part[0]==='#')score+=10000
    else if(/^:(is|not|has)\(/.test(part))score+=Math.max(...alternatives(part.slice(part.indexOf('(')+1,-1)).map(item=>specificity(item)))
    else if(/^[.[:]/.test(part)&&!part.startsWith(':where('))score+=100
    else if(/^\w/.test(part))score++
  }
  return score
}

function rules(css,{width,height,containerWidth}){
  const result=[],scopes=[]
  const lookup={width,height}
  const active=(query,dimensions)=>alternatives(query).some(branch=>branch.split(/\band\b/).every(term=>{
    const [,limit,dimension,bound]=/^\(\s*(min|max)-(width|height):\s*(\d+)px\s*\)$/.exec(term.trim())||[]
    if(limit)return limit==='min'?dimensions[dimension]>=+bound:dimensions[dimension]<=+bound
    const [,edge]=/^\(width\s*<\s*(\d+)px\)$/.exec(term.trim())||[]
    return edge!==undefined&&dimensions.width<+edge
  }))
  for(const [,header,closing] of css.replace(/\/\*[\s\S]*?\*\//g,'').matchAll(/([^{}]*)\{|([^{}]*)\}/g)){
    if(header!==undefined){
      const selector=header.trim(),parent=scopes.at(-1)
      if(selector.startsWith('@')){
        const [,kind,query]=/^@(media|container)\s*(.*)/s.exec(selector)||[]
        const on=kind==='media'?active(query,lookup):kind==='container'&&active(query,{width:containerWidth})
        scopes.push({on:on&&(parent?.on??true),selectors:parent?.selectors,conditional:true})
      }else{
        const selectors=alternatives(selector).flatMap(child=>parent?.selectors?.map(base=>child.includes('&')?child.replaceAll('&',base):base+' '+child)||[child])
        scopes.push({on:parent?.on??true,selectors})
      }
    }else{
      const scope=scopes.pop()
      if(scope.on&&!scope.conditional)result.push([scope.selectors,closing])
    }
  }
  return result
}

export function cascade(page,{width=1100,height=900,containerWidth=Infinity}={}){
  const sheets=[...read(page).matchAll(/<link rel="stylesheet" href="\/([^"]+)"/g)].map(([,file])=>file)
  const ordered=sheets.flatMap(file=>rules(read(file),{width,height,containerWidth}))
  return (node,property,fallback)=>{
    let value=fallback,weight=-1
    for(const [selectors,body] of ordered){
      const score=Math.max(...selectors.map(selector=>specificity(selector,node)))
      if(score<0)continue
      for(const declaration of body.split(';')){
        const colon=declaration.indexOf(':')
        if(declaration.slice(0,colon).trim()!==property)continue
        const candidate=declaration.slice(colon+1).trim()
        const candidateWeight=score+(/!important\s*$/.test(candidate)?1e6:0)
        if(candidateWeight>=weight){value=candidate.replace(/\s*!important\s*$/,'');weight=candidateWeight}
      }
    }
    return value
  }
}
