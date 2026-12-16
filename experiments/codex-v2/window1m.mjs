import {randomBytes} from 'node:crypto'
import {createInterface} from 'node:readline/promises'
import {pathToFileURL} from 'node:url'
import {createAdapter} from './codex-v2.mjs'
import {probe,safeFailure} from './affinity.mjs'
import {errorKind} from './failure.mjs'
const model='gpt-6.3-astra',requested=1000000,effort='low'
const numeric=n=>Number.isSafeInteger(n)&&n>=0?n:null
async function attempt(connect,status){
 const phase='short',answer='CHECK_'+randomBytes(5).toString('hex')
 const prompt='Do not call tools. Copy only the following single string exactly, without quotes or formatting:\n'+answer
 let metrics,window=null,compacted=false
 Object.assign(status,{phase,stage:'connect',turnAttempts:0})
 async function open(){
  const rpc=await connect()
  const call=rpc.call.bind(rpc)
  let thread,turn
  rpc.on('notification',({method,params:p})=>{
    if(!thread||p?.threadId!==thread)return
    const id=p.turnId??p.turn?.id
    if(turn&&id&&id!==turn)return
    if(method==='thread/compacted'||p.item?.type==='contextCompaction')compacted=true
    if(method==='thread/tokenUsage/updated')window=numeric(p.tokenUsage?.modelContextWindow)
    if(method==='error')status.lastError=errorKind(p.error)
    if(method==='turn/completed'&&p.turn?.error)status.failure=errorKind(p.turn.error)
  })
  rpc.call=async(method,p,timeout)=>{
   if(method==='thread/start'){
     status.stage=method
     const result=await call(method,{...p,config:{...p.config,model_context_window:requested}},timeout)
     if(result?.model!==model){status.modelMismatch=true;throw Error('Inconclusive trial')}
     thread=result.thread?.id
     return result
   }
   if(method!=='turn/start'||status.turnAttempts)throw Error('Inconclusive trial')
   status.stage=method;status.turnAttempts++
   const result=await call(method,p,timeout)
   status.stage='response';turn=result?.turn?.id
   return result
  }
  return rpc
 }
 const worker=createAdapter(open,x=>x,{trialDefaults:true,trialSession:true,trialPair:true,log:(_,s)=>{metrics=JSON.parse(s)}})
 try{
  const result=await worker.run(prompt,{model,reasoningEffort:effort})
  const matched=result===answer
  const {input,cached,elapsedMs}=metrics
  const observed=window===950000&&matched&&!compacted&&input>0&&input<=window
  return {phase,model,effort,requested,modelContextWindow:window,input,cached,elapsedMs,matched,compacted,
    outcome:observed?'REPORTED_ONLY':'INCONCLUSIVE'}
 }finally{worker.close()}
}
export async function run(connect,ask,report=console.log,status={}){
 status.stage='preflight'
 if(!await probe(connect,report,status))return false
 if(!await ask('仅一次 6.3 Astra 轻度短请求，消耗 Codex 额度，不发送长文。输入 yes 继续 '))return false
 const short=await attempt(connect,status)
 report(JSON.stringify(short))
 return short.outcome==='REPORTED_ONLY'
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const status={stage:'import',turnAttempts:0}
 try{
   const {CodexRPC}=await import('./codex-auth.mjs')
   if(typeof CodexRPC!=='function')throw Error()
   const connect=()=>new CodexRPC().connect()
   if(process.argv[2]==='--check')console.log('PASS isolated imports, 0 model calls')
   else if(process.argv[2]==='--probe'){
     if(!await probe(connect,console.log,status))process.exitCode=2
   }else if(process.argv[2]==='--live'&&process.stdin.isTTY){
     const ask=async text=>{
       const rl=createInterface({input:process.stdin,output:process.stdout})
       try{return (await rl.question(text)).trim()==='yes'}finally{rl.close()}
     }
     if(!await run(connect,ask,console.log,status))console.log('已停止，不再提交请求。')
   }else throw Error()
 }catch(e){console.error('停止，未自动补发。',JSON.stringify(safeFailure(e,status)));process.exitCode=1}
}
