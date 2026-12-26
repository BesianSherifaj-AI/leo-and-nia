// Supply the actual viewer with a frozen local snapshot instead of a stream.
export function connect(){return {s:window.snapshot,view:()=>window.snapshot}}
