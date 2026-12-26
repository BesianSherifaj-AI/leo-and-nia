// Centre lines of an original single-line alphabet. Each pair gives x and y
// in tenths of a cap. Spaces lift the pen. Descenders end below the baseline.
const alphabet={
  A:'084088 2565',B:'080010405161632404 24647577683808',C:'7170402011030617285877',
  D:'0800306172775808',E:'70000868 0434',F:'700008 0454',G:'71704020110306172858777444',
  H:'0008 7078 0474',I:'0040 2028 0848',J:'106066471806',K:'0008 700558',L:'000868',
  M:'0800458088',N:'08007870',O:'4020110306172858677673716040',P:'08004061725304',
  Q:'4020110306172858677673716040 4579',R:'08004061725304 3468',S:'716020010213546576572808',
  T:'0080 4048',U:'00061728586770',V:'003870',W:'0018345870',X:'0068 6008',Y:'003470 3438',
  Z:'00700878',
  a:'54532314061738555358',b:'0008 051433536567481807',c:'5343231406173857',d:'54532314061738565058',
  e:'05455333231406173857',f:'18122040 0333',g:'535634170614233354 5358594a2a19',h:'0008 0514335458',
  i:'1318 1011',j:'2328190a 2021',k:'0008 530648',l:'101728',m:'0308 0514233438 3544536468',
  n:'0308 0514335458',o:'33231406173857655333',p:'030a 0414335356381706',q:'5353231406173856545a',
  r:'0308 05143343',s:'534313041536472808',t:'10172847 0333',u:'03061738565358',
  v:'032853',w:'0318354863',x:'0358 5308',y:'032753 53290a',z:'03530858',
  0:'30201103061738575653514030',1:'022028 0848',2:'0210305162530868',3:'0120405153244566573807',
  4:'48400666',5:'600004345566573808',6:'5110030617385755442405',7:'006018',8:'242301104051532414061738575524',
  9:'5708 575351201102142454', '.':'1718',',':'171809','!':'1015 1718','?':'01104051522425 2728',
  '-':'0454','/':'0860',':':'1314 1718',"'":'1012','+':'0353 2026','&':'665728071443421120010358',
  '(':'3012031629',')':'0012231609','=':'0353 0656','#':'2028 4048 0363 0666'
}
export function lettering(text,x,y,size,by){
  if(!text||text.length>64||!(size>0&&size<=80))throw Error('Text needs 1–64 characters and a cap height up to 80.')
  let hash=9
  for(const ch of by)hash=(Math.imul(hash,31)+ch.charCodeAt(0))>>>0
  const slant=((hash%19)-6)*.016,aspect=.83+((hash>>3)%9)*.036
  const out=[],unit=size/8
  for(const ch of text.normalize('NFC')){
    if(ch===' '){x+=size*.45;continue}
    const glyph=Object.hasOwn(alphabet,ch)&&alphabet[ch]
    if(!glyph)throw Error('No pen lettering for '+ch+'. Use a path for that character.')
    let last=0
    for(const word of glyph.split(' ')){
      const line=[]
      for(let i=0;i<word.length;i+=2){
        const a=Number(word[i]),b=parseInt(word[i+1],16)
        last=Math.max(last,a)
        line.push([x+(aspect*a+slant*(8-b))*unit,y+(b-8)*unit])
      }
      // Soften joins by cutting a small corner. The motor follows these points too.
      const soften=(p,q)=>p.map((v,i)=>.81*v+.19*q[i])
      out.push(line.flatMap((p,i)=>i===0||i===line.length-1?[p]:[soften(p,line[i-1]),soften(p,line[i+1])]))
    }
    x+=(last*aspect+2.3)*unit
  }
  if(!out.length)throw Error('Text was blank.')
  return out
}
