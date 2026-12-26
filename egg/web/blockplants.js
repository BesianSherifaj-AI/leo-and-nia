// Folded blades share a midrib. A low triangle count keeps hedges affordable.
import * as T from './vendor/three.module.min.js'

function blade(length,width,bend){
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute([
    0,0,0, -width*.38,.26*length,.07*width, width*.38,.26*length,.07*width,
    0,.48*length,bend*.26, -width*.5,.58*length,bend*.43+width*.14,
    width*.5,.58*length,bend*.43+width*.14, 0,length,bend
  ],3))
  g.setAttribute('uv',new T.Float32BufferAttribute([.5,0, 0,.26, 1,.26, .5,.48, 0,.58, 1,.58, .5,1],2))
  g.setIndex([0,2,3,0,3,1,1,3,4,3,2,5,4,3,6,3,5,6])
  g.computeVertexNormals()
  return g
}

export function foliage(joinPieces){
  const out=[]
  for(let side=0;side<5;side++)for(let i=0;i<22;i++){
    const a=i*2.4+side*1.72,x=.375*Math.sin(i*1.71+side),y=.387*Math.cos(i*3.67+side)
    const g=blade(.14+.064*Math.cos(a),.091,.037).rotateZ(a).translate(x,y,.459)
    if(side===4)g.rotateX(-Math.PI/2)
    else g.rotateY(side*Math.PI/2)
    out.push([g,['#dae5c4','#effad4','#bdcfaa','#ffffff'][i%4]])
  }
  return joinPieces(out)
}

export function plant(flower,joinPieces){
  const stem=flower?'#4c9a4f':'#7c5335',body=[],petals=[]
  const h=flower?.525:.77,r=flower?.012:.024
  body.push([new T.CylinderGeometry(r*.56,r,h,8).translate(0,-.5+h/2,0),stem])
  for(let i=0;i<(flower?4:13);i++){
    const a=i*2.4,t=i/(flower?4:13),y=flower?-.4+t*.29:-.23+t*.48
    const l=flower?.19-.043*t:.31-.135*t
    if(!flower)body.push([new T.CylinderGeometry(.004,.01,l*.58,5)
      .translate(0,l*.29,0).rotateX(.89).rotateY(a).translate(0,y,0),stem])
    for(let j=0;j<(flower?1:3);j++){
      const leaf=blade(l*(j?.67:1),l*.39,-.077)
        .rotateX(.93+.22*Math.sin(a+j)).rotateY(j===0?0:j===1?.73:-.73)
      if(j)leaf.translate(0,l*.26,l*.36)
      leaf.rotateY(a).translate(0,y,0)
      body.push([leaf,['#5fae4e','#79c465','#4d923c','#87b95c'][(i+j)%4]])
    }
  }
  if(flower){
    for(let j=0;j<11;j++){
      const g=blade(.187-j%2*.038,.115,-.052).rotateX(1.23-j%2*.19).rotateY(j*2.4).translate(0,.008,0)
      petals.push([g,j%2?'#ffe5dd':'#ffffff'])
    }
    body.push([new T.SphereGeometry(.054,12,7).scale(1,.69,1).translate(0,.046,0),'#ffd23c'])
  }
  return [joinPieces(body),flower?joinPieces(petals):null]
}
