// Model-space tape measurements. The two arms have different shoulder
// heights. Leave each facing square to its own upper arm, not the floor.
// Left and right finished lengths, then extension and hem height in mm.
const lengths={
  tee:[[210,203,25,1230],[182,175,9,1129]],
  'knit-top':[[175,168,10,1252],[151,145,5,1155]],
  'training-shirt':[[209,201,26,1232],[181,174,10,1131]],
  'summer-dress':[[218,210,25,1223],[190,182,9,1122]]
}
export function sleeveTape(g,nia){
  return g?.style==='short'?lengths[g.id]?.[nia?1:0]:undefined
}

export const hangingFit=`
uniform vec4 sleeveTape;
// Set the allowance before skinning. The upper arm can twist at rest
// without changing the shoulder and elbow endpoints.
vec3 hangSleeve(float panel){
  float t=position.y-sleeveTape.w;
  float w=(1.-smoothstep(.006,.172,t))*smoothstep(.80,.999,panel);
  if(cuffFit)w*=smoothstep(.025,.105,drape2.w*.225);
  float side=sign(position.x+.015);
  bool large=fitHeight>.91;
  float centre=large?.200:.157;
  if(side<0.)centre+=large?.027:.024;
  vec2 d=normalize(vec2(position.x*side-centre,position.z+.012));
  float u=d.x,v=d.y,c=u*u-v*v,s=2.*u*v;
  // Four smooth harmonics fitted to the measured air around each cuff.
  // The knit binding needs extra room on the inside of the arm.
  vec4 a=vec4(1.,u,v,c),b=vec4(s,u*c-v*s,v*c+u*s,c*c-s*s);
  float mm;
  if(large){
    if(design==15.)mm=dot(a,vec4(.8,-3.6,-2.4,-2.8))+dot(b,vec4(-2.1,2.,.1,-1.9));
    else if(sleeveTape.x<.19)mm=dot(a,vec4(6.8,-7.9,-3.8,-3.4))+dot(b,vec4(-2.,5.2,.2,-2.8));
    else mm=dot(a,vec4(1.6,-4.6,-2.4,-3.1))+dot(b,vec4(-2.4,3.,.2,-2.2));
  }else{
    if(design==15.)mm=dot(a,vec4(.3,3.,-2.9,-2.))+dot(b,vec4(2.5,-.3,-1.2,.2));
    else if(sleeveTape.x<.16)mm=dot(a,vec4(5.9,.8,-2.8,-3.7))+dot(b,vec4(2.4,.6,-1.2,.3));
    else mm=dot(a,vec4(1.,1.8,-2.7,-2.4))+dot(b,vec4(2.3,.1,-1.4,.3));
  }
  float allowance=.001*mm*(1.-smoothstep(.01,.105,t));
  return w*vec3(side*u*allowance,-sleeveTape.z-.003*u,v*allowance);
}

// Round the very end of the crew facing in a deep crouch. Limit this
// relief to the free edge so the fitted sleeve head does not move.
vec3 turnCuff(vec3 p,int row,float squat){
  int i=position.x>-.016?3:8;
  vec3 shoulder=anchor(row,i),axis=normalize(anchor(row,i+1)-shoulder);
  vec3 local=p-shoulder;
  float h=dot(local,axis);
  vec3 radial=local-h*axis;
  vec3 dir=radial/max(.001,length(radial));
  float edge=drape2.w*.225;
  float lip=smoothstep(.114,.183,edge)*squat*drape2.z;
  float inside=1.-smoothstep(-.96,-.15,dir.x*sign(position.x+.015));
  return p-lip*(dir*(.006+.003*inside)+axis*(.003+.010*inside));
}
`
