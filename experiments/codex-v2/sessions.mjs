import {context,project,changes,stamp} from './dynamic.mjs'
import {layout,signatureOf,reasonFor} from './history.mjs'
import {createHash} from 'node:crypto'
import {createAdapter} from './codex-v2.mjs'
const hash=x=>createHash('sha256').update(x).digest('hex')
export function sessions(connect,makePrompt,{limit=3,log=console.info,trialDefaults=true}={}){
  const pool=new Map(),busy=new Set()
  function close(){
    for(const s of pool.values()){s.controller.abort();s.worker.close()}
    pool.clear()
  }
  async function run(messages,opts={}){
    const {model,reasoningEffort}=opts
    const source=context(messages)
    const scope=source?.scope??opts.scope
    const ids=[scope?.account,scope?.role,scope?.chat]
    if(ids.some(x=>typeof x!=='string'||!x.trim()))throw Error('Missing isolated scope')
    const key=hash(JSON.stringify(ids))
    if(busy.has(key))throw Error('Session already busy')
    const full=makePrompt(messages)
    const effort=reasoningEffort||process.env.URANUS_CODEX_REASONING_EFFORT||'medium'
    const signature=hash(JSON.stringify([model,effort,scope.revision]))
    const span=layout(messages)
    const last=span?.last
    const old=pool.get(key)
    const view=project(messages,span,source?.data)
    const patch=changes(old?.dynamic,view.state)
    let reason=!old?'new-scope':!old.worker.ready()?'expired':old.signature!==signature?'settings-changed':
      reasonFor(old.expected,signatureOf(view.messages,span))
    if(reason==='append'&&!patch)reason='dynamic-replaced'
    const reuse=reason==='append'
    if(!reuse){
      old?.worker.close();pool.delete(key)
      if(pool.size>=limit){
        const free=[...pool.keys()].find(k=>!busy.has(k))
        if(!free)throw Error('All trial workers busy')
        pool.get(free).worker.close();pool.delete(free)
      }
    }
    const worker=reuse?old.worker:createAdapter(connect,x=>x,{trialDefaults,trialPair:true,trialSession:true,log})
    const controller=new AbortController()
    const entry={worker,signature,controller}
    pool.delete(key);pool.set(key,entry);busy.add(key)
    try{
      const update=reuse&&Object.keys(patch).length?'Apply the following U updates at their original system slots. Replace the reminder clock and append only the provided memory data. Preserve all other instructions. '+JSON.stringify(patch)+'\n':''
      const prompt=reuse?update+'Continue the same U conversation under its existing instructions. New message: '+JSON.stringify({role:'user',content:last.content,name:last.name}):full
      const result=await worker.run(prompt,{...opts,signal:opts.signal?AbortSignal.any([controller.signal,opts.signal]):controller.signal,continuePair:reuse})
      if(controller.signal.aborted){worker.close();throw Object.assign(Error("Session reset"),{aborted:true})}
      entry.expected=signatureOf(view.messages,span,result)
      entry.dynamic=stamp(view.state)
      log('[U session]',JSON.stringify({continued:reuse,reason,updates:reuse?Object.keys(patch):[],sentBytes:Buffer.byteLength(prompt)}))
      return result
    }catch(e){worker.close();pool.delete(key);throw e}
    finally{busy.delete(key)}
  }
  return {run,close}
}
