import {readFileSync,writeFileSync,renameSync,unlinkSync,lstatSync,chmodSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {pathToFileURL} from 'node:url'
const before="...(trialDefaults?{}:{config:{'features.shell_tool':false,'features.multi_agent':false,web_search:'disabled'}})"
const after="...(trialDefaults&&model!=='gpt-6.3-astra'?{}:{config:{...(trialDefaults?{}:{'features.shell_tool':false,'features.multi_agent':false,web_search:'disabled'}),...(model==='gpt-6.3-astra'?{model_context_window:872000}:{})}})"
export function change(src,mode){
 if(!['--check','--apply','--undo'].includes(mode))throw Error('Unknown mode')
 if(!src.includes("rpc.call('thread/start'")||!src.includes('modelContextWindow:stats.limit')||
    !src.includes('limit=p.tokenUsage?.modelContextWindow'))throw Error('Expected V2 dynamic budget adapter')
 const undo=mode==='--undo'
 const original=src.replace(after,()=>before)
 if(original.split(before).length!==2||original.includes('model_context_window'))throw Error('Unrecognized adapter or conflicting window override')
 if(undo&&!src.includes(after))throw Error('872K override not installed')
 return undo?original:original.replace(before,()=>after)
}
export function stage(file,mode){
 const st=lstatSync(file)
 if(!st.isFile()||st.uid!==process.getuid())throw Error('Unexpected adapter owner or type')
 const src=readFileSync(file,'utf8'), next=change(src,mode)
 if(next===src){console.log('872K already installed');return}
 execFileSync(process.execPath,['--input-type=module','--check'],{input:next})
 if(mode==='--check'){console.log('PASS 872K preview, U unchanged');return}
 const tmp=file+'.'+randomUUID()
 try{
   writeFileSync(tmp,next,{flag:'wx',mode:0o600})
   chmodSync(tmp,st.mode&0o777)
   if(readFileSync(file,'utf8')!==src)throw Error('Adapter changed during install')
   renameSync(tmp,file)
 }finally{try{unlinkSync(tmp)}catch(e){if(e.code!=='ENOENT')throw e}}
 console.log('CHANGED')
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
 stage('/opt/uranus-ai/app/server/src/codex-session/codex-v2.mjs',process.argv[2])
