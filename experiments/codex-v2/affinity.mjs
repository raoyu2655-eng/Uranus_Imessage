import {randomBytes} from 'node:crypto'
import {pathToFileURL} from 'node:url'
import {createAdapter} from './codex-v2.mjs'
export async function affinity(connect,makePrompt,report=console.log){
  const code=randomBytes(5).toString('hex')
  const book=Array.from({length:220},(_,i)=>'Shelf '+i+', box '+(i%17)+', copies '+(i%5)).join('\n')
  const first=makePrompt([{role:'system',content:'Synthetic test. Remember label '+code+'. Do not use tools.\n'+book},
    {role:'user',content:'Reply only OK1. Do not include the label.'}])
  const follow='Reply only with the exact label from the previous reference. No punctuation or tools.'
  let previous,changed=null,metrics
  async function observe(){
    const rpc=await connect()
    const call=rpc.call.bind(rpc)
    rpc.call=async(method,...args)=>{
      const result=await call(method,...args)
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
      const next=phase==='B-follow'
      const answer=await worker.run(next?follow:first,{model:'gpt-6-astra',reasoningEffort:'medium',rotateThread:phase==='B',continuePair:next})
      const matched=answer===(next?code:'OK1')
      report(JSON.stringify({phase,...metrics,...(phase==='B'?{sessionChanged:changed}:{}),matched}))
      if(!matched||!Number.isSafeInteger(metrics.cached)||!metrics.input||phase==='B'&&!metrics.reused)throw Error('Inconclusive trial')
    }
  }finally{worker.close()}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    const {CodexRPC}=await import('./codex-auth.mjs')
    const {makePrompt}=await import('./prompt.mjs')
    await affinity(()=>new CodexRPC().connect(),makePrompt)
  }catch{console.error('实验中止，未自动补发。');process.exitCode=1}
}
