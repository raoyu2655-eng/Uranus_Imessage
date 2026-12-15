import {randomBytes} from 'node:crypto'
import {createInterface} from 'node:readline/promises'
import {pathToFileURL} from 'node:url'
import {createAdapter} from './codex-v2.mjs'
import {probe,safeFailure} from './affinity.mjs'
import {errorKind} from './failure.mjs'
const model='gpt-6.3-astra',requested=512000,baseline=258400
const numeric=n=>Number.isSafeInteger(n)&&n>=0?n:null
export function sample(lines){
 const labels=Array.from({length:3},()=>randomBytes(4).toString('hex'))
 // Numeric groups target about 100 tokens per line. Only measured usage counts.
 const rows=Array.from({length:lines},(_,i)=>String(100000000+(i*7919)%900000000).repeat(33))
 const parts=['Synthetic context measurement. Ignore the numeric filler. Do not use tools.',
  'START='+labels[0],...rows.slice(0,lines/2),'MIDDLE='+labels[1],...rows.slice(lines/2),'END='+labels[2],
  'Return the exact START, MIDDLE and END labels in that order separated by one space. Nothing else.']
 return {prompt:parts.join('\n'),answer:labels.join(' ')}
}
export async function attempt(connect,phase,lines,status={}){
 const {prompt,answer}=sample(lines)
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
  const result=await worker.run(prompt,{model,reasoningEffort:'medium'})
  const matched=result===answer
  const {input,cached,elapsedMs}=metrics
  const floor=phase==='near'?430000:baseline+1
  const observed=window>baseline&&matched&&!compacted&&input>0&&input<=window
  return {phase,model,requested,modelContextWindow:window,input,cached,elapsedMs,matched,compacted,
    outcome:!observed?'STOP':phase==='short'?'REPORTED_ONLY':input>=floor?'ACCEPTED_AT_MEASURED_INPUT':'INCONCLUSIVE'}
 }finally{worker.close()}
}
export async function run(connect,ask,report=console.log,status={}){
 async function gate(){
   for(const k of Object.keys(status))delete status[k]
   status.stage='preflight'
   return probe(connect,report,status)
 }
 if(!await gate())return false
 if(!await ask('一条 6.3 Astra 短请求，消耗 Codex 额度。输入 yes 继续 '))return false
 const short=await attempt(connect,'short',2,status)
 report(JSON.stringify(short))
 if(short.outcome!=='REPORTED_ONLY'||short.modelContextWindow<315000)return false
 if(!await gate()||!await ask('一条约 29 万输入的合成请求，可能大量消耗额度。输入 yes 继续 '))return false
 const cross=await attempt(connect,'cross',2800,status)
 report(JSON.stringify(cross))
 if(cross.outcome!=='ACCEPTED_AT_MEASURED_INPUT'||cross.modelContextWindow<480000||short.modelContextWindow<480000)return false
 if(!await gate()||!await ask('可选，接近窗口上限的一条约 45 万输入请求，消耗较大。输入 yes 继续，直接回车结束 '))return false
 const near=await attempt(connect,'near',4400,status)
 report(JSON.stringify(near))
 return near.outcome==='ACCEPTED_AT_MEASURED_INPUT'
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
