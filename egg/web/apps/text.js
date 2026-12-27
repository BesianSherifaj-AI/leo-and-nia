export function wrap(text,n=57){
  const out=[]
  for(let line of text.split('\n')){
    while(line.length>n){
      let i=line.lastIndexOf(' ',n)
      if(i<n*.5)i=n
      out.push(line.slice(0,i));line=line.slice(i).trimStart()
    }
    out.push(line)
  }
  return out
}
export function paper(g,q,ui,x=488,w=1365){
  const {text,panel}=ui
  panel(x,46,w,846,'#f4eedf',13)
  const lines=wrap(q.text||'',Math.floor((w-168)/19)),start=(q.page||0)*12
  let y=145
  lines.slice(start,start+12).forEach((line,i)=>{
    const heading=line.startsWith('# '),quote=line.startsWith('> '),bullet=line.startsWith('- ')
    if(quote)panel(x+74,y-33,5,42,'#a98340',2)
    const v=line.replace(/^[#>] /,'').replace(/^- /,'•   ')
    text(v,x+(quote?105:78),y,heading?51:39,heading?'#155a48':quote?'#704518':'#10241d',{weight:heading?720:620,max:w-157})
    y+=heading?74:53
  })
  if(!q.text)text('Start writing…',x+78,145,39,'#637771')
  text((q.page||0)+1+'   /   '+Math.max(1,Math.ceil(lines.length/12)),x+w-78,850,30,'#3d5049',{align:'right'})
}
export function pages(id){return {wheel(e,q,send){
  const n=Math.max(0,Math.min(Math.ceil(wrap(q.text||'',60).length/12)-1,(q.page||0)+Math.sign(e.deltaY)))
  send('program','app','/page '+n,id)
}}}
export default {id:'text',title:'Writer',icon:'Aa',host:pages('text'),draw(g,a,q,ui){
  const {text,panel,colors:c}=ui
  text('Writer',68,115,57,c.ink,{weight:600})
  text(q.title||'Untitled',68,184,33,c.accent,{max:368})
  panel(68,237,339,2,c.line,0)
  for(const [i,t] of ['#   Heading','–   List item','>   Quotation'].entries())text(t,68,320+i*75,32,c.ink)
  text((q.text?.trim().split(/\s+/).filter(Boolean).length||0)+' words',68,809,32,c.accent)
  text('Scroll to turn pages',68,859,26,c.muted)
  paper(g,q,ui)
}}
