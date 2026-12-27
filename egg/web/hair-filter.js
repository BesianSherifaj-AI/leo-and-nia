// One repeat covers about 44 mm. Scatter independent short strokes on
// a torus so every mip level can average across the tile boundaries.
export const clipSize=256
export function clipTile(){
  const n=clipSize,mask=n-1
  let seed=1291
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
  const data=new Uint8Array(2*n*n)
  function scatter(channel,count,span,radius){
    const tile=new Float32Array(n*n)
    for(let i=0;i<count;i++){
      const x=n*random(),y=n*random(),slope=.46*(random()-.5)
      const length=span*(.55+.92*random()),width=radius*(.78+.44*random()),shade=.48+.52*random()
      for(let j=Math.ceil(y-length);j<=y+length;j++){
        const at=x+slope*(j-y),value=shade*(1-((j-y)/length)**2)
        for(let k=Math.ceil(at-width);k<=at+width;k++){
          const p=(j&mask)*n+(k&mask)
          tile[p]=Math.max(tile[p],value*(1-((k-at)/width)**2))
        }
      }
    }
    const mean=tile.reduce((a,b)=>a+b,0)/tile.length
    for(let i=0;i<tile.length;i++)data[2*i+channel]=Math.round(128+136*(tile[i]-mean))
  }
  scatter(0,3200,2.85,1.39)
  scatter(1,1450,7.16,1.98)
  return data
}

export const clippedRoots=`
  // Anchor to the head. The integer number of turns joins at the nape.
  // Differentiate before the angular wrap so the seam never selects a
  // coarser mip level. The last unresolved strokes tend to zero contrast.
  vec2 p=scalpP.xz;
  const float turns=13./6.283185307;
  vec2 uv=vec2(turns*a+scalpP.y*scalpP.x*78.,22.5*scalpP.y);
  vec2 grad=turns*vec2(p.y,-p.x)/max(.00001,dot(p,p));
  vec2 dx=vec2(dot(grad,dFdx(p))+dFdx(scalpP.y*scalpP.x*78.),dFdx(uv.y));
  vec2 dy=vec2(dot(grad,dFdy(p))+dFdy(scalpP.y*scalpP.x*78.),dFdy(uv.y));
  vec2 strokes=textureGrad(lockMap,uv,dx,dy).rg-128./255.;
  float pixel=min(length(dFdx(scalpP)),length(dFdy(scalpP)));
  float clipped=strokes.x*(1.-smoothstep(.00014,.00035,pixel));
  // Wider groups above the taper still resolve after single hairs disappear.
  float tufts=strokes.y*smoothstep(-.046,.008,scalpP.y)*(1.-smoothstep(.00052,.0014,pixel));
`
