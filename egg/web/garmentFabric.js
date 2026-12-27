import * as T from './vendor/three.module.min.js'
import {paintPiece} from './ink.js'
import {motionMap} from './wearMotion.js'

// Roughness, fibre scale and contrast. All eight dyes use a common weave atlas.
const fabrics={cotton:[.87,1,.19],denim:[.83,.82,.26],wool:[.94,.65,.3],
  silk:[.44,1.3,.08],linen:[.86,.8,.24],leather:[.49,.48,.11],knit:[.96,.40,.32],
  technical:[.81,1.25,.16],metal:[.31,1,.02]}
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
  crease:6,denim:7,straight:6,hood:8,polo:8,roll:9,knit:9,pj:10,trainer:11,boot:12,sport:13,shorts:14,summer:15
}
function print(lines){
  if(!lines?.length)return null
  const c=typeof document!=='undefined'?document.createElement('canvas'):typeof OffscreenCanvas!=='undefined'?new OffscreenCanvas(384,256):null
  if(!c)return null
  c.width=384;c.height=256;paintPiece(c,lines,'#00000000')
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace
  return map
}
// Colour is on the vertex buffers. Keep personal drawings separate.
const cloth=new Map(),leases=new WeakMap()
export function borrowFabric(g,v,inside){
  const key=JSON.stringify([g.id,g.fitHeight,v.pattern,inside?.color])
  const privateArt=v.lines?.length||inside?.lines?.length
  let entry=privateArt?null:cloth.get(key)
  if(!entry){
    const m=tailorMaterial(g,v,inside)
    entry={key,m,count:0}
    if(!privateArt)cloth.set(key,entry)
    leases.set(m,entry)
  }
  entry.count++
  return entry.m
}
export function returnFabric(m){
  const entry=leases.get(m)
  if(!entry||--entry.count)return
  if(cloth.get(entry.key)===entry)cloth.delete(entry.key)
  leases.delete(m)
  m.userData.print?.dispose()
  m.dispose()
}
export function tailorMaterial(g,v,inside){
  const [rough,scale,strength]=fabrics[g.fabric]||fabrics.cotton
  const m=new T.MeshStandardMaterial({side:T.DoubleSide,roughness:rough,vertexColors:true})
  const motif=print(v.lines||inside?.lines)
  m.name='Wear/'+g.id
  const mode=region[g.cut]||0,pattern=v.pattern||(g.cut==='stripe'?'stripes':g.cut==='pj'?'checks':'plain')
  const uniforms={loom:{value:yarn()},wearMotion:{value:motionMap},design:{value:mode},under:{value:new T.Color(inside?.color||'#efe4ce')},
    isTop:{value:g.kinds[0]==='top'?1:0},fitHeight:{value:g.fitHeight||.938},clothInfo:{value:new T.Vector4(scale,strength,['plain','stripes','checks'].indexOf(pattern),
      g.fabric==='denim'?1:g.fabric==='knit'?2:g.fabric==='leather'?3:0)}}
  if(motif)uniforms.art={value:motif}
  m.userData.print=motif
  m.customProgramCacheKey=()=>motif?'woven-print-3':'woven-3'
  m.onBeforeCompile=s=>{
    Object.assign(s.uniforms,uniforms)
    const vary='varying float wearAO, sleeveLift; varying vec3 cutPoint; varying vec2 section;\n'
    s.vertexShader=vary+`attribute vec4 drape0,drape1,drape2,drape3;
      uniform highp sampler2D wearMotion;
      uniform float fitHeight;
      attribute float seamAO;
      uniform float isTop;
      attribute vec2 trim;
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
        int row=int(seamAO)/256;
        vec4 poseMix=texelFetch(wearMotion,ivec2(0,row),0);
        vec4 motion=texelFetch(wearMotion,ivec2(1,row),0);
        vec2 reachSides=texelFetch(wearMotion,ivec2(2,row),0).xy;
        // The two sleeves may be doing different things during a one-handed reach.
        float sideReach=position.x>-.016?reachSides.x:reachSides.y;
        float reach=mix(poseMix.z,sideReach,smoothstep(.01,.135,abs(position.x+.016)));
        sleeveLift=reach*smoothstep(.108,.159,abs(position.x+.015))*smoothstep(.213,.308,position.y-fitHeight);
        vec4 fold=drape0*poseMix.x+drape1*poseMix.y+drape2*reach+drape3*poseMix.w;
        objectNormal=normalize(objectNormal+fold.xyz*(127./140.));`)
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        transformed+=normal*fold.w*(127./5000.);
        wearAO=mod(seamAO,256.)/255.;
        // Extra length taken up at the side seam as the upper arms rise.
        float rise=clamp((position.y-fitHeight+.1)*28.,0.,1.);
        float pull=1.-smoothstep(fitHeight+.13,fitHeight+.37,position.y);
        if(isTop>.5&&trim.y!=2.&&position.y>fitHeight-.094)
          transformed.y+=reach*rise*pull*(.026+.014*smoothstep(.02,.16,abs(position.x)));
        cutPoint=position;section=trim;`)
      .replace('#include <skinning_vertex>',`#include <skinning_vertex>
        float loose=trim.y==2.?trim.x:0.;
        if(trim.y==4.)loose=clamp((1.43-position.y)*2.6,0.,1.);
        transformed.x+=loose*motion.x;
        transformed.z+=loose*(motion.y+.008*sin(position.x*67.+motion.z));
        if(trim.y==2.){
          vec3 points[10];
          for(int j=0;j<10;j++)points[j]=texelFetch(wearMotion,ivec2(3+j,row),0).xyz;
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
          // The skirt bridges both thighs. In a deep bend the two thigh
          // rotations cannot be skinned independently across the centre.
          vec3 hips=(points[0]+points[5])*.5;
          vec3 knees=(points[1]+points[6])*.5;
          float down=fitHeight-position.y;
          float lapMix=max(poseMix.x,poseMix.y)*smoothstep(.035,.133,down)
            *smoothstep(.14,.305,knees.z-hips.z);
          if(lapMix>.001){
            float t=clamp(down/(fitHeight*.474),0.,1.06);
            vec2 ring=normalize(vec2(position.x+.022,(position.z-.011)*1.36));
            float front=sign(ring.y)*pow(abs(ring.y),.62);
            float side=sign(ring.x)*pow(abs(ring.x),.73);
            float width=mix(.5*abs(points[0].x-points[5].x),.5*abs(points[1].x-points[6].x),t);
            float span=mix(.10,1.,t)*mix(.68,.943,smoothstep(-.87,.27,front));
            vec3 onLap=mix(hips,knees,span);
            float turn=atan(ring.x,ring.y);
            float gather=(.005*sin(turn*9.+t*3.)+.007*cos(turn*6.-t))*t;
            onLap.x+=side*(width+.12+.01*poseMix.y+gather);
            onLap.z+=.064*(1.-t)*front+.018*sin(turn*3.+t)*t;
            // Clearance at the outer patella before the lateral edge
            // drops. A hand resting on the lap flattens the high point.
            float overLeg=smoothstep(.18,.75,front)*smoothstep(.17,.66,abs(side));
            onLap.y+=(.111+gather)*front-.039*t*t*abs(side)*(1.-smoothstep(.03,.64,front));
            onLap.y+=overLeg*(.017+.026*poseMix.y);
            for(int j=3;j<=8;j+=5){
              vec3 palm=closestOnLimb(onLap,points[j],points[j+1]);
              float press=1.-smoothstep(.027,.085,distance(onLap.xz,palm.xz));
              onLap.y-=motion.w*press*clamp(onLap.y-palm.y+.025,0.,.032);
            }
            onLap.y=max(onLap.y,seat-.006-.082*t);
            // The unsupported centre falls between the knees. Leave the
            // bearing points over each leg a little higher than the middle.
            float edge=smoothstep(.71,1.,t);
            float bridge=1.-smoothstep(.18,.61,abs(ring.x));
            float forward=smoothstep(.04,.7,front);
            onLap.z+=front*t*(.018+.039*edge*poseMix.y);
            onLap.y-=edge*forward*(.008+bridge*(.031+.052*poseMix.y));
            onLap.y-=.012*edge*abs(side);
            float corner=smoothstep(.28,.63,abs(ring.x))*forward;
            onLap.z+=poseMix.y*corner*.039*edge;
            onLap.y-=poseMix.y*corner*.043*edge;
            transformed=mix(transformed,onLap,lapMix);
          }
        }`)
    s.fragmentShader=vary+'uniform float design;uniform float fitHeight;uniform vec4 clothInfo;uniform sampler2D loom;uniform vec3 under;\n'+
      (motif?'uniform sampler2D art;\n':'')+s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
        vec3 p=cutPoint;
        float x=abs(p.x),y=p.y;
        bool footwear=(design==11.||design==12.);
        vec2 uv=footwear?vec2(p.x+.81*p.z,p.y-.61*p.z):vec2(p.x+.45*p.z,p.y+.16*p.z);
        vec4 yarn=texture2D(loom,uv*clothInfo.x*34.);
        float relief=clothInfo.w==1.?yarn.g:clothInfo.w==2.?yarn.b:clothInfo.w==3.?yarn.a:yarn.r;
        // Cotton slubs stretch along the warp. Vary the fibre dye at yarn
        // scale, independently of the light and the ambient-occlusion pass.
        float spun=texture2D(loom,uv*vec2(1.96,.72)).a-.5;
        float fibre=texture2D(loom,uv*vec2(.81,1.83)).a-.5;
        if(design==12.){
          // Burnished toe, rubbed quarters and natural variation in hide.
          float scuff=texture2D(loom,uv*.46).a-.5;
          float tip=smoothstep(.097,.174,p.z)*(1.-smoothstep(.055,.096,y));
          float stain=1.-smoothstep(.025,.061,y);
          diffuseColor.rgb*=1.+.15*scuff+.084*fibre-.175*tip-.18*stain;
        }
        if(!footwear){
          float twist=clothInfo.w==1.?.84:clothInfo.w==2.?.48:.34;
          diffuseColor.rgb*=1.+twist*(spun+.55*fibre);
        }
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
        // Flatlocked raglan seams and a matching pair of side panels.
        if(design==13.||design==14.){
          float ax=abs(p.x+.017);
          float v=(y-fitHeight)*(.938/fitHeight);
          float border=design==13.?ax-.172+.46*max(0.,v-.273):
            .031-abs(p.z-.019);
          float useStrip=design==13.?smoothstep(.31,.372,v)*smoothstep(.028,.074,abs(p.z+.008)):
            smoothstep(.111,.148,ax);
          float contact=useStrip*smoothstep(-.002,.002,border);
          diffuseColor.rgb*=1.-.32*contact;
          vec3 piping=mix(vec3(.68,.73,.64),diffuseColor.rgb,.32);
          float edge=useStrip*(1.-smoothstep(.0015,.0035+fwidth(border),abs(border)));
          float tape=useStrip*(1.-smoothstep(.00045,.00145+fwidth(border),abs(border-.007)));
          diffuseColor.rgb=mix(diffuseColor.rgb,piping,.78*edge+.41*tape);
          if(zone==11.||zone==13.)diffuseColor.rgb=mix(diffuseColor.rgb,piping,.24);
        }
        if(design==15.&&pattern==0.&&zone!=11.&&zone!=13.){
          // Small six-petal linen print on a staggered repeat around the skirt.
          float repeatY=(y+.023)*17.;
          float repeatX=atan(p.x+.018,p.z-.02)*(22./6.283185);
          vec2 v=vec2(repeatX+.5*mod(floor(repeatY),2.),repeatY);
          vec2 tile=floor(v),b=fract(v)-.5;
          float a=atan(b.y,b.x)+sin(dot(tile,vec2(47.,15.)));
          float dist=length(b);
          float edge=.096+.032*cos(6.*a);
          float width=max(.007,20.*fwidth(y));
          float petal=1.-smoothstep(edge-width,edge+width,dist);
          vec3 dye=mix(vec3(.80,.75,.55),vec3(.68,.38,.075),1.-smoothstep(.014,.044,dist));
          diffuseColor.rgb=mix(diffuseColor.rgb,dye,.69*petal);
        }
        if(zone==0.&&section.x>0.){
          float border=smoothstep(.475,.525,section.x);
          float ribs=sin(atan(p.z+.01,abs(p.x+.016)-.203)*104.);
          diffuseColor.rgb*=1.-border*(clothInfo.w==2.?.25+.096*ribs:.15);
          float threadLine=1.-smoothstep(.013,.029,abs(section.x-.563));
          diffuseColor.rgb+=vec3(.027,.022,.014)*threadLine;
        }
        if(zone==14.||zone==15.){
          float stitch=section.x*(zone==14.?96.:333.);
          float hole=1.-smoothstep(.07,.19,abs(fract(stitch)-.5));
          float detail=1.-smoothstep(.32,.75,fwidth(stitch));
          diffuseColor.rgb*=1.-.74*hole*detail;
        }
        if(zone==0.&&p.y>fitHeight+.245&&design!=13.){
          float join=abs(abs(p.x+.014)-(.163+.018*max(0.,(fitHeight+.47-p.y)*7.))*(fitHeight/.938));
          float side=1.-smoothstep(.002,.0045,join);
          float shoulder=smoothstep(.067,.096,abs(p.x+.011))*(1.-smoothstep(.151,.174,abs(p.x+.011)));
          float seam=(1.-smoothstep(.00065,.0019+fwidth(p.z),abs(p.z+.018)))*shoulder;
          float dash=1.-smoothstep(.22,.34,abs(fract(p.x*265.)-.5));
          diffuseColor.rgb*=1.-.32*side-.25*seam;
          diffuseColor.rgb+=vec3(.027,.024,.019)*dash*seam;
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
          float pitch=zone==11.?atan(p.x+.012,p.z-.01)*182.:p.x*1670.;
          diffuseColor.rgb*=1.+.092*sin(pitch)*(1.-smoothstep(1.,4.,fwidth(pitch)));
        }
        ${motif?`vec2 paper=vec2(.5+p.x/.213,.5+(p.y-1.222)/.142);
        if(p.z>.04&&all(greaterThan(paper,vec2(0.)))&&all(lessThan(paper,vec2(1.))))
          {vec4 pixel=texture2D(art,paper);diffuseColor.rgb=mix(diffuseColor.rgb,pixel.rgb,pixel.a);}`:''}
        // Yarn perturbs the normal only. Keep the selected dye independent of light.
      `).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        if(design==12.)roughnessFactor=clamp(roughnessFactor+.11*fibre+.065*spun
          -.071*smoothstep(.084,.155,p.z),.38,.64);
      `).replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        // At extreme twist the transformed rest normal can point through
        // the armpit. Recover the orientation of the actual stretched panel.
        vec3 areaVec=cross(dFdx(vViewPosition),dFdy(vViewPosition));
        vec3 faceN=areaVec/max(length(areaVec),1.e-10);
        float bad=(1.-smoothstep(-.31,.31,dot(normal,faceN)))*smoothstep(.065,.173,abs(p.x+.015));
        normal=normalize(mix(normal,faceN,.89*max(bad,smoothstep(.54,.97,sleeveLift))));
        float footprint=max(fwidth(uv.x),fwidth(uv.y));
        float grain=(relief-.5)*clothInfo.y*1.4*(1.-smoothstep(.00055,.002,footprint));
        // Anisotropic twill and canvas are normal detail. At distance only
        // the broad cloth folds should catch the light.
        if(clothInfo.w==1.||design==11.){
          vec2 freq=footwear?vec2(665.,752.):vec2(544.,734.);
          vec2 weave=uv*freq;
          float open=1.-smoothstep(.24,.8,max(fwidth(weave.x),fwidth(weave.y)));
          float roughThread=sin(6.283*weave.x)*cos(6.283*weave.y);
          vec2 bias=vec2(.36,.19);
          float slub=texture2D(loom,uv*bias*8.4).a-.5;
          float wash=1.-smoothstep(.0016,.004,footprint);
          grain+=open*.19*roughThread+wash*slub*.4;
        }
        if(design==12.){
          // Smooth leather has no regular warp and weft.
          vec2 pores=uv*4.2;
          grain+=.088*(texture2D(loom,pores).a-.5)*(1.-smoothstep(.00065,.0021,footprint));
        }
        float ribs=clothInfo.w==2.?1580.:clothInfo.w==1.?2260.:0.;
        float phase=ribs*(cutPoint.x+(clothInfo.w==1.?.65*cutPoint.y:.09*cutPoint.z));
        float thread=(1.-smoothstep(1.,3.5,fwidth(phase)))*sin(phase);
        grain+=thread*(clothInfo.w==2.?.048:.075);
        // Alternate the two sides of the knit loop. Ribbing is wider on
        // the turned edge. Band-limit both so they fade at room distance.
        if(clothInfo.w==2.){
          if(design==9.&&zone==0.){
            float column=fract((p.x+.018)*18.)-.5;
            float link=sin(p.y*132.+column*1.7);
            float rope=abs(abs(column)-.129-.076*link);
            float cable=(1.-smoothstep(.008,.082,rope))*(1.-smoothstep(.002,.004,footprint));
            grain+=.22*cable*smoothstep(.067,.137,abs(p.z-.019));
          }
          vec2 stitch=vec2(cutPoint.x+.31*cutPoint.z,cutPoint.y)*vec2(203.,254.);
          float wale=abs(fract(stitch.x)-.5);
          float loop=cos(6.283185*(stitch.y-.86*wale));
          float detail=1.-smoothstep(.15,.39,max(fwidth(stitch.x),fwidth(stitch.y)));
          float rib=max(float(zone==13.||zone==11.),smoothstep(.46,.53,section.x));
          float ribPhase=stitch.x*3.54;
          float ribFade=1.-smoothstep(.96,3.65,fwidth(ribPhase));
          grain+=mix(.057*loop*detail,.34*cos(ribPhase)*ribFade,rib);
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
      `).replace('#include <aomap_fragment>',`#include <aomap_fragment>
        reflectedLight.indirectDiffuse*=wearAO;
        reflectedLight.indirectSpecular*=wearAO;`)
  }
  return m
}
