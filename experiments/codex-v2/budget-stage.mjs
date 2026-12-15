import {readFileSync,writeFileSync} from 'node:fs'
function once(s,a,b){
 if(s.split(a).length!==2)throw Error('Unexpected adapter: '+a.slice(0,42))
 return s.replace(a,()=>b)
}
export function adapter(s){
 s=once(s,'  let warm,timer,',`  let stats,ended,expired
  function expire(){expired=warm?.closed?'disconnected':'idle-timeout';close()}
  let warm,timer,`)
 s=once(s,'    let rpc=warm,','    let limit=null,compacted=false\n    let rpc=warm,')
 s=once(s,"if(method==='thread/tokenUsage/updated')usage=p.tokenUsage?.last??usage",`if(method==='thread/tokenUsage/updated'){
        usage=p.tokenUsage?.last
        limit=p.tokenUsage?.modelContextWindow
      }
      if(method==='thread/compacted'||method==='item/completed'&&item?.type==='contextCompaction')compacted=true`)
 s=once(s,'      const metrics={model:',`      stats={input,output:n(usage?.outputTokens),limit:n(limit),compacted}
      ended=Date.now();expired=null
      const metrics={modelContextWindow:stats.limit,model:`)
 s=once(s,'          warm=rpc;rpc=null;timer=setTimeout(close,idleMs);timer.unref()\n        }\n        return content','          warm=rpc;rpc=null;timer=setTimeout(expire,idleMs);timer.unref()\n        }\n        return content')
 s=once(s,'return {run,close,ready:()=>!!warm&&!warm.closed}',`return {run,close,stats:()=>stats,
    gap:()=>ended==null?undefined:Math.max(0,Date.now()-ended),
    expired:()=>expired??(!warm||warm.closed?'disconnected':undefined),
    ready:()=>!!warm&&!warm.closed}`)
 return s
}
export function windowCode(s){
 return once(s,"  if(old.round>=2)blocks.push('round-limit')","  // Budget is checked in sessions after assembling the actual candidate.")
}
export function sessionCode(s){
 const start=s.indexOf('      const update=reuse&&!refresh'),end=s.indexOf('\n',s.indexOf('      const prompt=refresh?',start))
 if(start<0||end<start)throw Error('Unknown incremental prompt')
 const prompt=s.slice(start,end)
 s=once(s,prompt,'')
 s=once(s,"    const refresh=reason==='window-update'\n    const reuse=reason==='append'||refresh",`    let refresh=reason==='window-update'
    let reuse=reason==='append'||refresh
    const gapMs=old?.worker.gap()
    const expiredBy=reason==='expired'?old.worker.expired():undefined
${prompt.replace('const prompt=', 'let prompt=')}
    const budget=reuse?decide(old.budget,Buffer.byteLength(prompt)):undefined
    if(budget?.stop){
      reuse=false;refresh=false;reason='window-reset';prompt=full
      windowPlan={...windowPlan,stop:budget.stop,blocks:[budget.stop]}
    }`)
 s=once(s,'{trialDefaults,trialPair:true,trialSession:true,log}', '{trialDefaults,trialPair:true,trialSession:true,idleMs:3600000,log}')
 s=once(s,'      entry.expected=signatureOf',`      entry.budget=nextState(old?.budget,worker.stats(),reuse,Buffer.byteLength(prompt))
      entry.expected=signatureOf`)
 s=once(s,'continued:reuse,reason,updates:', 'continued:reuse,reason,gapMs,expiredBy,budget,updates:')
 return "import {decide,nextState} from './budget.mjs'\n"+s
}
if(process.argv[2]==='--budget-stage'){
 for(const [file,fn] of [['sessions',sessionCode],['window',windowCode],['codex-v2',adapter]]){
   const path=file+'.mjs'
   writeFileSync(path,fn(readFileSync(path,'utf8')))
 }
}
