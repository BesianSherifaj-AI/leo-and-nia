// The way to the new game screen. Today's page stays the default and runs untouched until he chooses.
// A plain script in the head: with the new screen chosen, this page must not start its game picture.
(()=>{
  const {location,sessionStorage,localStorage,document}=window
  let old=false
  // This window was opened as the old screen on purpose. app.js cleans the address, so remember it.
  try{if(new URLSearchParams(location.search).get('screen')==='old')sessionStorage.setItem('egg-old','1')}catch{}
  try{old=sessionStorage.getItem('egg-old')==='1'}catch{}
  let choice=''
  try{choice=localStorage.getItem('egg-choice')}catch{}
  if(!old&&choice==='stage'){
    window.stop()
    location.replace('/screen.html'+location.hash)
    return
  }
  function add(){
    const dock=document.getElementById('dock')
    if(!dock)return
    const button=document.createElement('button'),style=document.createElement('style')
    button.id='newScreen';button.type='button'
    // Over the picture and out of the flow: nothing of today's page moves for it.
    style.textContent='#newScreen{position:absolute;inset-inline-end:12px;bottom:calc(100% + 12px);z-index:3;height:36px;padding:0 14px;border:0;border-radius:10px;background:#ffc533;color:#17191c;font-weight:600;white-space:nowrap}body.clean #newScreen{display:none}'
    document.head.append(style);dock.append(button)
    let ask=0,say=(node,words,part)=>{if(part)node.setAttribute(part,words);else node.textContent=words}
    function label(){
      say(button,ask?'Sure? Click again':'New screen','')
      say(button,'One game screen for you and your viewers','title')
    }
    label()
    import('/lang.js').then(({msg,localize})=>{
      const known={'Sure? Click again':msg('Sure? Click again'),'New screen':msg('New screen'),'One game screen for you and your viewers':msg('One game screen for you and your viewers')}
      say=(node,words,part)=>localize(node,known[words],part);label()
    }).catch(()=>{})
    button.onclick=()=>{
      // A message he is writing would be lost: ask once more.
      if(document.getElementById('say')?.value&&!ask){ask=setTimeout(()=>{ask=0;label()},3000);return label()}
      try{sessionStorage.removeItem('egg-old')}catch{}
      try{localStorage.setItem('egg-choice','stage')}catch{}
      // No way back in the history: a window with one page may close itself at Save and close,
      // and a stray Back key never shows the viewers the other screen.
      location.replace('/screen.html')
    }
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',add,{once:true})
  else add()
})()
