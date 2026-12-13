import {createHash} from 'node:crypto'
import {createAdapter} from './codex-v2.mjs'
const hash=x=>createHash('sha256').update(x).digest('hex')
export function sessions(connect,makePrompt,{limit=3,log=console.info}={}){
  const pool=new Map(),busy=new Set()
  function close(){for(const s of pool.values())s.worker.close();pool.clear()}
  async function run(messages,opts={}){
    const {scope,model,reasoningEffort}=opts
    const ids=[scope?.account,scope?.role,scope?.chat]
    if(ids.some(x=>typeof x!=='string'||!x.trim()))throw Error('Missing isolated scope')
    const key=hash(JSON.stringify(ids))
    if(busy.has(key))throw Error('Session already busy')
    const full=makePrompt(messages)
    const effort=reasoningEffort||process.env.URANUS_CODEX_REASONING_EFFORT||'medium'
    const signature=hash(JSON.stringify([model,effort,scope.revision]))
    const last=messages.at(-1)
    const old=pool.get(key)
    const reuse=!!old&&old.worker.ready()&&old.signature===signature&&
      messages.length===old.count+1&&last.role==='user'&&typeof last.content==='string'&&
      !last.tool_calls&&!last.tool_call_id&&old.digest===hash(makePrompt(messages.slice(0,-1)))
    if(!reuse){
      old?.worker.close();pool.delete(key)
      if(pool.size>=limit){
        const free=[...pool.keys()].find(k=>!busy.has(k))
        if(!free)throw Error('All trial workers busy')
        pool.get(free).worker.close();pool.delete(free)
      }
    }
    const worker=reuse?old.worker:createAdapter(connect,x=>x,{trialDefaults:true,trialPair:true,trialSession:true,log})
    const entry={worker,signature}
    pool.delete(key);pool.set(key,entry);busy.add(key)
    try{
      const prompt=reuse?'Continue the same U conversation under its existing instructions. New message: '+JSON.stringify({role:'user',content:last.content,name:last.name}):full
      const result=await worker.run(prompt,{...opts,continuePair:reuse})
      entry.count=messages.length+1
      entry.digest=hash(makePrompt([...messages,{role:'assistant',content:result}]))
      log('[U session]',JSON.stringify({continued:reuse,sentBytes:Buffer.byteLength(prompt)}))
      return result
    }catch(e){worker.close();pool.delete(key);throw e}
    finally{busy.delete(key)}
  }
  return {run,close}
}
