// Fine strokes from the same fitted root surface as the lining. A triangle
// tapers to zero without a translucent quad or a separate sort pass.
export function hairline(points,crop,fade,random){
  const count=crop?4900:2250,vertices=new Float32Array(count*9)
  const colors=new Uint8Array(count*9),index=new Uint16Array(count*3)
  function sample(col,row,c){
    const i=Math.floor(col),j=Math.min(10,Math.floor(row)),u=col-i,v=row-j
    const a=(64*j+i)*3+c,b=a+(i===63?-189:3)
    return (points[a]*(1-u)+points[b]*u)*(1-v)+(points[a+192]*(1-u)+points[b+192]*u)*v
  }
  for(let i=0;i<count;i++){
    const col=random()*64,row=10.83-random()**.99*(crop?4.8:2.1)
    const x=sample(col,row,0),y=sample(col,row,1),z=sample(col,row,2)
    const front=z>.038,side=x>0?1:-1
    const amount=random(),edge=Math.max(0,row-9.9)
    const distance=.002+amount*(front?.004:crop?.009:.008)
    const len=Math.sqrt(x*x+y*y+z*z)||1
    const nx=x/len,ny=y/len,nz=z/len
    let tx=front?(crop?-.45:.82*side):-side*.14
    let ty=front?.56:crop?-.88:.43
    let tz=front?-.62:crop?-.48:-.92
    const dot=nx*tx+ny*ty+nz*tz
    const jitter=random()-.5
    tx+=jitter*.39-nx*dot;ty+=jitter*.24-ny*dot;tz-=nz*dot
    // The fade already has filtered stubble below the temples.
    const taper=crop&&!front?Math.min(1,Math.max(0,(y-(fade?.016:-.014))*38)):1
    const w=taper*(.00011+.00017*random())*(front?.52:1)
    const ax=(ny*tz-nz*ty)*w,ay=(nz*tx-nx*tz)*w,az=(nx*ty-ny*tx)*w
    const lift=.0002+.0014*random()-(front?.0005:0)
    const shift=front?edge*(.0011+.002*amount):.0002
    const dx=x+nx*lift+tx*shift,dy=y+ny*lift+ty*shift,dz=z+nz*lift+tz*shift
    const l=distance*(fade?.51:1),p=i*9
    vertices[p]=dx-ax;vertices[p+1]=dy-ay;vertices[p+2]=dz-az
    vertices[p+3]=dx+ax;vertices[p+4]=dy+ay;vertices[p+5]=dz+az
    vertices[p+6]=dx+tx*l+nx*.0016;vertices[p+7]=dy+ty*l+ny*.0016;vertices[p+8]=dz+tz*l+nz*.0016
    const tone=130+random()*85
    for(let j=0;j<3;j++){
      colors.fill(j===2?Math.min(255,tone*1.34):tone,p+j*3,p+j*3+3)
      index[3*i+j]=3*i+j
    }
  }
  return {vertices,colors,index}
}
