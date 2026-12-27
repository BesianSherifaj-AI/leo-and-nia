// Test-only script inserted by the temporary lab server before the app starts.
{
  const errors=window.labErrors=[]
  const original=console.error.bind(console)
  console.error=(...args)=>{errors.push(args.map(String).join(' ').slice(0,250));original(...args)}
  addEventListener('unhandledrejection',e=>errors.push(String(e.reason)))
  addEventListener('error',e=>errors.push(e.message||e.target?.tagName+' failed to load'),true)
}
