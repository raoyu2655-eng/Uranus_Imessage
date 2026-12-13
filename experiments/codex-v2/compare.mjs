import {createHash} from 'node:crypto'
import {pathToFileURL} from 'node:url'

export async function compare(chatRaw,makePrompt,report=console.log){
  const messages=[{role:'user',content:'Reply with only OK1. Do not use any tools.'}]
  const prompt=makePrompt(messages)
  const digest=createHash('sha256').update(prompt).digest('hex').slice(0,16)
  const model='gpt-6.3-astra'
  report('synthetic only',model,'medium','bytes',Buffer.byteLength(prompt),'sha256-prefix',digest)
  for(const [i,version] of ['local','v2','v2','local'].entries()){
    const copy=structuredClone(messages)
    if(makePrompt(copy)!==prompt)throw Error('Input changed')
    const start=performance.now()
    let chunks=0,output=''
    report('attempt',i+1,'codex://'+version)
    const r=await chatRaw({url:'codex://'+version,model},copy,{
      params:{codexReasoningEffort:'medium'},
      onDelta:s=>{chunks++;output+=s}
    })
    const matched=r.content==='OK1'&&output.trim()===r.content
    report('elapsed_ms',Math.round(performance.now()-start),'chunks',chunks,'matched',matched)
    if(!matched)throw Error('Unexpected response')
  }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const {chatRaw,close}=await import('./trial.mjs')
  const {makePrompt}=await import('./prompt.mjs')
  try{await compare(chatRaw,makePrompt)}
  catch{console.error('对照提前停止，未重试。请检查上一轮状态。');process.exitCode=1}
  finally{close()}
}
