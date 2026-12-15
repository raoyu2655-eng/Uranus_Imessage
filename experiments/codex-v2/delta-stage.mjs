import {readFileSync,writeFileSync} from 'node:fs'
function once(s,anchor,replacement){
 if(s.split(anchor).length!==2)throw Error('Unexpected session source '+anchor.slice(0,40))
 return s.replace(anchor,()=>replacement)
}
export function stageDelta(s){
 s=once(s,'    let windowPlan',`    if(frame)frame.delta=snapshotDelta(messages,span,source.data)
    let windowPlan`)
 s=once(s,'    const budget=reuse?',`    let delta
    if(refresh){
      delta=compact(old.frame,frame,messages,span,source.data,windowPlan)
      if(delta)prompt=delta.prompt
    }
    const budget=reuse?`)
 s=once(s,"reuse=false;refresh=false;reason='window-reset'", "delta=undefined;reuse=false;refresh=false;reason='window-reset'")
 s=once(s,'        entry.frame=frame',`        if(delta)frame.delta.dropped=delta.dropped
        entry.frame=frame`)
 s=once(s,"updates:refresh?['history-and-suffix']", "delta:delta?.info,updates:delta?['delta']:refresh?['history-and-suffix']")
 return "import {snapshotDelta,compact} from './delta.mjs'\n"+s
}
if(process.argv[2]==='--delta-stage')writeFileSync('sessions.mjs',stageDelta(readFileSync('sessions.mjs','utf8')))
