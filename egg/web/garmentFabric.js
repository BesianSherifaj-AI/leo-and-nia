import * as T from './vendor/three.module.min.js'
import {paintPiece} from './ink.js'

// Roughness, fibre scale and contrast. All eight dyes use a common weave atlas.
const fabrics={cotton:[.87,1,.19],denim:[.83,.82,.26],wool:[.94,.65,.3],
  silk:[.44,1.3,.08],linen:[.86,.8,.24],leather:[.49,.48,.11],knit:[.96,.40,.32],
  technical:[.61,1.25,.12],metal:[.31,1,.02]}
let tile
function yarn(){
  if(tile)return tile
  const pixels=new Uint8Array(256*256*4)
  let seed=63
  for(let y=0;y<256;y++)for(let x=0;x<256;x++){
    const u=x*Math.PI/4,v=y*Math.PI/4,i=(y*256+x)*4
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    const fuzz=seed/4294967296-.5
    pixels[i]=128+54*Math.cos(u)*Math.cos(v)+48*fuzz
    pixels[i+1]=128+63*Math.cos(u+v*.5)+68*fuzz
    pixels[i+2]=128+53*Math.sin(u*2+Math.cos(v)*1.6)+61*fuzz
    pixels[i+3]=128+171*fuzz
  }
  tile=new T.DataTexture(pixels,256,256)
  tile.wrapS=tile.wrapT=T.RepeatWrapping
  tile.magFilter=T.LinearFilter;tile.minFilter=T.LinearMipmapLinearFilter
  tile.generateMipmaps=true;tile.needsUpdate=true
  return tile
}
const region={
  coat:1,blazer:1,lab:1,cardigan:1,suit:1,zip:1,apron:2,bib:2,braid:3,bell:4,kit:5,track:5,
  crease:6,denim:7,straight:6,hood:8,polo:8,roll:9,knit:9,pj:10
}
function print(lines){
  if(!lines?.length)return null
  const c=typeof document!=='undefined'?document.createElement('canvas'):typeof OffscreenCanvas!=='undefined'?new OffscreenCanvas(384,256):null
  if(!c)return null
  c.width=384;c.height=256;paintPiece(c,lines,'#00000000')
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace
  return map
}
export function tailorMaterial(g,v,inside,motion,points,poseMix={value:new T.Vector4(0,1,0,0)}){
  const [rough,scale,strength]=fabrics[g.fabric]||fabrics.cotton
  const m=new T.MeshStandardMaterial({side:T.DoubleSide,roughness:rough,vertexColors:true})
  const motif=print(v.lines||inside?.lines)
  m.name='Wear/'+g.id
  const mode=region[g.cut]||0,pattern=v.pattern||(g.cut==='stripe'?'stripes':g.cut==='pj'?'checks':'plain')
  const uniforms={loom:{value:yarn()},motion,points,poseMix,design:{value:mode},under:{value:new T.Color(inside?.color||'#efe4ce')},
    fitHeight:{value:g.fitHeight||.938},clothInfo:{value:new T.Vector4(scale,strength,['plain','stripes','checks'].indexOf(pattern),
      g.fabric==='denim'?1:g.fabric==='knit'?2:g.fabric==='leather'?3:0)}}
  if(motif)uniforms.art={value:motif}
  m.userData.print=motif
  m.customProgramCacheKey=()=>motif?'woven-print-3':'woven-3'
  m.onBeforeCompile=s=>{
    Object.assign(s.uniforms,uniforms)
    const vary='varying vec3 cutPoint; varying vec2 section;\n'
    s.vertexShader=vary+`attribute vec4 drape0,drape1,drape2,drape3;
      uniform vec4 poseMix;
      attribute vec2 trim; uniform vec4 motion; uniform vec3 points[10];
      vec3 closestOnLimb(vec3 p,vec3 a,vec3 b){
        vec3 axis=b-a;
        return a+axis*clamp(dot(p-a,axis)/max(.00001,dot(axis,axis)),0.,1.);
      }
      vec3 clearLimb(vec3 p,vec3 a,vec3 b,float radius){
        vec3 gap=p-closestOnLimb(p,a,b);
        float d=max(.0001,length(gap));
        return p+gap*max(0.,radius-d)/d;
      }
      `+s.vertexShader
      .replace('#include <beginnormal_vertex>',`#include <beginnormal_vertex>
        vec4 fold=drape0*poseMix.x+drape1*poseMix.y+drape2*poseMix.z+drape3*poseMix.w;
        objectNormal=normalize(objectNormal+fold.xyz*(127./140.));`)
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        transformed+=normal*fold.w*(127./5000.);
        cutPoint=position;section=trim;`)
      .replace('#include <skinning_vertex>',`#include <skinning_vertex>
        float loose=trim.y==2.?trim.x:0.;
        if(trim.y==4.)loose=clamp((1.43-position.y)*2.6,0.,1.);
        transformed.x+=loose*motion.x;
        transformed.z+=loose*(motion.y+.008*sin(position.x*67.+motion.z));
        if(trim.y==2.){
          transformed.z+=motion.w*loose*.024;
          transformed.y+=motion.w*loose*.011*sin(position.y*81.);
          for(int side=0;side<=5;side+=5){
            vec3 hip=points[side],knee=points[side+1],foot=points[side+2];
            transformed=clearLimb(transformed,hip,knee,.096);
            transformed=clearLimb(transformed,knee,foot,.077);
            // A hanging front rotates up with the thighs. In a chair, let
            // the spare fabric settle onto the sloping lap and over the knee.
            float span=knee.z-hip.z;
            float reach=transformed.z-hip.z;
            float lap=motion.w*smoothstep(.22,.35,span)*smoothstep(.04,.155,position.z)
              *smoothstep(.06,.15,reach)*(1.-smoothstep(.10,.21,abs(transformed.x-hip.x)));
            float plane=mix(hip.y,knee.y,clamp(reach/max(.01,span),0.,1.));
            float drop=max(0.,reach-span-.027);
            float top=plane+.104-.49*drop+.006*cos(74.*position.x+11.*position.y);
            transformed.y-=lap*max(0.,transformed.y-top);
            vec3 hand=closestOnLimb(transformed,points[side+3],points[side+4]);
            float palm=1.-smoothstep(.036,.12,distance(transformed.xz,hand.xz));
            float compression=clamp(transformed.y-hand.y+.032,0.,.062);
            transformed.y-=motion.w*palm*compression;
          }
          // The bench supports the lower back panel only, not the hanging hem.
          float seat=.5*(points[0].y+points[5].y)-.092;
          float rear=(1.-smoothstep(.02,.22,transformed.z))*(1.-smoothstep(-.04,.02,position.z));
          transformed.y+=motion.w*rear*max(0.,seat-transformed.y);
        }`)
    s.fragmentShader=vary+'uniform float design;uniform float fitHeight;uniform vec4 clothInfo;uniform sampler2D loom;uniform vec3 under;\n'+
      (motif?'uniform sampler2D art;\n':'')+s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
        vec3 p=cutPoint;
        float x=abs(p.x),y=p.y;
        vec2 uv=vec2(p.x+.45*p.z,p.y+.16*p.z);
        vec4 yarn=texture2D(loom,uv*clothInfo.x*34.);
        float relief=clothInfo.w==1.?yarn.g:clothInfo.w==2.?yarn.b:clothInfo.w==3.?yarn.a:yarn.r;
        float pattern=clothInfo.z;
        vec2 band=abs(fract(vec2(p.x,p.y)*14.)-.5);
        vec2 aa=min(vec2(.25),fwidth(p.xy)*14.);
        vec2 bars=1.-smoothstep(vec2(.105)-aa,vec2(.13)+aa,band);
        if(pattern>.5)diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.73,.70,.61),bars.y*.59);
        if(pattern>1.5)diffuseColor.rgb*=1.-.41*bars.x;
        if(design==1.&&floor(section.y+.5)==0.&&p.z>.025&&x<.045+.22*max(y-1.12,0.)&&y>.81)diffuseColor.rgb=under*(.86+.055*cos(645.*p.x));
        if(floor(section.y+.5)==9.)diffuseColor.rgb=under*(.87+.095*cos(59.*atan(p.x,p.z-.025)));
        if(design==2.&&y>1.29&&x>.134)diffuseColor.rgb=under;
        if(design==3.&&y>.91&&section.y<4.5){
          if(x<.026+.32*max(y-1.15,0.)||floor(section.y+.5)==1.||x>.19)diffuseColor.rgb=under;
          else diffuseColor.rgb=vec3(.116,.027,.038);
          if(x<.17&&abs(y-1.012)<.019)diffuseColor.rgb=vec3(.04,.02,.013);
        }
        if(design==1.&&p.z<-.04){
          float seam=min(abs(x-.116-.03*sin(y*6.)),x);
          diffuseColor.rgb*=.63+.37*smoothstep(.0006,.003,seam);
        }
        if(design==4.&&abs(section.y-3.)>.5){
          float edge=abs(fract(y*9.)-.5);
          float diamond=abs(fract((p.x+p.z)*23.)-.5)+edge*2.;
          if((y<.49||abs(y-.976)<.08||abs(y-1.29)<.04)&&diamond<.52)
            diffuseColor.rgb=diamond<.23?vec3(.58,.29,.046):vec3(.37,.033,.054);
          if(y<.91)diffuseColor.rgb*=.96+.04*cos(y*182.);
        }
        if(design==5.&&(abs(x-.172)<.007||abs(x-.156)<.003))diffuseColor.rgb=vec3(.81,.72,.54);
        float zone=floor(section.y+.5);
        if(zone==0.&&section.x>0.){
          float border=smoothstep(.475,.525,section.x);
          diffuseColor.rgb*=1.-border*.21;
          float threadLine=1.-smoothstep(.013,.029,abs(section.x-.563));
          diffuseColor.rgb+=vec3(.027,.022,.014)*threadLine;
        }
        if(zone==14.||zone==15.){
          float stitch=section.x*(zone==14.?96.:333.);
          float hole=1.-smoothstep(.07,.19,abs(fract(stitch)-.5));
          float detail=1.-smoothstep(.32,.75,fwidth(stitch));
          diffuseColor.rgb*=1.-.74*hole*detail;
        }
        if(zone==0.&&p.y>fitHeight+.245){
          float join=abs(abs(p.x+.014)-(.163+.018*max(0.,(fitHeight+.47-p.y)*7.))*(fitHeight/.938));
          float side=1.-smoothstep(.002,.0045,join);
          diffuseColor.rgb*=1.-.29*side;
        }
        if(zone==3.&&design==7.&&abs(p.x+.018)>.12){
          float gap=(section.x-.5)*.114;
          float aa=max(.00025,fwidth(gap)*.5);
          float groove=1.-smoothstep(.0008,.0015+aa,abs(gap));
          float thread=1.-smoothstep(.0004,.0009+aa,abs(gap-.003));
          float dash=.46+.33*sin(p.y*1745.)*(1.-smoothstep(1.,3.,fwidth(p.y)*1745.));
          diffuseColor.rgb=mix(diffuseColor.rgb*(1.-.35*groove),vec3(.21,.116,.052),thread*dash);
        }
        if(zone==12.)diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.31,.36,.41),.39);
        if(zone==11.||zone==13.){
          float pitch=zone==11.?atan(p.x+.012,p.z-.01)*248.:p.x*2800.;
          diffuseColor.rgb*=1.+.047*sin(pitch)*(1.-smoothstep(1.,4.,fwidth(pitch)));
        }
        ${motif?`vec2 paper=vec2(.5+p.x/.213,.5+(p.y-1.222)/.142);
        if(p.z>.04&&all(greaterThan(paper,vec2(0.)))&&all(lessThan(paper,vec2(1.))))
          {vec4 pixel=texture2D(art,paper);diffuseColor.rgb=mix(diffuseColor.rgb,pixel.rgb,pixel.a);}`:''}
        // Yarn perturbs the normal only. Keep the selected dye independent of light.
      `).replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        float grain=relief*clothInfo.y*.63*(1.-smoothstep(.00052,.0016,max(fwidth(uv.x),fwidth(uv.y))));
        float ribs=clothInfo.w==2.?1580.:clothInfo.w==1.?2260.:0.;
        float phase=ribs*(cutPoint.x+(clothInfo.w==1.?.65*cutPoint.y:.09*cutPoint.z));
        float thread=(1.-smoothstep(1.,3.5,fwidth(phase)))*sin(phase);
        grain+=thread*(clothInfo.w==2.?.14:.075);
        // Alternate the two sides of the knit loop. Ribbing is wider on
        // the turned edge. Band-limit both so they fade at room distance.
        if(clothInfo.w==2.){
          vec2 stitch=vec2(cutPoint.x+.31*cutPoint.z,cutPoint.y)*vec2(203.,254.);
          float wale=abs(fract(stitch.x)-.5);
          float loop=cos(6.283185*(stitch.y-.86*wale));
          float detail=1.-smoothstep(.15,.39,max(fwidth(stitch.x),fwidth(stitch.y)));
          float rib=max(float(zone==13.||zone==11.),smoothstep(.46,.53,section.x));
          float ribPhase=stitch.x*3.54;
          float ribFade=1.-smoothstep(.96,3.65,fwidth(ribPhase));
          grain+=mix(.13*loop*detail,.31*cos(ribPhase)*ribFade,rib);
        }
        if(floor(section.y+.5)==2.){
          vec3 face=cross(dFdx(vViewPosition),dFdy(vViewPosition));
          normal=normalize(mix(normal,face/max(length(face),1.e-10),.26));
        }
        if(zone==0.&&section.x>0.){
          float ridge=1.-smoothstep(.023,.08,abs(section.x-.5));
          grain+=ridge*.42;
        }
        vec3 horizontal=normalize(dFdx(vViewPosition)+vec3(1.e-7));
        vec3 vertical=normalize(dFdy(vViewPosition)+vec3(1.e-7));
        normal=normalize(normal+horizontal*dFdx(grain)+vertical*dFdy(grain));
      `)
  }
  return m
}
