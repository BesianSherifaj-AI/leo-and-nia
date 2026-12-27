// Coordinates are in metres. Keep the running bond and sawn boards aligned
// across instances and across the two detail levels. Use gradients at distance.
export function reliefFor(name,k){
  if(name==='brick'||name==='bond')return 1
  if(name==='earth'&&['leaves','moss','grass','gravel'].includes(k.name))return k.name==='leaves'?13:k.name==='gravel'?15:14
  if(k.name==='bamboo'&&name==='wood')return 16
  if(name==='wood'){
    if(/plank|deck|floor/.test(k.name))return 2
    if(k.name==='parquet')return 3
    if(['door','gate','fence'].includes(k.form)||k.name==='door')return 4
    return 5
  }
  if(name==='cloth')return 11
  if(k.material==='hammered bronze')return 12
  if(name==='metal'||name==='trim')return 6
  if(k.family==='roof'&&k.form==='cube')return 7
  if(k.name==='cobblestone'||k.family==='floor')return 8
  if(k.family==='plaster'||k.family==='concrete')return 9
  if(name==='stone'||name==='earth')return 10
  return 0
}

export const reliefHeader=`
uniform float blockProfile;
float blockNoise(vec2 p){
  vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
  p3+=dot(p3,p3.yzx+33.33);
  return fract((p3.x+p3.y)*p3.z);
}
`

