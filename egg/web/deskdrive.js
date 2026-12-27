// All paths are virtual. Only a chosen handoff creates a copy in another account.
export const leaf=path=>path.split('/').at(-1)
export const parent=path=>path.split('/').slice(0,-1).join('/')
export const find=(p,path)=>p.files.find(f=>f.path===path)
export function pathFor(p,name){
  if(!name.trim())throw Error('Give a file or folder name. Current folder: /'+p.folder+'.')
  const path=name.startsWith('/')?name.slice(1):[p.folder,name].filter(Boolean).join('/')
  if(path.length>140)throw Error('That path has '+path.length+' characters. The limit is 140.')
  if(path.split('/').some(x=>!x.trim()||x.length>56||/^[.]{1,2}$|[\x00-\x1f\\|]/.test(x)))throw Error('Each name between slashes needs 1–56 characters. No . or .. names, backslash, | or control characters.')
  if(parent(path)&&find(p,parent(path))?.type!=='folder')throw Error('Folder /'+parent(path)+' not found.')
  return path
}
export function store(p,path,type,text,at,replace=false){
  const f=find(p,path)
  if(f&&(!replace||type!==f.type||type==='folder'))throw Error('There is already a '+f.type+' named /'+path+'.')
  if(!f&&p.files.length>=128)throw Error('128 files per desktop. Remove a file first.')
  if(typeof text!=='string'||text.length>32000||p.files.reduce((n,x)=>n+(x===f?0:x.text.length),text.length)>240000)throw Error('Limit 32,000 characters per file and 240,000 per desktop.')
  const next={path,type,text,at,version:(f?.version||0)+1}
  if(f)Object.assign(f,next)
  else p.files.push(next)
  return f||next
}
export function move(p,f,path){
  if(!f||find(p,path)||path.startsWith(f.path+'/'))throw Error('Choose an existing item and a free destination outside it.')
  const before=f.path,after=x=>x===before||x?.startsWith(before+'/')?path+x.slice(before.length):x
  if(p.files.some(x=>after(x.path).length>140))throw Error('A nested path would be too long.')
  for(const x of p.files)x.path=after(x.path)
  for(const tab of Object.values(p.tabs))if(tab.path)tab.path=after(tab.path)
  p.folder=after(p.folder)
  if(p.pin)p.pin=after(p.pin)
  if(p.favorites)p.favorites=p.favorites.map(after)
}
export function listing(p,search=''){
  const match=search.toLowerCase()
  return p.files.filter(f=>match?(f.path+'\n'+f.text).toLowerCase().includes(match):parent(f.path)===p.folder)
    .map(f=>({path:f.path,name:match?f.path:leaf(f.path),kind:f.type,version:f.version,
      count:f.type==='folder'?p.files.filter(x=>parent(x.path)===f.path).length:undefined,preview:f.text.slice(0,100)}))
    .sort((a,b)=>(b.kind==='folder')-(a.kind==='folder')||a.name.localeCompare(b.name))
}
export function split(input){
  const m=/^(\S+)\s*([\s\S]*)$/.exec(input.trimStart())
  return [m?.[1].toLowerCase()||'',m?.[2]||'']
}
