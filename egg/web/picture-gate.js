export function createPictureGate(fps=60,maxInputSkips=2){
  const interval=1000/fps
  let last=-Infinity,skipped=0
  return (now,pending=false)=>{
    // RAF timestamps round to tenths of a millisecond. Keep the deadline
    // on its original phase so 16.6 / 16.7 ms alternation loses no frames.
    if(now-last<interval-.15)return false
    if(pending&&skipped<maxInputSkips){skipped++;return false}
    skipped=0
    last=now-last>=2*interval-.15?now:last+interval
    return true
  }
}
