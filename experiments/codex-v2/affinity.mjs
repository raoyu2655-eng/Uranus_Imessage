import {randomBytes} from 'node:crypto'
import {pathToFileURL} from 'node:url'
import {createAdapter} from './codex-v2.mjs'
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
    const call=rpc.call.bind(rpc)
    rpc.call=async(method,...args)=>{
      status.stage=['thread/start','thread/unsubscribe','turn/start'].includes(method)?method:'rpc'
      if(method==='turn/start')status.turnAttempts++
      const result=await call(method,...args)
      if(method==='turn/start')status.stage='response'
      if(method==='thread/start'){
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
    const probe=makePrompt([{role:'user',content:'offline probe'}])
    if(typeof probe!=='string'||!probe.includes('offline probe'))throw Error()
    if(process.argv[2]==='--check')console.log('PASS offline imports and prompt, 0 model calls')
    else if(process.argv[2]==='--live')await affinity(()=>new CodexRPC().connect(),makePrompt,console.log,status)
    else throw Error()
  }catch(e){
    const code=['ERR_MODULE_NOT_FOUND','ERR_INVALID_MODULE_SPECIFIER','ENOENT','EACCES'].includes(e?.code)?e.code:'FAILED'
    console.error('实验中止，未自动补发。',JSON.stringify({...status,code}))
    process.exitCode=1
  }
}
