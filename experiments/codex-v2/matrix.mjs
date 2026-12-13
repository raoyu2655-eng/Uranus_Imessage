import {createHash} from 'node:crypto'
import {pathToFileURL} from 'node:url'
import {createAdapter} from './codex-v2.mjs'

export async function matrix(connect,makePrompt,report=console.log){
  const messages=[{role:'user',content:'Reply with only OK1. Do not use any tools.'}]
  const prompt=makePrompt(messages)
  report('synthetic only','bytes',Buffer.byteLength(prompt),'sha256-prefix',createHash('sha256').update(prompt).digest('hex').slice(0,16))
  for(const trialDefaults of [false,true]){
    const profile=trialDefaults?'default':'reduced'
    let metrics
    const worker=createAdapter(connect,makePrompt,{trialDefaults,log:(_,json)=>{metrics=JSON.parse(json)}})
    try{
      for(const expected of [false,true]){
        if(makePrompt(messages)!==prompt)throw Error()
        const start=performance.now()
        const text=await worker.run(messages,{model:'gpt-6.3-astra',reasoningEffort:'medium'})
        const {input,cached,reused}=metrics
        const uncached=input!=null&&cached!=null?input-cached:null
        report(JSON.stringify({profile,...metrics,uncached,ms:Math.round(performance.now()-start),matched:text==='OK1'}))
        if(reused!==expected||text!=='OK1'||!input)throw Error()
      }
    }finally{worker.close()}
  }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const {CodexRPC}=await import('./codex-auth.mjs')
  const {makePrompt}=await import('./prompt.mjs')
  try{await matrix(()=>new CodexRPC().connect(),makePrompt)}
  catch{console.error('测试提前停止，请检查进程复用、响应和用量。未自动重试。');process.exitCode=1}
}
