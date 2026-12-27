import * as T from './vendor/three.module.min.js'
import {paintPiece} from './ink.js'
import {sleeveTape,hangingFit} from './garmentHang.js'
import {garmentFit} from './garmentFit.js'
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
  // The sleeve settles below its bind pose. Only the inner face should
  // cast through the shell, or its unsettled outer face shades the cuff.
  if(g.kinds[0]==='top'&&g.style==='short')m.shadowSide=T.BackSide
  const motif=print(v.lines||inside?.lines)
  m.name='Wear/'+g.id
  const mode=region[g.cut]||0,pattern=v.pattern||(g.cut==='stripe'?'stripes':g.cut==='pj'?'checks':'plain')
  const tape=sleeveTape(g,g.fitHeight<.91)
  const uniforms={sleeveTape:{value:new T.Vector4().fromArray(tape||[0,0,0,0]).multiplyScalar(.001)},
    loom:{value:yarn()},wearMotion:{value:motionMap},design:{value:mode},under:{value:new T.Color(inside?.color||'#efe4ce')},
    lapFit:{value:g.press===6},cuffFit:{value:g.press===5},reachFit:{value:g.press===4},isTop:{value:g.kinds[0]==='top'?1:g.cut==='summer'?2:0},fitHeight:{value:g.fitHeight||.938},clothInfo:{value:new T.Vector4(scale,strength,['plain','stripes','checks'].indexOf(pattern),
      g.fabric==='denim'?1:g.fabric==='knit'?2:g.fabric==='leather'?3:0)}}
  if(motif)uniforms.art={value:motif}
  m.userData.print=motif
  // The full dress and the separates share their respective programs
  // across residents. Keep the leg solver out of the sleeve program.
  const dress=g.cut==='summer'&&g.press===6
  const skirt=dress||g.cut==='skirt'||g.kinds[0]==='full'
  const family=dress?'summer':skirt?'full':'separates'
  m.customProgramCacheKey=()=>(motif?'woven-print-':'woven-')+family
  m.onBeforeCompile=s=>{
    Object.assign(s.uniforms,uniforms)
    const vary='varying float wearAO, sleeveLift; varying vec3 cutPoint; varying vec2 section;\n'
    s.vertexShader=vary+`attribute vec4 drape0,drape1,drape2,drape3;
      uniform highp sampler2D wearMotion;
      uniform float fitHeight;
      uniform float design;
      attribute float seamAO;
      ${dress?'const float isTop=2.; const bool reachFit=false,cuffFit=false,lapFit=true;':
        'uniform float isTop; uniform bool reachFit,cuffFit,lapFit;'}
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
      ${garmentFit}
      ${hangingFit}
      `+s.vertexShader
      .replace('#include <beginnormal_vertex>',`#include <beginnormal_vertex>
        int row=int(seamAO)/256;
        vec4 poseMix=texelFetch(wearMotion,ivec2(0,row),0);
        vec4 motion=texelFetch(wearMotion,ivec2(1,row),0);
        vec4 reachSides=texelFetch(wearMotion,ivec2(2,row),0);
        float lengthMix=sleeveTape.x>0.?(position.x>-.016?reachSides.z:reachSides.w):0.;
        // The two sleeves may be doing different things during a one-handed reach.
        float sideReach=position.x>-.016?reachSides.x:reachSides.y;
        // The cap must turn as soon as the upper arm rises. Only the
        // length of the free edge travels at the slower take-up rate.
        float hang=sleeveTape.x==0.?0.:cuffFit?1.-smoothstep(.04,.72,sideReach):lengthMix;
        float reach=mix(poseMix.z,sideReach,smoothstep(.01,.135,abs(position.x+.016)));
        sleeveLift=reach*smoothstep(.108,.159,abs(position.x+.015))*smoothstep(.213,.308,position.y-fitHeight);
        vec4 raisedFold=drape2;
        if(isTop>.5)raisedFold.z=0.;
        if(reachFit||cuffFit)raisedFold=vec4(0.);
        vec4 fold=drape0*poseMix.x+drape1*poseMix.y+raisedFold*reach+drape3*poseMix.w;
        // The bent panels store a posed relaxation vector in the three
        // normal channels. The fourth channel retains the cloth displacement.
        vec3 pressed=vec3(0.);
        if(lapFit&&(trim.y==2.||trim.y==3.)){
          pressed=(drape0.xyz*poseMix.x+drape1.xyz*poseMix.y)*(127./3000.);
          fold.xyz=raisedFold.xyz*reach+drape3.xyz*poseMix.w;
        }
        objectNormal=normalize(objectNormal+fold.xyz*(127./140.));
        if(hang>0.&&fitHeight>.91&&cuffFit&&drape2.z>.25){
          // The cap's gathered normals belong to its contracted shape.
          float side=sign(position.x+.015);
          float along=position.y-sleeveTape.w;
          float cap=smoothstep(-.012,.063,along)*(1.-smoothstep(.117,.227,along));
          float span=smoothstep(.138,.196,abs(position.x+.015));
          vec3 radial=vec3(position.x+(.015-.201*side)+side*.16*along,.016,position.z+.012);
          objectNormal=normalize(mix(objectNormal,normalize(radial),cap*span*drape2.z*hang*.62));
        }`)
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        transformed+=normal*fold.w*(127./5000.);
        wearAO=mod(seamAO,256.)/255.;
        // Extra length taken up at the side seam as the upper arms rise.
        float rise=clamp((position.y-fitHeight+.1)*28.,0.,1.);
        float pull=1.-smoothstep(fitHeight+.13,fitHeight+.37,position.y);
        if(isTop==1.&&position.y>fitHeight-.094){
          float side=smoothstep(.024,.154,abs(position.x+.018));
          float gather=.004*tuck((position.y-fitHeight-.254+.19*abs(position.x))/.026);
          float hem=rise*pull*((cuffFit?.073+.004*side:.057+.018*side)+gather);
          // Leave the full side allowance while drawing the centre up to
          // the waistband. The lower binding remains continuous all around.
          if(cuffFit)transformed.y+=rise*pull*.006*(1.-side*.30);
          float drag=position.y-fitHeight-.23-.64*abs(position.x+.014);
          float pleat=.006*tuck(drag/.030)-.0045*tuck((drag+.057)/.028);
          float depth=smoothstep(.021,.072,abs(position.z));
          transformed.z+=reach*pleat*sign(position.z)*depth;
          float span=position.y-fitHeight;
          if(design==9.&&span<.211&&abs(position.x+.015)<.179){
            float tuckIn=.0038*tuck((span-.074+.13*position.x)/.021)
              -.0027*tuck((span-.115-.16*position.x)/.023);
            transformed.z+=tuckIn*depth*sign(position.z)*(1.-reach);
          }
          sleeveLift=max(sleeveLift,reach*side*pull);
          float scye=.077*side*smoothstep(.116,.32,position.y-fitHeight)
            *(1.-smoothstep(.378,.519,position.y-fitHeight));
          float panel=smoothstep(.12,.160,abs(position.x+.015));
          transformed.y+=reach*(hem+scye*panel)*(1.-drape2.z);
        }
        if(hang>0.&&drape2.z>.01&&position.y>fitHeight+.15&&
           (trim.y==0.||trim.y==13.||trim.y==15.))
          transformed+=hang*hangSleeve(drape2.z);
        cutPoint=position;section=trim;`)
      .replace('#include <skinning_vertex>',`#include <skinning_vertex>
        float loose=trim.y==2.?trim.x:0.;
        if(trim.y==4.)loose=clamp((1.43-position.y)*2.6,0.,1.);
        transformed.x+=loose*motion.x;
        transformed.z+=loose*(motion.y+.008*sin(position.x*67.+motion.z));
        if(row!=0){
          ${skirt?'if(trim.y==2.)transformed=fitSkirt(transformed,row,poseMix,motion,pressed,vNormal);':''}
          if(${dress?'false':'trim.y==3.'}){
            sleeveLift=-max(poseMix.x,poseMix.y);
            if(design==14.)transformed=fitShorts(transformed,row,poseMix.y);
            else transformed=fitKnee(transformed,row,vNormal);
          }
          if(design==14.&&trim.y==13.)transformed=fitShorts(transformed,row,poseMix.y);
          if(lapFit&&trim.y==3.)transformed+=pressed;
          vec3 relaxed=transformed,restNormal=vNormal;
          if(cuffFit&&hang<1.&&drape2.z>0.){
            transformed=shortSleeve(transformed,row,sideReach,drape2,vNormal);
          }else if(!cuffFit&&isTop==1.&&sideReach>.001&&drape2.z>0.)
            transformed=fitSleeve(transformed,row,sideReach,drape2.z,vNormal);
          if(hang<1.&&isTop==1.&&position.y>fitHeight+.271)transformed=yoke(transformed,sideReach,row,vNormal);
          if(reachFit)transformed+=drape2.xyw*(127./2500.)*smoothstep(.27,.96,sideReach);
          if(isTop==1.&&sideReach>.42)transformed=pullSide(transformed,row,sideReach,vNormal);
          if(cuffFit&&design==0.&&sleeveTape.x>.19&&poseMix.y>.36&&drape2.w>.55)
            transformed=turnCuff(transformed,row,smoothstep(.36,.94,poseMix.y));
          // Define the end course in the upper-arm frame. Both fits
          // already include the same pre-skin allowance. Carry it once
          // through the blend, independently of forearm roll.
          if(cuffFit&&sleeveTape.x>0.&&hang<1.&&drape2.w>.28){
            int at=position.x>-.016?3:8;
            vec3 root=anchor(row,at);
            vec3 axis=normalize(anchor(row,at+1)-root);
            float h=drape2.w*.225;
            float take=.0195+.005*step(.91,fitHeight);
            float line=.0014*drape2.x*sign(position.x+.016)+.0013*drape2.y;
            float goal=h-take-line+hang*sleeveTape.z;
            transformed+=axis*(goal-dot(transformed-root,axis))*drape2.z*smoothstep(.063,.126,h)*(1.-smoothstep(.92,1.,sideReach));
          }
          if(hang>0.&&position.y>fitHeight+.13){
            // Relax the active shoulder before setting in the resting sleeve.
            transformed=mix(transformed,relaxed,hang);
            vNormal=normalize(mix(vNormal,restNormal,hang));
          }
          if(cuffFit&&sleeveTape.x>0.&&hang!=lengthMix&&drape2.w>.28){
            int at=position.x>-.016?3:8;
            vec3 axis=normalize(anchor(row,at+1)-anchor(row,at));
            // The sewn fold takes 2.25 mm off the nominal tape length.
            float travel=(.01725+.005*step(.91,fitHeight)+sleeveTape.z)*(lengthMix-hang);
            transformed+=axis*travel*smoothstep(.063,.132,drape2.w*.225)*drape2.z;
          }
        }`)
    s.fragmentShader=vary+`
      float pleat(float x){return (1.-1.86*x*x)*exp(-x*x);}
      // Apply the derivative of a physical height in metres. This preserves
      // the scale of the compression wrinkles at changing camera distances.
      vec3 clothRelief(vec3 n,vec3 viewPos,float h){
        vec3 dx=dFdx(viewPos),dy=dFdy(viewPos);
        vec3 tx=cross(dy,n),ty=cross(n,dx);
        float det=dot(dx,tx);
        vec3 tilt=dFdx(h)*tx+dFdy(h)*ty;
        return normalize(n-sign(det)*tilt/max(abs(det),1.e-10));
      }
    `+'uniform float design;uniform float fitHeight;uniform vec4 clothInfo;uniform sampler2D loom;uniform vec3 under;\n'+
      (motif?'uniform sampler2D art;\n':'')+s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
        vec3 p=cutPoint;
        float x=abs(p.x),y=p.y;
        bool footwear=(design==11.||design==12.);
        vec2 uv=footwear?vec2(p.x+.81*p.z,p.y-.61*p.z):vec2(p.x+.45*p.z,p.y+.16*p.z);
        if(design==15.&&sleeveLift<0.)
          uv=mix(uv,vec2(.21*atan(p.x+.021,(p.z-.004)*1.41),p.y),-sleeveLift);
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
          float twist=clothInfo.w==1.?.57:clothInfo.w==2.?.35:.29;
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
          // Use the local surface metric to keep printed flowers round as
          // the support changes at the knee. Centres still follow the fabric.
          vec2 dx=dFdx(v),dy=dFdy(v);
          float det=dx.x*dy.y-dx.y*dy.x;
          vec3 viewX=dFdx(vViewPosition),viewY=dFdy(vViewPosition);
          if(abs(det)>.000001){
            vec3 du=(viewX*dy.y-viewY*dx.y)/det;
            vec3 dv=(viewY*dx.x-viewX*dy.x)/det;
            float lenU=max(.001,length(du));
            vec2 metric=vec2(lenU*b.x+dot(du,dv)*b.y/lenU,length(cross(du,dv))*b.y/lenU);
            float ratio=clamp(length(metric)/max(.0001,.059*length(b)),.80,3.2);
            b*=mix(1.,ratio,.88);
          }
          float a=atan(b.y,b.x)+sin(dot(tile,vec2(47.,15.)));
          float dist=length(b);
          float edge=.096+.032*cos(6.*a);
          float width=max(.007,20.*fwidth(y));
          float petal=1.-smoothstep(edge-width,edge+width,dist);
          vec3 dye=mix(vec3(.80,.75,.55),vec3(.68,.38,.075),1.-smoothstep(.014,.044,dist));
          diffuseColor.rgb=mix(diffuseColor.rgb,dye,.69*petal);
          if(zone==2.){
            float edge=1.-section.x;
            float foot=1.-smoothstep(.03,.055,edge);
            float line=1.-smoothstep(.002,.008+fwidth(edge),abs(edge-.034));
            diffuseColor.rgb*=1.-.115*foot-.19*line;
          }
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
          float acromion=mix(.158,.181,step(.91,fitHeight));
          float bend=smoothstep(.294,.527,(p.y-fitHeight)*.938/fitHeight);
          float scye=abs(p.x+.015)-(acromion-.029*(1.-bend));
          float join=abs(scye);
          float aa=max(.00025,fwidth(scye));
          float side=(1.-smoothstep(.001,.0025+aa,join))*smoothstep(.249,.327,p.y-fitHeight);
          float shoulder=smoothstep(.067,.096,abs(p.x+.011))*(1.-smoothstep(acromion-.016,acromion+.004,abs(p.x+.015)));
          float seam=(1.-smoothstep(.00065,.0019+fwidth(p.z),abs(p.z+.018)))*shoulder;
          float dash=1.-smoothstep(.22,.34,abs(fract(p.x*265.)-.5));
          float thread=(1.-smoothstep(.0005,.0012+aa,abs(scye+.003)))*smoothstep(.249,.327,p.y-fitHeight);
          diffuseColor.rgb*=1.-.35*side-.16*seam+.12*thread;
          diffuseColor.rgb+=vec3(.027,.024,.019)*dash*seam;
        }
        if(zone==3.&&design==7.&&abs(p.x+.018)>.114){
          float gap=(section.x-.5)*.114;
          float aa=max(.00025,fwidth(gap)*.5);
          float groove=1.-smoothstep(.0008,.0015+aa,abs(gap));
          float thread=1.-smoothstep(.0004,.0009+aa,abs(gap-.003));
          float dash=.46+.33*sin(p.y*1745.)*(1.-smoothstep(1.,3.,fwidth(p.y)*1745.));
          diffuseColor.rgb=mix(diffuseColor.rgb*(1.-.35*groove),vec3(.21,.116,.052),thread*dash);
        }
        if(zone==12.)diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.31,.36,.41),.39);
        if(zone==15.&&p.y>fitHeight+.395&&abs(p.x+.011)<.117){
          // Thread at the neckline takes the dye of the rib binding.
          diffuseColor.rgb*=1.43;
        }
        if(zone==11.||zone==13.){
          float pitch=zone==11.?atan(p.x+.012,p.z-.01)*182.:p.x*1670.;
          float k=1.-smoothstep(1.,4.,fwidth(pitch));
          diffuseColor.rgb*=1.+.106*sin(pitch)*k;
          if(zone==11.){
            float rib=section.x;
            float aa=max(.009,.65*fwidth(rib));
            float seam=1.-smoothstep(.018,.033+aa,abs(rib-.81));
            float thread=1.-smoothstep(.23,.42,abs(fract(pitch*.155)-.5));
            diffuseColor.rgb*=1.09+.04*cos(pitch*2.)*k-.11*seam;
            diffuseColor.rgb+=vec3(.036,.033,.028)*seam*thread*k;
          }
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
        normal=normalize(mix(normal,faceN,.73*max(bad,.19*smoothstep(.54,.97,sleeveLift))));
        float footprint=max(fwidth(uv.x),fwidth(uv.y));
        float grain=(relief-.5)*clothInfo.y*.74*(1.-smoothstep(.00055,.002,footprint));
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
          grain+=open*.13*roughThread+wash*slub*.23;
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
          grain+=mix(.083*loop*detail,.34*cos(ribPhase)*ribFade,rib);
        }
        if(floor(section.y+.5)==2.){
          vec3 face=cross(dFdx(vViewPosition),dFdy(vViewPosition));
          normal=normalize(mix(normal,face/max(length(face),1.e-10),.19));
        }
        if(zone==0.&&section.x>0.){
          float ridge=1.-smoothstep(.023,.08,abs(section.x-.5));
          grain+=ridge*.42;
        }
        // Compressed diagonal darts fan out from the knee seam. The front
        // stays taut, and only the rear and sides take up the spare length.
        float crease=0.;
        if(zone==3.){
          float dy=p.y-mix(.465,.499,step(.91,fitHeight));
          float side=abs(p.x+.018)-mix(.087,.103,step(.91,fitHeight));
          float z=p.z-.017;
          float turn=1.-smoothstep(.005,.060,z);
          float pull=max(0.,-sleeveLift)*turn*(1.-smoothstep(.108,.184,abs(dy)));
          float a=dy-.063+.42*side+.33*z;
          float b=dy-.026-.22*side-.54*z;
          float c=dy+.048+.46*side+.25*z;
          float d=dy+.094-.31*side-.37*z;
          crease=pull*(.0032*pleat(a/.013)-.0024*pleat(b/.011)
                     +.0031*pleat(c/.014)-.0025*pleat(d/.014));
          float dx=abs(p.x+.018);
          float bias=dy-.342+.40*dx+.34*dx*dx;
          float fan=max(0.,-sleeveLift)*smoothstep(.018,.072,p.z);
          fan*=smoothstep(.14,.245,dy)*(1.-smoothstep(.36,.432,dy));
          crease+=fan*(.0045*pleat(bias/.022)-.0030*pleat((bias+.063-.24*dx)/.026)
              +.0019*pleat((bias-.039+.22*dx)/.018));
          float seat=1.-smoothstep(.025,.073,abs(p.z+.068));
          float slope=dy-.292+.28*dx;
          crease+=max(0.,-sleeveLift)*seat*(.0036*pleat(slope/.025)
              -.0028*pleat((slope+.044-.14*dx)/.023));
        }
        // The relief normal differentiates this height across neighbouring
        // pixels. A hard cutoff makes a dashed line at the back and sides.
        if(zone==0.&&p.z<-.03&&p.y>fitHeight+.06){
          float u=p.x+.015;
          float v=p.y-fitHeight;
          float pull=smoothstep(.055,.13,v)*(1.-smoothstep(.295,.414,v));
          float tuck=.0035*pleat((u-.053-.32*(v-.16))/.042)
                    -.0022*pleat((u+.046+.29*(v-.16))/.041);
          float gather=pleat((v-.092-.11*u+.016*sin(29.*u))/.020);
          float feather=smoothstep(.060,.081,v)*smoothstep(.030,.052,-p.z);
          crease+=feather*(pull*tuck+gather*(design==9.?.0039:.0018));
        }
        if(zone==0.&&sleeveLift>.0){
          float bias=p.y-fitHeight-.217-abs(p.x+.017)*.78;
          crease+=sleeveLift*(.0044*pleat(bias/.022)-.0029*pleat((bias+.055)/.018));
          crease+=sleeveLift*.0031*pleat((bias-.044)/.021);
          float drape=p.y-fitHeight-.13-.92*abs(p.x+.016);
          crease+=sleeveLift*(.0051*pleat(drape/.028)-.0034*pleat((drape-.060)/.032));
          crease*=smoothstep(.021,.062,abs(p.z));
        }
        if(zone==2.){
          float u=atan(p.x+.021,(p.z-.004)*1.41);
          float v=(fitHeight-p.y)/fitHeight;
          crease=(.0032*sin(u*18.+v*11.)+.0024*sin(u*11.-v*8.))*smoothstep(.22,.44,v);
          float hanging=smoothstep(.338,.474,v);
          crease+=(.0026*cos(u*27.+v*13.)+.0011*sin(u*39.+v*7.))*hanging;
          crease+=.0016*pleat((v-.264-.073*sin(3.*u))/.023);
          float drawn=.0045*sin(16.*u+8.*v)+.0032*cos(23.*u-6.*v);
          drawn+=.004*sin(12.*u-4.*v+.28*cos(6.*u))*smoothstep(.035,.21,v);
          crease=mix(crease,drawn*smoothstep(.12,.45,v),max(0.,-sleeveLift));
        }
        if(zone==11.){
          float arc=atan(p.x+.012,p.z+.018);
          float fold=.00032*sin(arc*27.+.64)*section.x;
          crease=.00039*pleat((section.x-.13)/.14)-.00026*pleat((section.x-.81)/.13)+fold;
        }
        normal=clothRelief(normal,-vViewPosition,crease);
        vec3 horizontal=normalize(dFdx(vViewPosition)+vec3(1.e-7));
        vec3 vertical=normalize(dFdy(vViewPosition)+vec3(1.e-7));
        normal=normalize(normal+horizontal*dFdx(grain)+vertical*dFdy(grain));
      `).replace('#include <aomap_fragment>',`#include <aomap_fragment>
        if(clothInfo.w==1.){
          // Dyed twill scatters the broad indoor sources. A polished lobe
          // leaves a white patch at the grazing angles inside a bent thigh.
          float folded=max(0.,-sleeveLift);
          float seam=(1.-smoothstep(.022,.098,abs(p.x+.018)))*smoothstep(.43,.68,p.y/fitHeight);
          float occlusion=folded*seam;
          reflectedLight.indirectSpecular*=.69-.61*occlusion;
          reflectedLight.directSpecular*=.65-.53*occlusion;
          reflectedLight.directDiffuse*=1.-.53*occlusion;
          reflectedLight.indirectDiffuse*=1.-.12*occlusion;
          // Expose the diagonal ridges of the twill under diffuse light.
          float seat=smoothstep(.55,.77,p.y)*(1.-smoothstep(.88,1.02,p.y));
          reflectedLight.indirectDiffuse*=1.+.16*folded*seat;
        }
        if(zone==3.)reflectedLight.directDiffuse*=mix(1.,wearAO,.56);
        reflectedLight.indirectDiffuse*=wearAO;
        reflectedLight.indirectSpecular*=wearAO;`)
  }
  return m
}
