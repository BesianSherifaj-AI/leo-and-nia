// The same transparent, palette-indexed projection works on cloth and game screens.
export function modelSprite(s,ref){
  const sprite=Object.hasOwn(s.work?.shelf||{},ref)&&s.work.shelf[ref].data?.model?.sprite
  if(!sprite)throw Error('Choose a saved Model ID with a projection.')
  return sprite
}
export function modelInk(sprite){
  const lines=[],n=sprite.rows.length,k=.44/n
  sprite.rows.forEach((row,j)=>{
    const y=.06+(j+.5)*k*2
    for(let x=0;x<row.length;x++){
      const color=sprite.colors[row[x]]
      if(!color)continue
      let end=x
      while(end+1<row.length&&row[end+1]===row[x])end++
      lines.push([.28+(x+.48)*k,y,.28+(end+.52)*k,y,color,k*1.06,'marker'])
      x=end
    }
  })
  return lines
}
export function paintModel(g,sprite,x,y,size){
  const k=size/sprite.rows.length
  g.save()
  for(const [j,row] of sprite.rows.entries())for(let i=0;i<row.length;i++){
    if(!sprite.colors[row[i]])continue
    g.fillStyle=sprite.colors[row[i]];g.fillRect(x+i*k,y+j*k,k,k)
  }
  g.restore()
}
