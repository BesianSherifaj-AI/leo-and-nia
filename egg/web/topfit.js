// The top bar holds more words than a laptop window has room for on one line, and how many fit
// depends on the language. Before it takes a second line it gives words up one step at a time, the
// least needed first. A step only hides words: the button, its picture, its tooltip and its name for
// a screen reader stay. studio.css holds the rules of each step.
export const fitSteps=['pace','door','phone','keys','stream','model','brand','search']
// Narrower windows have their own arrangement in studio.css, with a second line.
export const fitFrom=1091

// Takes steps until the bar is no longer crowded. Returns how many were needed.
// When all of them together do not help, every word comes back and the bar takes its second line.
export function fitBar(bar,crowded){
  const set=count=>fitSteps.forEach((name,i)=>bar.classList.toggle('fit-'+name,i<count))
  let count=0
  set(0)
  while(crowded()){
    if(count===fitSteps.length){set(0);return 0}
    set(++count)
  }
  return count
}

// Crowded: a part starts below the first one, or the bar is wider than the window.
export function barCrowded(bar){
  const shown=[...bar.children].filter(node=>node.offsetHeight>0),first=shown[0]
  return !!first&&shown.some(node=>node.offsetTop>=first.offsetTop+first.offsetHeight)||bar.scrollWidth>bar.clientWidth+1
}

export function watchBar(bar){
  let asked=false,clockLength=-1
  const run=()=>{asked=false;fitBar(bar,()=>innerWidth>=fitFrom&&barCrowded(bar))}
  const ask=()=>{if(!asked){asked=true;requestAnimationFrame(run)}}
  // The clock, the world speed and the model name change all the time in a place of fixed width.
  // Only a longer or shorter clock can move the bar.
  const moved=({target})=>{
    const part=(target.closest?target:target.parentElement)?.closest('#clock,#pace-status,#mindText')
    if(!part)return true
    if(part.id!=='clock'||part.textContent.length===clockLength)return false
    clockLength=part.textContent.length
    return true
  }
  const size=new ResizeObserver(ask),words=new MutationObserver(changes=>{if(changes.some(moved))ask()})
  size.observe(bar);words.observe(bar,{subtree:true,childList:true,characterData:true})
  ask()
  return ()=>{size.disconnect();words.disconnect()}
}
