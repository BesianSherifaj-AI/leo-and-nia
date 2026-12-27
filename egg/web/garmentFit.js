// The same model-space anchors drive both sides independently. Bind distances
// are in metres, so a tall resident and a short one share the same fabric.
export const garmentFit=`
vec3 anchor(int row,int i){
  return texelFetch(wearMotion,ivec2(3+i,row),0).xyz;
}
float tuck(float x){
  float q=x*x;
  return (1.-1.45*q)*exp(-q);
}
float slope(float x){
  return x*(2.9*x*x-4.9)*exp(-x*x);
}
vec3 shortSleeve(vec3 p,int row,float raised,vec4 uv,inout vec3 surface){
  int i=position.x>-.016?3:8;
  vec3 shoulder=anchor(row,i),upper=anchor(row,i+1)-shoulder;
  vec3 axis=normalize(upper);
  float size=step(.91,fitHeight);
  // Let the panel turn with the shoulder first. Feeding the changing
  // radial basis through the armpit at full strength flips the grain.
  float reach=smoothstep(.02,.99,raised);
  // The longitudinal yarn direction runs from the cuff to the yoke.
  // Rotate the sleeve around its circumference, not through the biceps.
  vec3 alongX=normalize(cross(vec3(0.,0.,1.),axis)+vec3(.00001,0.,0.));
  vec3 facing=normalize(cross(axis,alongX));
  vec3 radial=normalize(uv.x*alongX+uv.y*facing);
  float dist=uv.w*.225;
  float h=dist-(.0055+.001*size)*reach;
  float u=dist+.026*uv.y-.015*uv.x*sign(position.x+.016);
  float l1=(u-.044)/.023,l2=(u-.089)/.016;
  float gather=.0035*tuck(l1)-.0026*tuck(l2);
  float slopeY=.152*slope(l1)-.161*slope(l2);
  float radius=.045+.006*size+.013*(1.-smoothstep(.006,.168,dist));
  // The biceps and triceps need more room front-to-back than laterally.
  radius+=.0045*uv.y*uv.y*smoothstep(.06,.13,dist);
  radius+=gather*reach;
  if(trim.y==13.)radius+=.0017;
  vec3 turned=shoulder+h*axis+radius*radial;
  vec3 regular=p-shoulder;
  vec3 offset=regular-axis*dot(regular,axis);
  float steady=smoothstep(-.005,.105,dist);
  float line=.0014*uv.x*sign(position.x+.016)+.0013*uv.y;
  vec3 setIn=p+offset*(radius/max(.002,length(offset))-1.)*steady*.92;
  setIn-=axis*(.004+line)*steady;
  turned-=axis*(.004+line)*smoothstep(.059,.13,dist);
  vec3 q=mix(setIn,turned,reach);
  vec3 at=q-shoulder;
  vec3 crossArm=at-axis*dot(axis,at);
  float width=max(.001,length(crossArm));
  // Keep the edge circular when the skinned elbow folds across the chest.
  float rim=smoothstep(.052,.106,dist);
  q+=crossArm*(max(radius-.001,width)-width)*rim/width;
  float slide=(.010+.004*size)*smoothstep(.049,.133,dist);
  q-=axis*slide;
  // Softly indent the outside of the armhole under the turned facing.
  float edge=smoothstep(.057,.112,dist);
  q-=crossArm*edge*(1.-reach)*.31*max(0.,width-radius)/width;
  vec3 n=normalize(radial-axis*slopeY*reach);
  vec3 cuffNormal=offset/max(.001,length(offset));
  surface=normalize(mix(surface,normalMatrix*cuffNormal,
      .62*steady*uv.z*(1.-reach)));
  surface=normalize(mix(surface,normalMatrix*n,reach*uv.z*.92));
  // Suppress the second bulge at the sleeve head. The shoulder and
  // upper arm must read as a continuous slope down to the turned edge.
  float crown=smoothstep(-.070,.035,dist)*(1.-smoothstep(.065,.155,dist));
  float side=sign(position.x+.015);
  q.x-=side*crown*(1.-reach)*.003*smoothstep(.14,.24,abs(q.x+.018));
  return mix(p,q,uv.z);
}
// Ease the change of slope between the outer yoke and the set-in sleeve.
vec3 yoke(vec3 p,float reach,int row,inout vec3 surface){
  float large=step(.910,fitHeight);
  float signX=sign(position.x+.015);
  vec3 sh=anchor(row,signX>0.?3:8);
  vec3 local=p-sh;
  float height=-local.y;
  float slope=max(0.,1.-height/.116);
  float cap=.042+.117*height-.040*slope*slope;
  cap+=.005*exp(-pow(abs(height-.018)/.046,2.));
  cap+=.014*(1.-large)*(1.-smoothstep(-.025,.098,height));
  float dx=local.x*signX;
  float depth=local.z;
  float rounded=cap-.44*depth*depth/.066;
  float side=smoothstep(.105,.167,abs(position.x+.015));
  float span=smoothstep(-.080,-.032,height)*(1.-smoothstep(.069,.123,height));
  float boundary=smoothstep(-.036,-.003,dx-rounded)*(1.-smoothstep(.036,.076,abs(depth)));
  float high=smoothstep(.335,.392,(position.y-fitHeight)*.938/fitHeight);
  float weight=span*side*boundary*(1.-reach)*high*large;
  weight*=smoothstep(-.042,-.005,height);
  p.x+=signX*clamp(rounded-dx,-.032,.019)*weight;
  vec3 normalAtSeam=normalize(vec3(signX,.119+.76*slope,13.3*depth));
  surface=normalize(mix(surface,normalMatrix*normalAtSeam,.24*weight));
  return p;
}
// As the arm clears the head, tension runs diagonally from the armhole
// to the ribs. Measure below the moving shoulder to avoid stretching a
// small patch of bind-space cloth all the way up the side of the body.
vec3 pullSide(vec3 p,int row,float reach,inout vec3 surface){
  float side=sign(position.x+.016);
  vec3 shoulder=anchor(row,side>0.?3:8);
  float h=shoulder.y-p.y;
  if(h<-.064||h>.418)return p;
  float sidePanel=smoothstep(.044,.142,abs(position.x+.016));
  float top=smoothstep(-.064,.045,h)*(1.-smoothstep(.28,.418,h));
  float pull=top*sidePanel*smoothstep(.42,.97,reach);
  float line=h-.155+1.25*(p.x-shoulder.x)*side+.26*(p.z-shoulder.z);
  float f=(line+.034)/.037;
  float g=(line-.040)/.031;
  float crease=.007*tuck(f)-.005*tuck(g);
  float grad=.217*slope(f)-.176*slope(g);
  float waist=.014*exp(-pow(abs(h-.13)/.088,2.));
  float lateral=1.-smoothstep(.025,.112,abs(p.z-shoulder.z));
  // Let rear bias lines reach the shoulder blades and continue down to
  // the opposite side of the waist as the back takes up the tension.
  float blade=smoothstep(.019,.077,abs(position.x+.015));
  float bias=h-.206+1.36*side*(p.x-shoulder.x);
  float drag=.0052*tuck((bias+.058)/.030)-.0059*tuck(bias/.033);
  p.z+=top*blade*sign(p.z-shoulder.z)*drag*reach*(1.-lateral);
  p.x+=side*pull*(crease*lateral-waist);
  p.z+=sign(p.z-shoulder.z)*pull*crease*(1.-.66*lateral);
  vec3 tilt=vec3(-side,.97,-.28)*grad*pull;
  surface=normalize(surface+normalMatrix*tilt);
  wearAO*=1.-pull*(.20*exp(-g*g)+.12*exp(-f*f));
  return p;
}
vec3 fitSleeve(vec3 p,int row,float raised,float sleeve,inout vec3 surface){
  int i=position.x>-.016?3:8;
  vec3 shoulder=anchor(row,i),upper=anchor(row,i+1)-shoulder;
  float armLength=max(.001,length(upper));
  vec3 axis=upper/armLength;
  float along=dot(p-shoulder,axis);
  vec3 radius=p-shoulder-along*axis;
  float r=max(.001,length(radius));
  float small=1.-step(.91,fitHeight);
  // The sleeve slides towards the shoulder. Let the raised arm take up
  // slack at the underarm in two oblique folds, leaving the cuff round.
  float cap=smoothstep(-.027,.023,along)*(1.-smoothstep(.091,.147,along));
  float front=radius.z/r;
  float line=along+.031*front-.19*radius.x*sign(position.x+.017);
  float drape=.25*slope((line-.041)/.020)-.176*slope((line-.080)/.017)
    +.187*slope((line-.099)/.016);
  vec3 normalAtFold=normalize(radius/r-drape*axis);
  float gather=.005*tuck((line-.041)/.020)-.003*tuck((line-.080)/.017)
    +.003*tuck((line-.099)/.016);
  float width=.061-.008*small+.005*(1.-smoothstep(.04,.15,along));
  float target=mix(r,width,.50*cap)+cap*gather;
  target=min(width+.006,target);
  float lift=(.0073-.001*small)*smoothstep(-.031,.090,along);
  lift*=1.-smoothstep(armLength+.028,armLength+.19,along);
  vec3 delta=radius*((target-r)/r)*smoothstep(-.041,.039,along)-axis*lift;
  float upperPanel=smoothstep(fitHeight+.136,fitHeight+.232,position.y);
  float turn=raised*sleeve*upperPanel;
  float light=smoothstep(-.065,.043,along)*(1.-smoothstep(.197,.281,along));
  surface=normalize(mix(surface,normalMatrix*normalAtFold,turn*.80*light));
  return p+delta*turn;
}
vec3 fitShorts(vec3 p,int row,float squat){
  int i=position.x>-.019?0:5;
  vec3 leg=anchor(row,i+1)-anchor(row,i);
  float edge=1.-smoothstep(.015,.093,position.y-fitHeight*.64);
  return p+normalize(leg)*edge*squat*.015;
}
vec3 fitKnee(vec3 p,int row,inout vec3 surface){
  float small=1.-step(.91,fitHeight);
  float h=position.y-mix(.499,.465,small);
  // Taut weft fans out from the fly while the inside of the leg folds.
  if(h>.144&&h<.43){
    float tension=-sleeveLift*smoothstep(.14,.23,h)*(1.-smoothstep(.34,.425,h));
    float front=smoothstep(.019,.080,position.z);
    float dx=abs(position.x+.018);
    float line=h-.342+.40*dx+.34*dx*dx;
    float pleats=.006*tuck(line/.022)-.004*tuck((line+.063-.24*dx)/.026);
    p.z+=tension*front*pleats;
    wearAO*=1.-tension*front*.16*exp(-pow(abs(line+.063-.24*dx)/.018,2.));
  }
  if(abs(h)>.196)return p;
  float signX=sign(position.x+.019);
  int i=signX>0.?0:5;
  vec3 knee=anchor(row,i+1);
  vec3 thigh=normalize(anchor(row,i)-knee);
  vec3 calf=normalize(anchor(row,i+2)-knee);
  float bend=dot(thigh,calf);
  float hinge=smoothstep(-.998,-.62,bend)*(1.-smoothstep(.113,.196,abs(h)));
  if(hinge<.001)return p;
  // Turn the outer cloth along an arc over the kneecap. Linear skinning
  // alone pinches the inside and stretches the front into a faceted bulb.
  vec3 across=normalize(cross(calf,thigh));
  vec3 forward=-normalize(thigh+calf);
  vec3 up=normalize(thigh-calf);
  float halfBend=.5*acos(clamp(-bend,-.9999,.9999));
  float centerX=mix(.085,.070,small)-.087*h;
  float centerZ=mix(.019,.025,small)-.085*abs(h);
  float x=position.x+.018-signX*(centerX+.018);
  float depth=position.z-centerZ;
  float angle=atan(x,depth*.95);
  float lateral=sin(angle);
  float front=cos(angle);
  float radius=mix(.060,.055,small);
  // Each column of warp travels a different distance around the hinge.
  // At the side seam the arc is much shorter than over the kneecap.
  float path=radius*mix(.15,1.,smoothstep(-.2,.94,front));
  float arc=clamp(h/path,-halfBend,halfBend);
  float spare=max(0.,abs(h)-path*halfBend);
  vec3 line=knee+spare*(h>0.?thigh:calf);
  vec3 face=forward*cos(arc)+up*sin(arc);
  float f1=(h+.091+x*.37)/.023,f2=(h+.034-x*.46)/.020,f3=(h-.048+x*.31)/.022;
  float f4=(h-.098-x*.29)/.025;
  float crease=.0055*tuck(f1)-.005*tuck(f2)+.005*tuck(f3)-.004*tuck(f4);
  float rearSlope=.386*slope(f1)-.378*slope(f2)+.365*slope(f3)-.222*slope(f4);
  float behind=1.-smoothstep(-.14,.76,front);
  sleeveLift=-max(hinge,-sleeveLift);
  float shade=(.38*exp(-f2*f2)+.27*exp(-f4*f4)+.16*exp(-f1*f1));
  wearAO*=1.-hinge*behind*shade;
  float width=radius-.006+.049*max(0.,h)+behind*crease*.52;
  vec3 over=line+across*(width*lateral)+face*((radius+.002)*front);
  // Behind the hinge retain the skinned compressions. Shape the loose
  // cloth at the sides, without ever folding the outer face back on itself.
  vec3 radial=normalize(across*lateral+forward*front);
  vec3 contact=normalize(across*lateral+face*front-up*(rearSlope*behind));
  surface=normalize(mix(surface,normalMatrix*contact,hinge*(.79+.065*smoothstep(-.8,.03,front))));
  p+=behind*hinge*crease*radial*.88;
  vec3 result=mix(p,over,hinge*smoothstep(-.41,.41,front)*.95);
  // Fold a small reserve of warp into the inside of the articulated knee.
  float bunch=.0035*tuck((h-.057+.42*x*signX)/.019)-.004*tuck((h+.054-.34*x*signX)/.021);
  // Do not let a fold peak project past the straight outside seam.
  vec3 raised=result+hinge*behind*bunch*radial;
  float limit=radius+.003+.05*max(0.,h);
  float excess=dot(raised-line,across)*signX-limit;
  return raised-across*hinge*signX*max(0.,excess)*.86;
}
// In a stride the leading knee and trailing shin carry opposite sides of
// the skirt. Fit along the warp, so the peaks at the hip continue down to
// the same points on the hem. Ease off the flare over the last few cm.
vec3 stridePanel(float angle,float down,float side,out vec3 tangent){
  float u=sin(angle),v=cos(angle);
  float t=clamp(down/(fitHeight*.482),0.,1.1);
  float tip=max(0.,min(t,.98)-.69);
  float fall=1.09*(min(t,.98)-1.72*tip*tip);
  // Spread the same allowance across both legs as the knees cross.
  float lead=side*side;
  float leading=.220-.018*lead, trailing=-.108+.037*lead, heel=-.12;
  float load=mix(smoothstep(-.95,.45,-u),smoothstep(-.95,.45,u),.5+.5*side);
  float front=smoothstep(-.64,.69,v);
  float carry=mix(trailing*(1.-.76*load),leading*(.15+.91*load),front);
  // The advancing thigh loads only its own vertical span. Let the
  // unsupported centre hang back towards the body between footfalls.
  float toward=fall*(.85+.15*abs(v));
  float valley=1.-smoothstep(.04,.59,abs(u));
  float ease=front*smoothstep(.24,.91,t);
  float gather=ease*(.027*valley+.004*(1.-lead));
  float lengthwise=(t-.38)*(2.7*side*v+.84);
  float flute=.017*sin(9.*angle+lengthwise)+.011*cos(14.*angle-.5*lengthwise+.42);
  flute+=.006*cos(6.*angle-.84+t);
  float relief=flute*smoothstep(.05,.79,t)*(1.-.38*front*load);
  float fan=angle+.28*side*t;
  relief+=.012*sin(fan*7.+1.1)*smoothstep(.09,.68,t)*pow(abs(u),3.);
  float width=mix(.176,.236+.009*(1.-lead),smoothstep(.02,1.,t))+.011*sin(3.14*t);
  // On the bias between supports, gravity pulls material inward and
  // lets alternate flutes hang loose. They fan out from the hip.
  float flank=smoothstep(.45,.98,abs(u));
  float phase=angle*12.+3.3*t*u*side-.41*cos(3.*angle);
  float ripples=.013*cos(phase)+.0035*sin(phase*2.+.55);
  float pleated=flank*smoothstep(.04,.93,t);
  float x=u*(width+relief+pleated*(ripples-.008));
  float z=v*(.135+.018*fall+relief)+carry*toward-gather;
  // The free back flutes accept the slack released by the front knee.
  float slack=1.-lead;
  z-=(.009+.032*slack*(1.-front))*slack*smoothstep(.32,.92,t);
  z+=pleated*side*.013*sin(phase-.5);
  // The rear calf leaves the knee on a slant. Carry the cloth clear
  // of the calf before turning the hem down, even at the longest step.
  float trail=(1.-front)*(1.-load);
  z+=.26*heel*trail*smoothstep(.14,.91,t);
  // Roll through the front bend so the last course falls vertically.
  z-=.032*smoothstep(.72,1.02,t)*load*front;
  z+=.015*trail*smoothstep(.72,1.02,t);
  float lift=front*(.001+.023*load)*t*t;
  lift+=pleated*(.006*sin(phase+.58)-.011);
  lift+=.017*(1.-front)*(1.-load)*t*t;
  float y=-down+lift+.007*sin(5.*angle+.39)*t+.31*relief-.24*gather;
  y+=.007*trail*smoothstep(.65,1.,t)+.01*sin(3.*angle+.56)*t;
  // The along-grain slope only needs the long fall and the turn.
  // Sample the cross-grain folds once more, instead of re-evaluating
  // every harmonic a third time to advance 3 mm towards the hem.
  float slope=1.09*(1.-3.44*tip);
  tangent=vec3(.057*u*(1.-t),-fitHeight*.482,
    (.025*v+carry*(.86+.14*abs(v)))*slope-.036*trail);
  return vec3(x,y,z);
}
// The radial normal of a capsule is undefined on its axis. During
// loading, spread the reversal over a finite distance. Once the seat
// carries the skirt, use the original radius and the full drape again.
vec3 slideOver(vec3 p,vec3 a,vec3 b,float radius,float soft){
  vec3 gap=p-closestOnLimb(p,a,b);
  float d=max(.0001,length(gap));
  return p+gap*max(0.,radius-d)/max(d,soft);
}
vec3 fitSkirt(vec3 p,int row,vec4 pose,vec4 motion,vec3 pressed,inout vec3 surface){
  vec3 l=anchor(row,0),r=anchor(row,5);
  vec3 a=anchor(row,1),b=anchor(row,6);
  vec3 hip=(l+r)*.5,knee=(a+b)*.5;
  float down=fitHeight-position.y;
  float t=clamp(down/(fitHeight*.467),0.,1.08);
  vec2 ring=normalize(vec2(position.x+.021,(position.z-.004)*1.41));
  float angle=atan(ring.x,ring.y);
  float wave=(.0035*sin(angle*7.+t*2.)+.003*cos(angle*11.-t))*t;
  vec4 gait=texelFetch(wearMotion,ivec2(0,row+64),0);
  float lap=max(pose.x,pose.y)*smoothstep(.039,.128,down)
    *smoothstep(.111,.314,knee.z-hip.z);
  float bend=max(pose.x,pose.y);
  // The lower panel needs contact through the entire bend, right
  // up to the point where lap takes its full weight. The belt does not.
  float transfer=gait.z*(1.-smoothstep(.55,1.,bend)*(1.-smoothstep(.126,.132,down)));
  if(lap<.999){
    // In a stride the front leg carries that side of the skirt forward.
    // The other half continues to hang from the hip instead of following it.
    float leg=smoothstep(-.41,.41,ring.x);
    vec3 lift=mix(b-r,a-l,leg);
    float forward=smoothstep(-.2,.72,ring.y);
    p.z+=t*(.038*max(0.,lift.z)*forward+.012*sin(angle*3.+motion.z)*pose.w);
    float stride=gait.x;
    if(stride>0.){
      // The knee carries the front fold out first as the fabric opens.
      float pickup=stride+.63*stride*(1.-stride)*forward;
      float weight=pickup*smoothstep(.036,.141,down);
      // As the first knee rises, carry the material below the kneecap
      // along with it instead of leaving a notch at the front hem.
      float lip=smoothstep(.78,.98,t)*smoothstep(.17,.75,ring.y);
      float freeEdge=lip*(1.-stride)*smoothstep(0.,.155,stride);
      float lifted=max(0.,p.y-hip.y+down-.020);
      p.y-=freeEdge*lifted*.68;
      p.z+=.023*freeEdge;
      // Absorb the pelvis bounce above the loose hem.
      float settle=smoothstep(.11,.39,down);
      vec3 root=hip;
      root.y=mix(hip.y,fitHeight-.034,settle*.94);
      vec3 warp,unused;
      vec3 panel=stridePanel(angle,down,gait.y,warp);
      vec3 weft=stridePanel(angle+.009,down,gait.y,unused)-panel;
      vec3 outside=normalize(cross(warp,weft));
      panel.x+=motion.x*trim.x;
      panel.z+=motion.y*trim.x+gait.w*.055*ring.y*settle;
      panel.y+=gait.w*.022*settle;
      p=mix(p,root+panel,weight);
      float released=pickup*smoothstep(.027,.086,down);
      surface=normalize(mix(surface,normalMatrix*outside,released));
      // A horizontal crease just below the waist is pressed open here.
      // Its standing occlusion must release along with the displaced ridge.
      wearAO=mix(wearAO,1.,.91*stride*smoothstep(.025,.071,down));
      sleeveLift=-released;
    }
    float travelling=max(max(gait.x,transfer),smoothstep(0.,.4,gait.w));
    // The approved rest and loaded shapes keep their original contact.
    // Blend just the interval in which cloth crosses the knee centre.
    vec3 rested=p;
    if(travelling<1.){
      float supportLoad=texelFetch(wearMotion,ivec2(6,row+64),0).x;
      float soft=.069*gait.z*(1.-max(pose.x,smoothstep(.425,.54,supportLoad)));
      soft=max(soft,.068*smoothstep(0.,.09,gait.x));
      rested=slideOver(rested,l,a,.097,soft);
      rested=slideOver(rested,r,b,.097,soft);
      rested=slideOver(rested,a,anchor(row,2),.077,soft);
      rested=slideOver(rested,b,anchor(row,7),.077,soft);
    }
    if(travelling>0.){
      if(transfer>0.){
        // The front must travel around the bending thighs, not interpolate
        // through them on the straight chord between hanging and seated.
        vec2 axis=normalize(knee.yz-hip.yz);
        vec2 frontNormal=vec2(axis.y,-axis.x);
        float cover=smoothstep(-.66,.25,ring.y);
        float kneeWidth=.5*abs(a.x-b.x);
        float along=clamp(t*1.08,0.,1.);
        float width=mix(abs(l.x-r.x)*.5,kneeWidth,along);
        vec3 swing=mix(hip,knee,along);
        float frontArc=.137-.025*along;
        float span=(width+.107+.015*t+wave)*ring.x;
        float cap=1.-smoothstep(.018,.126,abs(span)-width);
        swing.x+=span;
        swing.yz+=frontNormal*mix(-.105,frontArc*(.48+.52*cap),cover);
        float edge=smoothstep(.80,1.05,t);
        swing.y-=.076*smoothstep(.84,1.05,t);
        swing.y+=.034*edge*(1.-cover);
        swing.z-=.055*edge*(1.-cover);
        swing.z+=.046*cover*smoothstep(.71,.98,t);
        float wrap=gait.z*smoothstep(.028,.136,down);
        p=mix(p,swing,wrap);
      }
      // Bias contact to the exterior panel. A radial projection through the
      // centre of a capsule reverses direction in a single frame.
      vec3 outward=normalize(vec3(ring.x*.68,.10,ring.y));
      for(int i=0;i<=5;i+=5){
        vec3 thigh=anchor(row,i),joint=anchor(row,i+1);
        vec3 foot=anchor(row,i+2);
        vec3 d=p-closestOnLimb(p,thigh,joint);
        float fade=smoothstep(.034,.14,down);
        p+=outward*max(0.,.097-length(d))*fade;
        d=p-closestOnLimb(p,joint,foot);
        p+=outward*max(0.,.077-length(d))*fade;
      }
      if(gait.w>.001||transfer>0.){
        // Slide over a lifting patella. Derive a smooth front support from
        // the run of the thigh and carry it down to the free edge.
        vec4 support=texelFetch(wearMotion,ivec2(5,row+64),0);
        float wrap=gait.z*smoothstep(.024,.118,down)*smoothstep(.03,.5,ring.y);
        if(gait.w>.001){
          // During a run the knee lifts the fabric before it carries it
          // forward. Turn around the leading thigh and drape past its tip.
          float sprint=smoothstep(.0,.53,gait.w)*smoothstep(.028,.108,down);
          float across=smoothstep(-.57,.57,ring.x);
          vec2 reach=mix(support.zw,support.xy,across);
          float lead=max(support.x,support.z);
          float high=min(support.y,support.w);
          float lift=smoothstep(.087,.351,lead);
          float leadSide=smoothstep(-.228,.228,support.x-support.z);
          float lane=1.-abs(across-leadSide);
          float influence=.10+.90*smoothstep(.065,.73,lane);
          vec2 steer=mix(reach,vec2(lead,high),.74);
          vec2 axis=normalize(vec2(-max(.046,steer.y),max(0.,steer.x)));
          vec2 over=vec2(axis.y,-axis.x);
          float curve=smoothstep(.66,1.02,t);
          float lengthwise=.400*min(1.,t*1.24);
          vec2 bearing=hip.yz+axis*lengthwise+over*(.112-.013*t);
          // Stay below the belt as the knee rises. The last rows turn
          // down over the knee instead of continuing the line of the shin.
          float topLine=hip.y-.008-.027*t;
          bearing.x=min(bearing.x,topLine);
          bearing.y+=.042*curve-.122*smoothstep(.84,1.04,t);
          bearing.x-=.151*curve;
          bearing.x+=.009*sin(angle*7.+.4)*t;
          bearing.y+=.013*sin(11.*angle+1.5*t)*t;
          bearing.y+=.010*cos(6.*angle+t)*t;
          float front=smoothstep(.045,.54,ring.y);
          p.z+=.019*sprint*smoothstep(.27,.88,t)*(1.-smoothstep(-.82,.0,ring.y));
          p.yz=mix(p.yz,bearing,front*sprint*lift*influence);
          // Round the fabric over the actual leading knee. The delayed
          // support alone can trail a rapidly rising knee by a few cm.
          vec3 leading=mix(b,a,leadSide);
          float patella=1.-smoothstep(.046,.12,abs(p.x-leading.x));
          vec2 normal=normalize(mix(over,axis,smoothstep(.68,.93,t)));
          // Turn the weave with the thigh. Keep the transverse flutes
          // from the walking panel on either side of the loaded knee.
          vec3 turnNormal=normalize(vec3(ring.x+.28*sin(11.*angle+1.5*t),normal));
          surface=normalize(mix(surface,normalMatrix*turnNormal,.72*front*sprint*lift*influence));
          float depth=.090-dot(p.yz-leading.yz,normal);
          p.yz+=normal*max(0.,depth)*patella*front*sprint*lift*smoothstep(.48,.72,t);
        }
        if(wrap>0.)for(int j=0;j<2;j++){
          vec2 rise=j==0?support.xy:support.zw;
          vec3 start=j==0?l:r;
          vec3 joint=j==0?a:b;
          float reach=clamp((start.y-p.y+.084)/max(.104,rise.y),0.,1.);
          float width=abs(p.x-mix(start.x,joint.x,reach));
          float plane=start.z+.103+max(0.,rise.x)*reach;
          plane-=.046*smoothstep(.015,.122,width);
          float press=smoothstep(.109,.222,rise.x)*(1.-smoothstep(.076,.20,width));
          p.z+=wrap*press*max(0.,plane-p.z);
        }
      }
    }
    p=mix(rested,p,travelling);
    // On the first step the knee can run ahead of the opening front.
    // Keep the whole cap on the outside while the standing creases open.
    if((gait.w>.001||(gait.x>0.&&gait.x<1.))&&ring.y>0.){
      float turn=smoothstep(.0,.035,gait.x)*(1.-smoothstep(.54,1.,gait.x));
      // In a sprint either knee can overtake the delayed support as
      // the legs exchange. Test both actual caps throughout the run.
      turn=max(turn,smoothstep(.001,.5,gait.w));
      float panel=turn*smoothstep(.0,.40,ring.y)*smoothstep(.42,.73,t);
      for(int j=0;j<2;j++){
        vec3 joint=j==0?a:b;
        vec2 gap=p.xy-joint.xy;
        float load=1.-smoothstep(.054,.118,length(gap));
        float front=joint.z+.092-4.7*dot(gap,gap)-.28*max(0.,gap.y);
        p.z+=panel*load*max(0.,front-p.z);
      }
    }
    // When kneeling, the turn rests on the floor just beyond the knee.
    // The calf exits under the hem, never through the back panel.
    float kneel=1.-smoothstep(.065,.154,knee.y);
    float edge=smoothstep(.57,.98,t);
    p.y=mix(p.y,max(.005,.144*(1.-edge)+.013+.006*sin(angle*8.)),kneel*edge);
    float back=1.-smoothstep(-.78,-.07,ring.y);
    p.z+=kneel*edge*(.071-.043*back);
    p.y+=kneel*smoothstep(.67,.94,t)*back*.032;
  }
  if(lap<.001)return p;
  // Follow each thigh slope up to the patella, turn over a round edge,
  // then let the last section hang down. The centre sags between supports.
  float outer=abs(ring.x);
  float across=sign(ring.x)*pow(outer,.90);
  float top=smoothstep(-.40,.44,ring.y);
  float edge=smoothstep(.72,.965,t);
  float stepT=.044+1.23*t;
  // Ease into the supported turn rather than stopping the warp at the knee.
  float turn=max(0.,.30-abs(1.-stepT));
  stepT=min(1.,stepT)-turn*turn/1.2;
  float centre=1.-smoothstep(.0,.66,outer);
  float advance=stepT*mix(.53,1.,top);
  advance-=pose.y*centre*top*.032*t*t;
  float width=.5*mix(abs(l.x-r.x),abs(a.x-b.x),advance);
  vec3 rest=mix(hip,knee,advance);
  rest.x+=across*(width+.105-.012*pose.y+wave);
  float leg=smoothstep(-.43,.43,ring.x);
  float plane=mix(mix(r.y,l.y,leg),mix(b.y,a.y,leg),advance);
  float dx=abs(rest.x-mix(hip.x,knee.x,advance))-width;
  float bridge=1.-smoothstep(.0,.095+pose.y*.097,max(0.,-dx));
  float outside=smoothstep(.026,.123,dx);
  float firm=step(.910,fitHeight);
  float support=mix(.108,.086,smoothstep(.21,.95,advance));
  support+=firm*(.012+.008*pose.y)*smoothstep(.34,.78,advance);
  support-=.013*(1.-smoothstep(.05,.45,abs(ring.x)))*motion.w;
  float sag=(1.-bridge)*(.017+.041*pose.y)*smoothstep(.18,.78,advance);
  sag+=pose.y*centre*(.028-.028*edge)*smoothstep(.14,.61,t);
  float face=mix(.083,.076,pose.y)+.004*cos(angle*5.);
  float drop=.113*smoothstep(.814,1.024,t)+.086*max(0.,t-1.);
  drop+=.004*t*t*sin(6.*angle+.2)+.003*t*t*cos(11.*angle);
  float folds=(.004*tuck((t-.58-.15*ring.x)/.059)-.003*tuck((t-.48+.126*ring.x)/.057))*top;
  rest.z+=mix(-.068,.061,top)*(1.-stepT)+top*face*edge;
  rest.z-=outside*.047*edge;
  rest.y=plane+mix(-.098,support,top)-sag-outside*.073*top+wave;
  rest.y+=folds-top*drop+.019*edge*outer;
  rest.y+=.014*edge*top*centre;
  rest.y+=outside*.006*edge;
  rest.y+=pose.y*(1.-top)*(.032+.013*smoothstep(.10,.63,outer))*t;
  rest.y-=.018*centre*t*pose.y*(1.-top);
  rest.z-=pose.y*centre*.015*t*t;
  float bias=.009*tuck((t-.31-.19*outer)/.065)-.007*tuck((t-.45-.21*outer)/.071);
  rest.y+=bias*top*(.46+.54*pose.y);
  rest.x+=pose.y*across*.007*edge;
  // Draped floral cloth has two support ridges and a slight catenary
  // through the unsupported span rather than a flat, rigid apron.
  float hang=sin(12.*angle+1.7*t);
  rest.z+=.007*hang*edge*top;
  // The side flutes turn in under gravity instead of making two sharp tabs.
  float foldIn=smoothstep(.63,.97,outer)*edge;
  rest.x-=across*outside*.010*edge;
  rest.x+=across*foldIn*(.003-.012*pose.y);
  rest.y+=foldIn*(.009+.005*pose.y);
  rest.z-=foldIn*(.023+.010*pose.y);
  rest.z+=.010*sin(14.*angle+.75*t)*edge*top;
  // Loose fabric hangs below the supported front over the kneecap.
  float curtain=smoothstep(.81,1.02,t)*top;
  rest.z+=curtain*(.013+.011*cos(9.*angle+.28));
  rest.y-=curtain*(.017+.006*cos(9.*angle+.90));
  rest.y+=curtain*.017*centre*pose.y;
  // Fabric between the separated knees falls back towards the shins.
  // On the outside, continue the hem around each corner without a point.
  float hollow=1.-smoothstep(.025,.75,outer);
  rest.z-=pose.y*hollow*top*smoothstep(.42,.95,t)*.074;
  rest.y-=pose.y*hollow*top*smoothstep(.46,.88,t)*.022;
  rest.y-=.043*edge*(1.-top);
  rest.y-=curtain*(.008+.032*pose.y)*smoothstep(.18,.72,outer);
  float corner=smoothstep(.72,.96,outer)*edge;
  rest.y+=corner*.014;
  rest.z-=corner*.017;
  float gather=.010*tuck((t-.52-.165*outer)/.069)-.009*tuck((t-.35-.18*outer)/.078);
  rest.y+=gather*top*pose.y;
  rest.z+=curtain*.009*sin(17.*angle-t);
  rest.y+=.003*hang*edge*top;
  rest.z+=edge*top*(.006*sin(10.*angle+.7)+.007*tuck(ring.x/.29));
  float benchWeight=motion.w*(1.-smoothstep(.11,.29,knee.y-hip.y));
  for(int k=1;k<=3;k+=2){
    vec3 wristPos=texelFetch(wearMotion,ivec2(k,row+64),0).xyz;
    vec3 fingerPos=texelFetch(wearMotion,ivec2(k+1,row+64),0).xyz;
    vec3 hand=closestOnLimb(rest,wristPos,fingerPos);
    vec3 span=closestOnLimb(rest,wristPos,mix(wristPos,fingerPos,1.55));
    float palm=1.-smoothstep(.047,.112,distance(rest.xz,span.xz));
    rest.y-=benchWeight*palm*clamp(rest.y-hand.y+.051,0.,.070);
    float wrist=distance(rest.xz,wristPos.xz);
    rest.y-=benchWeight*(1.-smoothstep(.018,.076,wrist))*.009;
    // During a crouch, the forearms pass outside the textile. Draw the
    // loose side closer to the leg before the wrist can enter the panel.
    float outerHand=1.-smoothstep(.025,.125,distance(rest.yz,hand.yz));
    float gap=max(0.,abs(rest.x-hip.x)-abs(hand.x-hip.x)+.057);
    rest.x-=pose.y*outerHand*sign(rest.x-hip.x)*min(.078,gap);
  }
  // Project after relaxing the woven panel. Relaxing the turn after
  // contact instead shortens it straight through the knees.
  rest+=pressed*mix(.83,.65,pose.y);
  // Below the turn, let a few unsupported flutes continue down under
  // gravity. These are measured along the circumference, not the camera.
  float pleats=sin(angle*13.+.4)+.33*cos(angle*19.-1.6);
  float fall=smoothstep(.866,1.06,t)*top;
  rest.z+=fall*(.013*pleats-.021*pose.y*centre);
  rest.y-=fall*(.002*pleats+.022*pose.y);
  rest.y-=fall*pose.y*centre*.011;
  float spanWeight=pose.y*hollow*smoothstep(.18,.74,t);
  // In a deep bend only the knees are supported. The two layers below
  // them sag together, with the rear hem lower than the forward edge.
  rest.y-=spanWeight*(.035*top+.007*(1.-top));
  // Keep the rear fold against the seat, away from the far hanging layer.
  rest.y+=edge*pose.y*(1.-top)*(.022+.015*centre);
  rest.z+=spanWeight*top*edge*.027;
  rest.y-=pose.y*(1.-top)*edge*(.016+.010*cos(7.*angle+.34));
  rest.z-=pose.y*(1.-top)*.019*sin(9.*angle+.5*t)*edge;
  rest.y+=top*edge*(.006*cos(5.*angle+.75)-.003*sin(9.*angle+.24));
  wearAO*=1.-.26*spanWeight*top;
  wearAO*=1.-.22*fall*(.5-.35*pleats);
  float seat=hip.y-.093;
  float bench=motion.w*(1.-smoothstep(.05,.239,rest.z-hip.z));
  rest.y+=bench*max(0.,seat-rest.y);
  // Maintain clearance at the two kneecaps even when one leg is higher.
  rest=clearLimb(rest,a,mix(a,l,.29),.080);
  rest=clearLimb(rest,b,mix(b,r,.29),.080);
  // Use the posed bearing normal from thigh through to the hanging edge.
  // A transformed standing normal would still light the horizontal lap as
  // though it were vertical.
  float aroundKnee=smoothstep(.744,.935,t);
  float ripple=fall*(.37*cos(13.*angle+.4)-.21*sin(19.*angle-1.6))
     +(.15*cos(12.*angle+1.7*t)+.18*cos(14.*angle+.75*t)
      +.17*cos(17.*angle-t))*aroundKnee;
  float pull=.14*slope((t-.31-.19*outer)/.065)-.107*slope((t-.45-.21*outer)/.071);
  vec3 draped=normalize(vec3(across*outside-ripple-1.16*across*hollow*pose.y,
      mix(-1.,1.-aroundKnee,top),top*(.24+aroundKnee*.78-pull)));
  // Read the rear folds as vertical gathers even when the supporting
  // thigh is almost horizontal. A downward normal darkens the whole seat.
  float backFold=pose.y*(1.-top)*smoothstep(.14,.64,t);
  vec3 rear=normalize(vec3(.53*across+.17*sin(9.*angle+.5*t),-.34,-1.));
  draped=normalize(mix(draped,rear,.74*backFold));
  surface=normalize(mix(surface,normalMatrix*draped,.80*lap));
  // Keep the supported turn out of the kneecap until the seated
  // panel has taken the load. The two settled shapes remain unchanged.
  vec3 fitted=mix(p,rest,lap);
  float turnIn=4.*lap*(1.-lap)*smoothstep(.14,.32,down);
  fitted.z+=.063*turnIn*top;
  return fitted;
}`
