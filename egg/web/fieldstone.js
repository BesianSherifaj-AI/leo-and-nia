// One indexed batch per landmark. The four quadrants hold bedrock, bark,
// end grain and scree. Leave a gutter so the small mips don't bleed.
import * as T from './vendor/three.module.min.js'

export const tau=2*Math.PI
export function seed(n){
  return ()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296)
}

export function surface(keep){
  const map=keep(new T.TextureLoader().load(new URL('./textures/outcrop.png',import.meta.url).href))
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=2
  const mat=keep(new T.MeshLambertMaterial({name:'Stone and timber',map,vertexColors:true,side:T.DoubleSide}))
  const time={value:0}
  mat.onBeforeCompile=s=>{
    s.uniforms.breeze=time
    s.vertexShader='attribute float detail; varying float mark; varying vec3 place,wall; uniform float breeze;\n'+s.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      mark=detail;place=position;wall=normal;
      if(detail<0. && detail>=-1.){
        vec2 p=(modelMatrix*vec4(position,1.)).xz;
        float wind=sin(breeze*1.55+dot(p,vec2(.93,1.28)))+.4*sin(breeze*3.1+p.x*4.3);
        transformed.x-=detail*.085*wind;
        transformed.z-=detail*.025*sin(breeze*1.8+p.y);
      }
    `)
    s.fragmentShader='varying float mark; varying vec3 place,wall; uniform float breeze;\n'+s.fragmentShader.replace('#include <map_fragment>',`
      // Project sediment across neighbouring blocks, including their broken tops.
      vec3 texel=vec3(1.);
      if(mark< -2.5){
        vec3 p=place*vec3(.73,.83,.78);
        p.xz+=.034*sin(p.zx*8.1+p.y*3.1);
        vec3 weight=wall*wall;weight*=weight;
        weight/=max(dot(weight,vec3(1.)),.0001);
        vec3 m=.024+.452*abs(fract(p*.5+vec3(.37,.08,.31))*2.-1.);
        texel=weight.x*texture2D(map,m.zy+vec2(0.,.5)).rgb+
              weight.y*texture2D(map,vec2(.024,.524)+.452*abs(fract(mat2(.34,-.33,.33,.34)*p.xz)*2.-1.)).rgb+
              weight.z*texture2D(map,m.xy+vec2(0.,.5)).rgb;
      }else if(mark< -1.5){
        vec2 gravel=abs(fract(place.xz*1.81)*2.-1.);
        texel=texture2D(map,vec2(.517,.017)+gravel*.466).rgb;
      }else if(mark>=0.)texel=texture2D(map,vMapUv).rgb;
      // Blades, pottery-coloured pollen and flowers use their own vertex pigment.
      float grit=dot(texel,vec3(.27,.58,.15));
      if(mark< -2.5)diffuseColor.rgb*=texel;
      else if(mark< -1.5)diffuseColor.rgb*=.63+grit*1.36;
      else if(mark>=0.)diffuseColor.rgb*=texel;
    `).replace('#include <emissivemap_fragment>',`
      if(mark>3.){
        float speck=sin(breeze*1.72+dot(place,vec3(68.,33.,41.)));
        totalEmissiveRadiance+=vec3(.49,.128,.033)*(.18+.67*smoothstep(.5,1.,speck));
      }else if(mark>0.){
        float heat=mark*(.8+.14*sin(2.3*breeze+vMapUv.x*23.)+.12*sin(4.8*breeze+vMapUv.y*41.));
        float crack=1.-smoothstep(.014,.091,grit);
        float coal=smoothstep(1.2,2.5,mark);
        totalEmissiveRadiance+=vec3(1.59,.344,.014)*heat*
          (.01+crack*crack*1.22+coal*(.11+.27*smoothstep(.19,.5,grit)));
      }
    `).replace('#include <opaque_fragment>',`
      // A bright source centimetres from a split face can wash out the char.
      if(mark>0. && mark<3.)outgoingLight=mix(outgoingLight,totalEmissiveRadiance,.62*smoothstep(.09,.67,mark));
      if(mark< -3.5)outgoingLight+=diffuseColor.rgb*vec3(.084,.039,.015);
      // Return a little sky fill to pale stone and gravel under the trees.
      #ifdef USE_FOG
        else if(mark< -1.5)outgoingLight+=diffuseColor.rgb*fogColor*.226;
      #endif
      #include <opaque_fragment>
    `)
  }
  return {mat,time}
}

export class Batch{
  pos=[];uv=[];rgb=[];detail=[];indices=[]
  constructor(n){this.rand=seed(n)}
  point(x,y,z,c,gain=1,tile=0,u=.5,v=.5,mark=0){
    this.pos.push(x,y,z)
    this.rgb.push(c[0]*gain,c[1]*gain,c[2]*gain)
    this.uv.push(.018+.464*u+(tile%2)*.5,.018+.464*v+(tile<2?.5:0))
    this.detail.push(mark)
    return this.detail.length-1
  }
  quad(a,b,c,d){this.indices.push(a,b,c,c,b,d)}
  bridge(a,b){
    for(let i=1;i<a.length;i++)this.quad(a[i-1],b[i-1],a[i],b[i])
  }
  finish(){
    const g=new T.BufferGeometry()
    for(const [key,a,n] of [['position',this.pos,3],['uv',this.uv,2],['color',this.rgb,3],['detail',this.detail,1]])
      g.setAttribute(key,new T.Float32BufferAttribute(a,n))
    g.setIndex(this.indices);g.computeVertexNormals();g.computeBoundingSphere()
    return g
  }
}

// Split a block along an irregular perimeter. Keeping the same fractures
// through several beds gives long continuous vertical seams in the quarry.
export function fracture(r,n,round=.76){
  return Array.from({length:n},(_,i)=>{
    const a=tau*(i+r()*.45)/n,f=.84+.23*r()
    const edge=t=>Math.sign(t)*Math.pow(Math.abs(t),round)*f
    return [edge(Math.cos(a)),edge(Math.sin(a)),r()-.5]
  })
}
export function rock(b,x,y,z,w,h,d,angle,c,options={}){
  const {rand:r}=b,{shape=fracture(r,options.chip?5:9),chip,soot,heat=0,tilt=0}=options
  const ca=Math.cos(angle),sa=Math.sin(angle),n=shape.length,offset=r()*.33,vein=r()*.46
  const sx=(r()-.5)*.32,sz=(r()-.5)*.24,mark=heat||(soot?-4:-3)
  const levels=chip?[[-.83,1,.31],[.63,.68,.87]]:[[-1,.68,.26],[-.56,1,.53],[.53,1,.8],[.85,.9,.95],[.97,.57,1.01]]
  let prev
  for(const [level,size,shade] of levels){
    const row=[]
    for(let i=0;i<n;i++){
      const [u,v,e]=shape[i],f=size*(.865+.225*r())
      const a=(u*f+sx*level)*w,j=(v*f+sz*level)*d
      const X=x+a*ca-j*sa,Z=z+j*ca+a*sa
      const Y=y+h*(level+e*.28+sx*u+sz*v)+tilt*X
      const smoke=soot?T.MathUtils.smoothstep(Math.hypot(X,Z),.47,.71)*.81+.14:1
      row.push(b.point(X,Y,Z,c,shade*smoke*(.83+.31*r()),0,
        offset+.33+.245*u+.074*v,vein+.26+.114*level+.126*v+.022*e,mark))
    }
    row.push(row[0])
    if(prev)b.bridge(prev,row)
    prev=row
  }
  const top=b.point(x+w*sx,y+h+tilt*x,z+d*sz,c,1,0,offset+.33,vein+.389,mark)
  for(let i=0;i<n;i++)b.indices.push(prev[i],top,prev[i+1])
}
