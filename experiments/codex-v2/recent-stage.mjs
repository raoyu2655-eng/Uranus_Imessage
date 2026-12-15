import {readFileSync,writeFileSync} from 'node:fs'
function once(s,a,b){
 if(s.split(a).length!==2)throw Error('Unexpected recent source '+a.slice(0,54))
 return s.replace(a,()=>b)
}
export function promptRecent(s){
 const anchor='    recentText = formatRecentLines(recent);'
 if(!s.includes('guard.store=all.map(row=>windowHash(row))')||!s.includes('filterRecent(all, inject.days ?? 3, now)'))throw Error('Unknown memory capture')
 return "import {recentProof as uRecentProof} from './codex-session/recent.mjs'\n"+once(s,anchor,anchor+'\n    if(guard)guard.selection=uRecentProof(inject,now,recent,windowHash);')
}
export function windowRecent(s){
 s=once(s,'const memory={store:data.store,','const memory={selection:data.selection,store:data.store,')
 s=once(s,"  else if(recent!=='same')blocks.push('recent-'+recent)",`  else if(recent==='removed'&&store==='same'&&expiredOnly(a,b))memoryChanges.push('recent-expired')
  else if(recent!=='same')blocks.push('recent-'+recent)`)
 return "import {expiredOnly} from './recent.mjs'\n"+s
}
export function deltaRecent(s){
 s=once(s,'   recall:s?.values.memory?', '   recent:s?.values.memory?recentPart(s.values.memory,hash)?.shape:undefined,\n   recall:s?.values.memory?')
 s=once(s,'     const part=memoryPart(text)',`     const recent=recentPart(text,hash)
     if(recent&&recent.shape===old.recent){changes.recent=recent.value;continue}
     const part=memoryPart(text)`)
 s=once(s,'记忆库中的过往回忆(recall)','记忆库中的近期记忆(recent)、过往回忆(recall)')
 return "import {recentPart} from './recent.mjs'\n"+s
}
if(process.argv[2]==='--recent-stage'){
 const memory=readFileSync(process.argv[3],'utf8')
 for(const needle of ['const DAY_MS = 86400000;', 'const cutoff = now - keepDays * DAY_MS;', '(Number(r.timestamp) || 0) >= cutoff'])
   if(!memory.includes(needle))throw Error('Unknown U filterRecent')
 for(const [file,fn] of [['prompt.js',promptRecent],['codex-session/window.mjs',windowRecent],['codex-session/delta.mjs',deltaRecent]])writeFileSync(file,fn(readFileSync(file,'utf8')))
}
