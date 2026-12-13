import {randomBytes} from 'node:crypto'
import {pathToFileURL} from 'node:url'
import {createAdapter} from './codex-v2.mjs'

// Separate from the normal U hook. Only the first message contains the synthetic book.
export async function pair(connect,makePrompt,report=console.log){
  const code=randomBytes(5).toString('hex')
  const book=Array.from({length:520},(_,i)=>'Archive '+i+' / shelf '+(i%23)+' / copies '+(1+i%7)+'.').join('\n')
  const first=makePrompt([{role:'system',content:'Synthetic reference. Remember the label '+code+' for the next message. Never use tools.\n'+book},
    {role:'user',content:'Reply only OK1. Do not include the label.'}])
  const follow='Reply only with the exact label from the prior reference, without punctuation. Do not use tools.'
  let metrics
  const worker=createAdapter(connect,text=>text,{trialDefaults:true,trialPair:true,log:(_,s)=>{metrics=JSON.parse(s)}})
  try{
    for(const [round,prompt,expected] of [[1,first,'OK1'],[2,follow,code]]){
      const start=performance.now()
      const answer=await worker.run(prompt,{model:'gpt-6.3-astra',reasoningEffort:'medium',continuePair:round===2})
      const {input,cached}=metrics
      const matched=answer===expected
      report(JSON.stringify({round,sentBytes:Buffer.byteLength(prompt),...metrics,
        uncached:input!=null&&cached!=null?input-cached:null,ms:Math.round(performance.now()-start),matched}))
      if(!matched)throw Error('Unexpected answer')
    }
  }finally{worker.close()}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const {CodexRPC}=await import('./codex-auth.mjs')
  const {makePrompt}=await import('./prompt.mjs')
  try{await pair(()=>new CodexRPC().connect(),makePrompt)}
  catch{console.error('未完成同线程验证，已停止，不自动补发。');process.exitCode=1}
}
