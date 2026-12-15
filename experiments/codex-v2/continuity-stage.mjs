import {readFileSync,writeFileSync} from 'node:fs'
function once(s,a,b){
 if(s.split(a).length!==2)throw Error('Unexpected module layout: '+a.slice(0,35))
 return s.replace(a,()=>b)
}
export function upgrade(s){
 s=once(s,'data.window={before:', 'data.window={...predict(archive,fingerprint),before:')
 const start=s.indexOf('export function commitWindow('),end=s.indexOf('// Verify each renderer',start)
 if(start<0||end<start)throw Error('Unknown save hook')
 s=s.slice(0,start)+'export function commitWindow(w,h,a,r){confirm(w,h,a,r,fingerprint)}\n'+s.slice(end)
 s=once(s,"if(bytes>65536||bytes>=Buffer.byteLength(full))blocks.push('tail-size')",`const limit=tailLimit(Buffer.byteLength(full))
  if(bytes>limit)blocks.push('tail-size')
  const detail={limit,save:old.w.save??'no-hook',historyBytes:Buffer.byteLength(JSON.stringify(messages.slice(span.head,span.end))),suffixBytes:Buffer.byteLength(JSON.stringify(messages.slice(span.end)))}`)
 s=once(s,'return blocks.length?{stop:blocks[0],blocks,bytes,memoryChanges}:{prompt,bytes,memoryChanges}',"return {...detail,bytes,memoryChanges,...(blocks.length?{stop:blocks[0],blocks}:{prompt})}")
 return "import {predict,confirm,tailLimit} from './continuity.mjs'\n"+s
}
export function meter(s){
 return once(s,'tailBytes:windowPlan?.bytes,','tailBytes:windowPlan?.bytes,tailLimit:windowPlan?.limit,save:windowPlan?.save,historyBytes:windowPlan?.historyBytes,suffixBytes:windowPlan?.suffixBytes,')
}
if(process.argv[2]==='--continuity-stage'){
 const source=readFileSync(process.argv[3],'utf8')
 const helper=readFileSync('continuity.mjs','utf8')
 const pattern=helper.slice(helper.indexOf('const THINK_PATTERNS'),helper.indexOf('export function predict')).trim()
 for(const part of [pattern,'const MAX_STORED = 2000;', 'const lean = stripThinking(m.content);','session.messages = session.messages.slice(dropped);'])
   if(!source.includes(part))throw Error('Unknown U session normalization')
 for(const [name,fn] of [['window.mjs',upgrade],['sessions.mjs',meter]])writeFileSync(name,fn(readFileSync(name,'utf8')))
}
