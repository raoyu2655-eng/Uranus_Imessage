import {readFileSync,writeFileSync,renameSync,unlinkSync,lstatSync,chmodSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {pathToFileURL} from 'node:url'
import {join} from 'node:path'
// Used only on a verified Codex V2 text-MCP continuation. The original chain,
// public tool responses and calls (including room_id/log_limit) stay unchanged.
function soupUpdateU(row,meta,prior,digest){
 if(!meta)return
 try{
  const {kit,run,results}=meta
  if(run.length!==1||results.length!==1||!results[0].ok)return
  const tool=kit.byName.get(run[0].name)
  if(tool?.tool!=='play'||tool.name!==results[0].name||new URL(tool.server.url).origin!=='https://toy.cedarstar.org')return
  const a=typeof run[0].args==='string'?JSON.parse(run[0].args):run[0].args
  if(a.game!=='turtle_soup'||!['join','ask','guess','status'].includes(a.action))return
  const room=a.params?.room_id
  if(typeof room!=='string'||!room.trim())return
  const original=results[0].text
  const info={action:a.action,skipped:0,savedBytes:0}
  const plain={info}
  if(a.action==='join')return {info,row:{...row,content:row.content+'\n海龟汤：若已成功加入，后续沿用当前 room_id，勿重复 join。ask 已带新增公共记录，按需查 status；只看近期时可指定 log_limit，断线或缺线索时查全量。'}}
  if(a.action!=='status'||Object.keys(a.params).some(k=>k!=='room_id'))return plain
  let data
  try{data=JSON.parse(original)}catch{return plain}
  const obj=data?.data?.logs?data.data:data
  const logs=obj?.logs
  if(!Array.isArray(logs)||!logs.length||obj.logs_truncated||data.logs_truncated||
     data.error||data.success===false||obj.error||[data.room_id,obj.room_id].some(x=>x!=null&&x!==room)||
     logs.some(x=>!x||typeof x!=='object'||Array.isArray(x)))return plain
  // Refuse ambiguous JSON, duplicate keys or precision-changing round trips.
  const compact=original.replace(/"(?:[^"\\]|\\.)*"|\s+/g,s=>s[0]==='"'?s:'')
  if(compact!==JSON.stringify(data))return plain
  const key=digest([tool.server.url,tool.name,room,obj.puzzle_id,obj.title,obj.surface])
  const state={key,count:logs.length,hash:digest(logs)}
  const full={info,state}
  if(!prior||prior.key!==key||prior.count>logs.length||
     digest(logs.slice(0,prior.count))!==prior.hash)return full
  if(Object.hasOwn(obj,'u_previous_logs')||!row.content.includes(original)||
     row.content.indexOf(original)!==row.content.lastIndexOf(original))return full
  obj.logs=logs.slice(prior.count)
  obj.u_previous_logs='同一房间前 '+prior.count+' 条记录与此前完全相同，沿用已读记录。logs 仅含新增记录，空数组不代表清空。'
  const content=row.content.replace(original,()=>JSON.stringify(data))
  const savedBytes=Buffer.byteLength(JSON.stringify(row))-Buffer.byteLength(JSON.stringify({...row,content}))
  if(savedBytes<=0)return full
  return {state,info:{...info,skipped:prior.count,savedBytes},row:{...row,content}}
 }catch{return undefined}
}
const mark='export function linkMcpU(root,chain){'
const edits={
 'codex-session/sessions.mjs':[
 [mark,soupUpdateU.toString()+'\nexport function linkMcpU(root,chain,soupMeta){'],
 ['toolGrantsU.set(root,{token,budget:entry.budget,','toolGrantsU.set(root,{token,soupState:entry.soupState,budget:entry.budget,'],
 ['const bytes=Buffer.byteLength(toolPromptU(u))',`const soup=soupUpdateU(u,soupMeta,grant.soupState,toolDigestU)
  const bytes=Buffer.byteLength(toolPromptU(soup?.row??u))`],
 ['toolU:{root,token:grant.token,digest:', 'toolU:{root,soup,token:grant.token,digest:'],
 ['const prompt=toolPromptU(messages.at(-1))','const prompt=toolPromptU(ticket.soup?.row??messages.at(-1))'],
 ['        issueToolU(root,messages,result,slot)',`        if(slot.budget.compacted)slot.soupState=undefined
        else if(ticket.soup?.info.action==='status'||ticket.soup?.info.action==='join')slot.soupState=ticket.soup.state
        if(ticket.soup)log('[U soup]',JSON.stringify(ticket.soup.info))
        issueToolU(root,messages,result,slot)`],
 ['      issueToolU(messages,messages,result,entry)',`      if(reuse&&!entry.budget.compacted)entry.soupState=old.soupState
      issueToolU(messages,messages,result,entry)`]
 ],
 'imessage.js':[['if(!native)linkMcpU(messages,convo);','if(!native)linkMcpU(messages,convo,{kit,run,results});']]
}
export {soupUpdateU}
export function transform(name,src,undo=false){
 const rows=edits[name]
 const active=rows.every(([,b])=>src.includes(b))
 if(!undo&&active)return src
 if(undo&&!active)throw Error('No complete Turtle soup patch')
 for(let [a,b] of rows){
   if(undo)[a,b]=[b,a]
   if(src.split(a).length!==2||!undo&&src.includes(b))throw Error('Unknown or partial MCP patch: '+name)
   src=src.replace(a,()=>b)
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
 if(files.every(x=>x.src===x.next)){console.log('Turtle soup already installed');return}
 if(files.some(x=>x.src===x.next))throw Error('Partial Turtle soup installation')
 if(mode==='--check'){console.log('PASS Turtle soup preview, U unchanged');return}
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