// The joint is recessed, with a sloping arris on each side. Fade subpixel
// edges into the average mortar coverage rather than letting them shimmer.
export const reliefShading=`
  if(blockProfile>0.){
    vec3 face=abs(localNormal);
    bool side=face.x>max(face.z,face.y), top=face.y>max(face.x,face.z);
    vec2 st=side?vSurfacePos.zy:top?vSurfacePos.xz:vSurfacePos.xy;
    vec2 width=max(vec2(.0001),abs(dFdx(st))+abs(dFdy(st)));
    if(blockProfile==1.||blockProfile==7.||blockProfile==8.){
      bool brick=blockProfile==1.,roof=blockProfile==7.;
      vec2 module=brick?vec2(.25,top?.125:.08333333):roof?vec2(.205,.154):vec2(.25,.25);
      vec2 rough=surfaceSlope.xy*.0015+vec2(sin(st.y*117.),sin(st.x*161.))*.00045;
      vec2 grid=(st+rough)/module;
      grid.x+=mod(floor(grid.y),2.)*.5;
      vec2 cell=floor(grid);
      float shade=blockNoise(cell);
      vec2 p=fract(grid)-.5,edge=(.5-abs(p))*module;
      float band=brick?.004:roof?.002:.003;
      float fade=1.-smoothstep(.18,.68,max(width.x/module.x,width.y/module.y));
      vec2 mask=smoothstep(vec2(band)-width*.55,vec2(band)+width*.55,edge);
      float stone=mix(brick?.88:.95,mask.x*mask.y,fade);
      vec2 slope=sign(p)*smoothstep(vec2(band-.001),vec2(band+.001),edge)*
        (1.-smoothstep(vec2(band+.001),vec2(band+.005)+width*.45,edge));
      surfaceSlope+=(side?vec3(0.,slope.y,slope.x):top?vec3(slope.x,0.,slope.y):vec3(slope,0.))*.64*fade;
      vec3 original=diffuseColor.rgb;
      vec3 joint=brick?vec3(.39,.335,.266)*clamp(.85+surfaceSlope.z,.54,1.1):original*.32;
      diffuseColor.rgb=mix(joint,original*(1.+(shade-.5)*.41*fade),stone);
      surfaceAO*=.77+.23*stone;
      surfaceRough*=1.06;
    }else if(blockProfile>=2.&&blockProfile<=5.){
      if(blockProfile==4.){st=st.yx;width=width.yx;}
      float pitch=blockProfile==3.?.08:.125;
      float row=floor(st.y/pitch);
      float offset=blockNoise(vec2(row,1.))*(blockProfile==3.?.32:1.7);
      vec2 board=vec2((st.x+offset)/(blockProfile==3.?.32:1.7),st.y/pitch);
      float grain=blockNoise(floor(board));
      if(blockProfile<5.){
        vec2 d=(.5-abs(fract(board)-.5))*vec2(blockProfile==3.?.32:1.7,pitch);
        vec2 seam=smoothstep(vec2(.00035),vec2(.0024)+.5*width,d);
        float shade=mix(1.,seam.x*seam.y,1.-smoothstep(.003,.018,max(width.x,width.y)));
        diffuseColor.rgb*=(.85+.26*grain)*(.37+.63*shade);
        surfaceAO*=.8+.2*shade;
      }
      float g=st.y+.0013*sin(st.x*15.+st.y*18.)+.004*sin(st.x*4.+st.y*15.);
      diffuseColor.rgb*=1.+(.042*sin(1240.*g)+.043*sin(623.*g))*(1.-smoothstep(.0006,.003,width.y));
    }else if(blockProfile==6.){
      float mark=sin(st.y*4200.+sin(st.x*9.))*(1.-smoothstep(.0002,.0015,width.y));
      surfaceRough*=.94+.14*mark;
      diffuseColor.rgb*=1.+.045*mark;
    }else if(blockProfile==11.){
      vec2 thread=sin(st*vec2(2470.,2160.));
      diffuseColor.rgb*=1.+.077*thread.x*thread.y*(1.-smoothstep(.0005,.003,max(width.x,width.y)));
    }else if(blockProfile==12.){
      vec2 dent=sin(st*153.+sin(st.yx*224.));
      surfaceSlope+=vec3(dent.x,dent.y,dent.x)*.16;
      surfaceRough*=1.23+.18*dent.y;
    }else if(blockProfile==16.){
      float strip=floor(st.x*36.),x=fract(st.x*36.)-.5;
      float seed=blockNoise(vec2(strip,7.));
      float node=abs(fract(st.y*3.2+seed)-.5);
      float fade=1.-smoothstep(.002,.016,width.x);
      float edge=smoothstep(.419,.505,abs(x)),knot=1.-smoothstep(.003,.018,node);
      float fibre=sin(st.x*2400.+sin(st.y*22.))*(1.-smoothstep(.0004,.002,width.x));
      diffuseColor.rgb*=1.+((seed-.5)*.31-edge*.35-knot*.14+fibre*.08)*fade;
      surfaceSlope+=(side?vec3(0.,knot,x):vec3(x,knot,0.))*.31*fade;
    }else if(blockProfile>=13.&&blockProfile<=15.){
      bool foliage=blockProfile==13.,gravel=blockProfile==15.;
      float pitch=foliage?.043:gravel?.023:.012;
      float fade=1.-smoothstep(.13,.65,max(width.x,width.y)/pitch);
      // Stagger two layers so the leaf tips can cross the cell boundary.
      float light=.68;
      vec2 detail=vec2(0.);
      for(int l=0;l<2;l++){
        vec2 uv=(l==0?st:mat2(.802,.597,-.597,.802)*st*1.17)/pitch;
        uv+=.14*sin(uv.yx*.93)+.115*sin(uv.yx*.57+uv*.35);
        float seed=blockNoise(floor(uv));
        vec2 p=fract(uv)-.5+.125*(vec2(seed,fract(seed*43.))-.5);
        vec2 axis=vec2(cos(6.28*seed),sin(6.28*seed));
        vec2 q=vec2(dot(p,axis),dot(p,vec2(axis.y,-axis.x)));
        float dist=gravel?length(q*vec2(2.12,2.59)):length(q*vec2(2.07,3.35))+.53*abs(q.x*q.y);
        float cover=(1.-smoothstep(.75,1.,dist))*(1.-smoothstep(.417,.5,max(abs(fract(uv).x-.5),abs(fract(uv).y-.5))));
        float vein=foliage?.12*(1.-smoothstep(.006,.031,abs(q.y))):0.;
        light=mix(light,.93+.53*seed-.19*dist+vein,cover);
        detail=mix(detail,p,cover);
      }
      diffuseColor.rgb*=mix(1.,light,fade);
      surfaceSlope+=(side?vec3(0.,detail.y,detail.x):top?vec3(detail.x,0.,detail.y):vec3(detail,0.))*.83*fade;
    }else if(blockProfile>=9.){
      float stone=sin(5.7*st.x+sin(5.*st.y))*sin(st.y*8.1+st.x*2.4);
      diffuseColor.rgb*=1.+stone*(blockProfile==9.?.039:.098);
    }
  }
`
