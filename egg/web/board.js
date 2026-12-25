// A physical 0.232 m eraser on the 4 by 2 m board. The arm must actually
// traverse these rows. The caller commits a clear only after the last contact.
export function wipePath(lines){
  let x0=1,x1=0,y0=1,y1=0,ink=false
  for(const [u,v,x,y,color,width] of lines){
    if(/^#(?:fff|ffffff)$/i.test(color))continue
    if(![u,v,x,y,width].every(Number.isFinite)||Math.min(v,y)<.285||Math.max(v,y)>1)return null
    ink=true
    x0=Math.min(x0,u-width/2,x-width/2);x1=Math.max(x1,u+width/2,x+width/2)
    y0=Math.min(y0,v-width,y-width);y1=Math.max(y1,v+width,y+width)
  }
  if(!ink)return []
  x0=Math.max(0,x0);x1=Math.min(1,x1)
  y0=Math.max(.29,y0);y1=Math.min(1,y1)
  const steps=Math.ceil((y1-y0)/.1),out=[]
  for(let i=0;i<=steps;i++){
    const v=y0+i*(y1-y0)/Math.max(1,steps)
    out.push([i%2?x1:x0,v],[i%2?x0:x1,v])
  }
  return out
}
