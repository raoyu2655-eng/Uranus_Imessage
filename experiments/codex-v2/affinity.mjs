import {randomBytes} from 'node:crypto'
import {pathToFileURL} from 'node:url'
import {createAdapter} from './codex-v2.mjs'
const adapterErrors=new Map([
 ['No completed Codex answer','NO_ANSWER'],['Codex timeout','TIMEOUT'],
 ['Codex disconnected','DISCONNECTED'],['Missing turn id','NO_TURN_ID'],
 ['Unexpected Codex tool activity','TOOL_BLOCKED'],['Unexpected Codex server request','SERVER_REQUEST'],
 ['Inconclusive trial','INCONCLUSIVE'],['Too many early events','EVENT_OVERFLOW'],
 ['Expected fresh ephemeral thread','THREAD_INVALID'],['No matching trial thread','THREAD_LOST']
])
function classify(error){
  const info=error?.codexErrorInfo
  const key=typeof info==='string'?info:Object.keys(info??{})[0]
  const known=['contextWindowExceeded','usageLimitExceeded','badRequest','unauthorized','sandboxError','httpConnectionFailed','responseStreamConnectionFailed','responseStreamDisconnected','responseTooManyFailedAttempts','serverOverloaded','internalServerError','cyberPolicy','other']
  const nested=typeof info==='object'?info?.[key]:null
  const http=nested?.httpStatusCode??error?.httpStatusCode
  const out={}
  if(known.includes(key))out.kind=key
  if(Number.isInteger(http)&&http>=400&&http<600)out.http=http
  const message=typeof error?.message==='string'?error.message:''
  for(const [re,hint] of [
    [/usage limit|quota|out of credits|额度/i,'QUOTA'],
    [/rate limit|too many requests|\b429\b/i,'RATE_LIMIT'],
    [/model.{0,100}(not supported|unsupported|not available|does not exist|not found)|unsupported model/i,'MODEL'],
    [/unauthorized|sign in|log in|authentication|\b401\b/i,'AUTH'],
    [/forbidden|permission denied|\b403\b/i,'ACCESS'],
    [/timeout|timed out|超时/i,'TIMEOUT'],[/network|connection|disconnected|websocket/i,'CONNECTION']
  ])if(re.test(message)){out.hint=hint;break}
  return out
}
export function safeFailure(e,status){
  const code=adapterErrors.get(e?.message)??(['ERR_MODULE_NOT_FOUND','ERR_INVALID_MODULE_SPECIFIER','ENOENT','EACCES'].includes(e?.code)?e.code:'FAILED')
  return {...status,code,...classify(e)}
}
export async function probe(connect,report=console.log,status={}){
  status.turnAttempts=0
  status.stage='connect'
  const rpc=await connect()
  try{
    status.stage='account/read'
    const {account}=await rpc.call('account/read',{refreshToken:false},15000)
    if(!account){report('NO_ACCOUNT, 0 model calls');return false}
    status.stage='account/rateLimits/read'
    const {rateLimits}=await rpc.call('account/rateLimits/read',undefined,15000)
    const pct=x=>Number.isFinite(x?.usedPercent)?x.usedPercent:null
    const primary=pct(rateLimits?.primary),secondary=pct(rateLimits?.secondary)
    const blocked=primary>=100||secondary>=100
    report(JSON.stringify({accountPresent:true,primary,secondary,modelCalls:0,gate:blocked?'LIMIT_REACHED':primary===null&&secondary===null?'UNKNOWN':'OK'}))
    return !blocked&&(primary!==null||secondary!==null)
  }finally{rpc.close()}
}
export async function affinity(connect,makePrompt,report=console.log,status={}){
  status.stage="prompt"
  status.turnAttempts=0
  const code=randomBytes(5).toString('hex')
  const book=Array.from({length:220},(_,i)=>'Shelf '+i+', box '+(i%17)+', copies '+(i%5)).join('\n')
  const first=makePrompt([{role:'system',content:'Synthetic test. Remember label '+code+'. Do not use tools.\n'+book},
    {role:'user',content:'Reply only OK1. Do not include the label.'}])
  const follow='Reply only with the exact label from the previous reference. No punctuation or tools.'
  let previous,changed=null,metrics
  async function observe(){
    status.stage='connect'
    const rpc=await connect()
    let thread,turn
    rpc.on('notification',({method,params:p})=>{
      if(!thread||p?.threadId!==thread)return
      const id=p.turnId??p.turn?.id
      if(turn&&id&&turn!==id)return
      if(method==='error'){
        status.lastError=classify(p.error)
        status.retrying=p.willRetry===true
      }
      if(method==='turn/completed'){
        const t=p.turn
        status.terminal=['completed','failed','interrupted'].includes(t?.status)?t.status:'unknown'
        if(t?.error)status.failure=classify(t.error)
      }
      if(method==='thread/tokenUsage/updated'){
        const u=p.tokenUsage?.last
        if(Number.isSafeInteger(u?.inputTokens)&&u.inputTokens>=0)status.input=u.inputTokens
        if(Number.isSafeInteger(u?.cachedInputTokens)&&u.cachedInputTokens>=0)status.cached=u.cachedInputTokens
      }
      if(method==='item/completed'&&p.item?.type==='agentMessage'){
        if(p.item.phase==='commentary')status.commentary=true
        else status.hasText=!!p.item.text?.trim?.()
      }
    })
    const call=rpc.call.bind(rpc)
    rpc.call=async(method,...args)=>{
      status.stage=['thread/start','thread/unsubscribe','turn/start'].includes(method)?method:'rpc'
      if(method==='turn/start'){status.turnAttempts++;turn=undefined}
      const result=await call(method,...args)
      if(method==='turn/start'){status.stage='response';turn=result?.turn?.id}
      if(method==='thread/start'){
        thread=result?.thread?.id
        const id=result?.thread?.sessionId
        changed=previous&&typeof id==='string'&&id.length>0?previous!==id:null
        previous=typeof id==='string'?id:null
      }
      return result
    }
    return rpc
  }
  const worker=createAdapter(observe,x=>x,{trialDefaults:false,trialPair:true,trialSession:true,log:(_,s)=>{metrics=JSON.parse(s)}})
  try{
    for(const phase of ['A','B','B-follow']){
      for(const k of ['lastError','retrying','terminal','failure','input','cached','commentary','hasText'])delete status[k]
      status.phase=phase
      status.stage='prepare'
      const next=phase==='B-follow'
      const answer=await worker.run(next?follow:first,{model:'gpt-6-astra',reasoningEffort:'medium',rotateThread:phase==='B',continuePair:next})
      status.stage='validate'
      const matched=answer===(next?code:'OK1')
      report(JSON.stringify({phase,...metrics,...(phase==='B'?{sessionChanged:changed}:{}),matched}))
      if(!matched||!Number.isSafeInteger(metrics.cached)||!metrics.input||phase==='B'&&!metrics.reused)throw Error('Inconclusive trial')
    }
  }finally{worker.close()}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const status={stage:'import-auth',turnAttempts:0}
  try{
    const {CodexRPC}=await import('./codex-auth.mjs')
    status.stage='import-prompt'
    const {makePrompt}=await import('./prompt.mjs')
    status.stage='exports'
    if(typeof CodexRPC!=='function'||typeof makePrompt!=='function')throw Error()
    status.stage='preflight'
    const probeText=makePrompt([{role:'user',content:'offline probe'}])
    if(typeof probeText!=='string'||!probeText.includes('offline probe'))throw Error()
    if(process.argv[2]==='--check')console.log('PASS offline imports and prompt, 0 model calls')
    else if(process.argv[2]==='--probe'){if(!await probe(()=>new CodexRPC().connect(),console.log,status))process.exitCode=2}
    else if(process.argv[2]==='--live')await affinity(()=>new CodexRPC().connect(),makePrompt,console.log,status)
    else throw Error()
  }catch(e){
    console.error('实验中止，未自动补发。',JSON.stringify(safeFailure(e,status)))
    process.exitCode=1
  }
}
