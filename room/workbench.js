// Feedback policy shared by training and real hands. Weights are selected in
// training/fit.mjs and training/loop.mjs. No drawing vertices or timing track.
const bound=(x,l,h)=>Math.max(l,Math.min(h,x));
export function beginWork(){
  return {samples:0, frames:0, cells:null, pressed:false, trace:[], loss:0};
}
export function guide(w,pattern,state,hand,pressure,depth,focus,origin){
  // Two recurrent units evolve only with felt surface contact.
  if(pattern&&!state.cells)state.cells=pattern.slice(4,6);
  if(pressure>0){
    state.samples++;
    state.loss=0;
    if(pattern && state.samples>1){
      const [x,y]=state.cells, [a,b,c,d]=pattern;
      state.cells=[bound(x+a*x+b*y,-.15,.15),bound(y+c*x+d*y,-.15,.15)];
    }
    state.pressed=true;
  } else if(state.pressed)state.loss++;
  const [p,q]=state.cells||[0,0];
  const [u,v]=pattern?.length>6?[p*pattern[6]+q*pattern[7],q*pattern[8]]:[p,q];
  state.offset=[u,v];
  const h=origin||w[2];
  let x=w[7]+u, y=h+v;
  if(focus){
    // Regress hand position from the visual residual of the patch under attention.
    x=focus[0]+w[10];
    y=focus[1]+w[11];
  }
  const z=depth-w[3]+w[8]*(hand.y-h)+w[12]*(hand.pitch-w[4]);
  const r=w[5]/60, delta=(v,t,rate)=>v+bound(t-v,-rate,rate);
  const max=state.pressed&&focus?w[13]/60:r;
  return {side:'right', x:delta(hand.x,x,max),y:delta(hand.y,y,max),z:delta(hand.z,z,r),
          pitch:delta(hand.pitch,w[4],w[6]/60),yaw:delta(hand.yaw,w[14],w[6]/60),
          roll:delta(hand.roll,w[9],w[6]/60)};
}



// Translation and heading feedback. Learned gains act on sensory errors,
// not a route, elapsed time or an actor's absolute position.
export function steer(w,x,z,yaw,speed){
  const norm=Math.hypot(x,z);
  const k=Math.min(1,speed/(norm||1));
  const u=w[0]*x*k+w[1]*z*k, v=w[2]*x*k+w[3]*z*k;
  const g=Math.min(1,speed/(Math.hypot(u,v)||1));
  return [u*g,v*g,bound(w[4]*yaw,-2.4/60,2.4/60)];
}
