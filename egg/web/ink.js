// How a line looks on paper. One file for the boards, the frames, the album and the
// picture that a resident gets to see, so everybody looks at the same drawing.
const seed=(a,b)=>{let q=(Math.round(a*4096)*73856093^Math.round(b*4096)*19349663)>>>0;return ()=>((q=(Math.imul(q,1664525)+1013904223)>>>0)/4294967296)}
// X and Y turn board places (0 to 1) into pixels, `k` is pixels per metre.
export function ink(c,line,X,Y,k,paper='#ffffff',least=1){
  const [a,b,x,y,color,width,style]=line,x0=X(a),y0=Y(b),x1=X(x),y1=Y(y),w=Math.max(least,width*4*k)
  const draw=(col,wide)=>{c.strokeStyle=col;c.lineWidth=wide;c.beginPath();c.moveTo(x0,y0);c.lineTo(x1,y1);c.stroke()}
  if(!style||style==='marker')return draw(color,w)
  if(style==='eraser')return draw(paper,w)
  const long=Math.hypot(x1-x0,y1-y0),r=seed(a+x*3,b+y*7)
  if(style==='neon'){
    c.save();c.globalAlpha=.16;draw(color,w*3.1);c.globalAlpha=.3;draw(color,w*2);c.globalAlpha=1;draw(color,w);c.globalAlpha=.75;draw('#ffffff',w*.36);c.restore();return
  }
  c.save()
  if(style==='chalk'){
    c.globalAlpha=.5;draw(color,w*.82)
    c.globalAlpha=.62;c.fillStyle=color
    for(let i=0,n=Math.min(260,4+long*w*.05);i<n;i++){const t=r(),o=(r()-.5)*w*1.18,q=.5+r()*Math.max(1,w*.09);c.fillRect(x0+(x1-x0)*t-(y1-y0)/(long||1)*o,y0+(y1-y0)*t+(x1-x0)/(long||1)*o,q,q)}
    c.fillStyle=paper;c.globalAlpha=.42
    for(let i=0,n=Math.min(160,2+long*w*.022);i<n;i++){const t=r(),o=(r()-.5)*w*.9,q=.6+r()*Math.max(1,w*.07);c.fillRect(x0+(x1-x0)*t-(y1-y0)/(long||1)*o,y0+(y1-y0)*t+(x1-x0)/(long||1)*o,q,q)}
  }else{
    // Spray: a soft cloud of dots, denser in the middle.
    c.fillStyle=color;c.globalAlpha=.13;c.lineCap='round';draw(color,w*1.25);c.globalAlpha=.55
    for(let i=0,n=Math.min(420,10+(long+w)*w*.06);i<n;i++){const t=r(),g=r()*6.2832,d=Math.pow(r(),.75)*w*1.15,q=.5+r()*Math.max(.8,w*.05);c.beginPath();c.arc(x0+(x1-x0)*t+Math.cos(g)*d,y0+(y1-y0)*t+Math.sin(g)*d,q,0,6.2832);c.fill()}
  }
  c.restore()
}
// The whole board, 4 by 2 metres.
export function paintBoard(canvas,lines,from=0){
  const c=canvas.getContext('2d'),w=canvas.width,h=canvas.height
  if(!from){c.fillStyle='#fff';c.fillRect(0,0,w,h)}
  c.lineCap='round'
  for(let i=from;i<lines.length;i++)ink(c,lines[i],x=>x*w,y=>y*h,w/4)
}
// A framed piece: only the used part of the board, in the middle of the sheet.
export function paintPiece(canvas,lines,paper='#fffdf6'){
  const c=canvas.getContext('2d'),w=canvas.width,h=canvas.height
  c.fillStyle=paper;c.fillRect(0,0,w,h);c.lineCap='round'
  let x0=1,x1=0,y0=1,y1=0
  for(const l of lines){if(l[6]==='eraser')continue;x0=Math.min(x0,l[0],l[2]);x1=Math.max(x1,l[0],l[2]);y0=Math.min(y0,l[1],l[3]);y1=Math.max(y1,l[1],l[3])}
  if(x1<=x0||y1<=y0)return
  const k=Math.min(w*.86/((x1-x0)*4),h*.84/((y1-y0)*2)),X=x=>w/2+(x-(x0+x1)/2)*4*k,Y=y=>h/2+(y-(y0+y1)/2)*2*k
  for(const l of lines)ink(c,l,X,Y,k,paper,1.4)
}
