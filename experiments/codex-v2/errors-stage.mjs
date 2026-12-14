import {readFileSync,writeFileSync} from 'node:fs'
function once(src,a,b){
 if(src.split(a).length!==2)throw Error('Unexpected installed V2 code at '+a.slice(0,34))
 return src.replace(a,()=>b)
}
export function instrumentSessions(s){
 s=once(s,'  async function run(messages,opts={}){',`  async function run(messages,opts={}){
    const trace={stage:'prepare',attempts:0}
    const start=Date.now()
    try{return await execute(messages,opts,trace)}
    catch(error){
      if(!error?.aborted)log('[U error]',JSON.stringify({...trace,elapsedMs:Date.now()-start,...describeFailure(error)}))
      throw error
    }
  }
  async function execute(messages,opts,trace){`)
 s=once(s,'    const full=makePrompt(messages)',"    trace.stage='prompt'\n    const full=makePrompt(messages)\n    trace.stage='window'")
 s=once(s,'      const result=await worker.run(prompt,{...opts,',`      trace.stage='adapter'
      trace.continued=reuse
      trace.reason=reason
      trace.bytes=Buffer.byteLength(prompt)
      const result=await worker.run(prompt,{...opts,trace,`)
 s=once(s,'      entry.expected=signatureOf',"      trace.stage='finalize'\n      entry.expected=signatureOf")
 return "import {describeFailure} from './failure.mjs'\n"+s
}
export function instrumentAdapter(s){
 s=once(s,'rotateThread=false}={}', 'rotateThread=false,trace={}}={}')
 s=once(s,"      const item=p.item",`      if(method==='error'){
        trace.lastError=errorKind(p.error)
        trace.retrying=p.willRetry===true
      }
      const item=p.item`)
 s=once(s,"        if(p.turn.status!=='completed'||!last.trim())",`        trace.terminal=['completed','failed','interrupted'].includes(p.turn?.status)?p.turn.status:'unknown'
        trace.hasText=!!last.trim()
        if(p.turn?.error)trace.failure=errorKind(p.turn.error)
        if(p.turn?.status!=='completed'||!last.trim())`)
 for(const [a,v] of [['if(!reused)rpc=','connect'],['const started=await','thread/start'],['const startedTurn=await','turn/start'],['turnId=startedTurn','response']]){
   s=once(s,a,"trace.stage='"+v+"'\n      "+(v==='turn/start'?'trace.attempts++\n      ':'')+a)
 }
 return "import {errorKind} from './failure.mjs'\n"+s
}
export function instrumentHook(s){
 return once(s,"      throw Error('Codex V2 会话未完成，请检查账号、模型或切回原版。')",
 `      const category=uFailureCategory(error).code
      console.warn('[U catch]',JSON.stringify({code:category}))
      throw Error('Codex V2 未完成（'+category+'），请查看 U error 日志。')`).replace(/^/,"import {describeFailure as uFailureCategory} from './codex-session/failure.mjs'\n")
}
if(process.argv[2]==='--stage'){
 for(const [f,fn] of [['codex-session/sessions.mjs',instrumentSessions],['codex-session/codex-v2.mjs',instrumentAdapter],['llm.js',instrumentHook]]){
   writeFileSync(f,fn(readFileSync(f,'utf8')))
 }
}
