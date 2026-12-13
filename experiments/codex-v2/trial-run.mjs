import {chatRaw,close} from './trial.mjs'
const live=process.argv[2]==='--live'
try{
  for(const i of [1,2]){
    let chunks=0,stream=''
    const text='Reply with only OK'+i+'. Do not use any tools.'
    const r=await chatRaw({url:'codex://v2',model:'gpt-6.3-astra'},[{role:'user',content:text}],
      {params:{codexReasoningEffort:'medium'},onDelta:s=>{chunks++;stream+=s}})
    if(!r.content||stream.trim()!==r.content)throw Error('Stream mismatch')
    console.log('round',i,'chunks',chunks,'matched',r.content==='OK'+i)
    if(!live&&r.content!=='OK'+i)throw Error('Mock mismatch')
  }
}catch(e){console.error('Trial failed:',String(e.message).replace(/[^\s]*[\/@][^\s]*/g,'[redacted]').slice(0,120));process.exitCode=1}finally{close()}
