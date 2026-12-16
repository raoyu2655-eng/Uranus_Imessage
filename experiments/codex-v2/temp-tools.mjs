import {readFileSync,writeFileSync,renameSync,unlinkSync,lstatSync,chmodSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {pathToFileURL} from 'node:url'
import {join} from 'node:path'
// A one-off follow-up still goes through U's isolated endpoint. Only its answer
// digest participates in the save proof. The live thread never sees the raw result.
const helper=`
const oneShotGrantsU=new WeakMap()
const oneShotKindsU=['search','menu','screen','phone']
function armOneShotU(root,entry,result){
 const source=context(root),w=entry.frame?.w
 if(!w||source?.data?.window!==w||!source.scope||w.commit||w.answer!==toolDigestU(result))return
 oneShotGrantsU.set(root,{entry,w,token:entry.toolToken,scope:toolDigestU(source.scope),rootHash:toolDigestU(root),rank:-1})
}
export function finishOneShotU(root,kind,before,after){
 const grant=oneShotGrantsU.get(root)
 if(!grant)return false
 oneShotGrantsU.delete(root)
 const {entry,w,token}=grant,source=context(root),rank=oneShotKindsU.indexOf(kind)
 if(rank<=grant.rank||!source?.scope||source.data?.window!==w||entry.frame?.w!==w||
    token!==entry.toolToken||entry.controller.signal.aborted||!entry.worker.ready()||
    w.commit||w.save||grant.scope!==toolDigestU(source.scope)||grant.rootHash!==toolDigestU(root)||
    typeof before!=='string'||toolDigestU(before)!==w.answer||typeof after!=='string'||!after.trim())return false
 toolGrantsU.delete(root)
 w.answer=toolDigestU(after)
 w.oneShot=kind
 grant.rank=rank
 oneShotGrantsU.set(root,grant)
 return true
}
`
const dispatch='function issueToolU(root,chain,result,entry){'
const token='  const token=entry.toolToken={}'
const call='delta=compact(old.frame,frame,messages,span,source.data,windowPlan)'
const log='continued:reuse,reason,image:entry.image,'
const binding="import {linkMcpU} from './codex-session/sessions.mjs'"
const edits={
 'codex-session/sessions.mjs':[
  [dispatch,helper+dispatch],
  [token,token+'\n  armOneShotU(root,entry,result)'],
  ["else if(menu||reason!=='append'||old.frame.round","else if(old.frame.w.oneShot||menu||reason!=='append'||old.frame.round"],
  [call,`// Force previousAssistant to carry the actual saved answer, not "use last reply".
      const priorU=old.frame.w.oneShot?{...old.frame,w:{...old.frame.w,answer:null}}:old.frame
      delta=compact(priorU,frame,messages,span,source.data,windowPlan)`],
  [log,log+'previousTool:old?.frame?.w?.oneShot,']
 ],
 'imessage.js':[
  [binding,binding.replace('linkMcpU','linkMcpU,finishOneShotU')],
  ...[['searched','search'],['viewed','menu'],['spied','screen'],['phoned','phone']].map(([v,k])=>[
    'if ('+v+' !== null) reply = '+v+';',
    "if ("+v+" !== null) { finishOneShotU(messages,'"+k+"',reply,"+v+"); reply = "+v+"; }"
  ])
 ]
}
export function transform(name,src,undo=false){
 const rows=edits[name]
 const active=rows.every(([,b])=>src.includes(b))
 if(undo&&!active)throw Error('Incomplete one-shot patch')
 if(!undo&&active)return src
 for(let [a,b] of rows){
  if(undo)[a,b]=[b,a]
  // Only the incoming iMessage route registers a V2 scope. Keep proactive jobs unchanged.
  const hook=name==='imessage.js'&&a.startsWith('if (')
  const from=hook?src.indexOf('trialRegisterV2(messages,'):0
  const at=src.indexOf(a,from)
  if(from<0||at<0||(!hook&&src.indexOf(a,at+1)!==-1)||(!undo&&src.includes(b)))throw Error('Unknown U layout: '+name+' '+a.slice(0,34))
  if(hook){
   const save=src.indexOf('const forHist = normalizeForHistory(recorded, freshConfig.chat);',from)
   if(at>=save||src.slice(from,save).split(a).length!==2)throw Error('Unexpected temporary tool route')
  }
  src=src.slice(0,at)+b+src.slice(at+a.length)
 }
 return src
}
export function stage(root,mode){
 if(!['--check','--apply','--undo'].includes(mode))throw Error('Invalid mode')
 const files=Object.keys(edits).map(name=>{
   const file=join(root,name),st=lstatSync(file)
   if(!st.isFile()||st.uid!==process.getuid())throw Error('Unexpected source owner/type')
   const src=readFileSync(file,'utf8'),next=transform(name,src,mode==='--undo')
   execFileSync(process.execPath,['--input-type=module','--check'],{input:next,stdio:['pipe','ignore','pipe']})
   return {file,src,next,mode:st.mode&0o777}
 })
 if(files.every(x=>x.src===x.next)){console.log('One-shot already installed');return}
 if(files.some(x=>x.src===x.next))throw Error('Partial One-shot installation')
 if(mode==='--check'){console.log('PASS One-shot preview, U unchanged');return}
 if(mode==='--undo')files.reverse()
 function swap(x,from,to){
   const tmp=x.file+'.'+randomUUID()
   try{
     writeFileSync(tmp,to,{flag:'wx',mode:0o600})
     chmodSync(tmp,x.mode)
     if(readFileSync(x.file,'utf8')!==from)throw Error('U changed during installation')
     renameSync(tmp,x.file)
   }finally{try{unlinkSync(tmp)}catch(e){if(e.code!=='ENOENT')throw e}}
 }
 const done=[]
 try{for(const x of files){swap(x,x.src,x.next);done.push(x)}}
 catch(e){for(const x of done.reverse())swap(x,x.next,x.src);throw e}
 console.log('CHANGED')
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
 stage('/opt/uranus-ai/app/server/src',process.argv[2])

