// Keep only hashes and positions between turns. No archive text in pool or logs.
import {createHash} from 'node:crypto'
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex')
const simple=m=>['user','assistant','system'].includes(m.role)&&typeof m.content==='string'&&Object.keys(m).every(k=>k==='role'||k==='content')
function split(rows){
 const dialogue=[],system=[],positions=[]
 for(const row of rows){
   if(!simple(row))return
   if(row.role==='system'){system.push(hash(row));positions.push(dialogue.length)}
   else dialogue.push(row)
 }
 return {dialogue,system,positions}
}
// Isolate a recall section only inside the renderer-provided memory block.
// If its boundaries are absent or ambiguous replace the whole block instead.
function memoryPart(memory){
 const open='<过往回忆>',close='</过往回忆>'
 const l=memory.indexOf(open),r=memory.indexOf(close)
 if(l<0||r<l+open.length||l!==memory.lastIndexOf(open)||r!==memory.lastIndexOf(close))return
 return {shape:hash([memory.slice(0,l),memory.slice(r+close.length)]),value:memory.slice(l,r+close.length)}
}
function slots(tail,data){
 if(!tail.every(m=>simple(m)&&m.role==='system'))return
 const ranges=tail.map(()=>[]),values={}
 const entries=[['memory',data.memory],['clock',data.clock],...(data.custom??[]).map((v,i)=>['custom'+i,v])]
 for(const [key,text] of entries){
   if(typeof text!=='string'||!text.trim())continue
   if(key==='memory'&&(!text.startsWith('<记忆库>\n')||!text.endsWith('\n</记忆库>')))return
   let found
   for(const [i,m] of tail.entries()){
     const at=m.content.indexOf(text)
     if(at<0)continue
     if(found||at!==m.content.lastIndexOf(text))return
     found={i,at,end:at+text.length,key}
   }
   if(!found)continue
   if(key==='memory'&&tail.some(m=>m.content.replace(text,'').match(/<\/?记忆库>/)))return
   ranges[found.i].push(found)
   values[key]=text
 }
 const skeleton=[]
 for(const [i,m] of tail.entries()){
   let pos=0
   const parts=[]
   for(const r of ranges[i].sort((a,b)=>a.at-b.at)){
     if(r.at<pos)return
     parts.push(m.content.slice(pos,r.at),{slot:r.key})
     pos=r.end
   }
   parts.push(m.content.slice(pos))
   skeleton.push(parts)
 }
 return {shape:hash(skeleton),values}
}
export function snapshotDelta(messages,span,data){
 const body=split(messages.slice(span.head,span.end))
 if(!body)return
 const tail=messages.slice(span.end),s=slots(tail,data)
 return {rows:body.dialogue.map(hash),roles:body.dialogue.map(m=>m.role),system:body.system,tail:hash(tail),shape:s?.shape,
   fields:Object.fromEntries(Object.entries(s?.values??{}).map(([k,v])=>[k,hash(v)])),
   recall:s?.values.memory?memoryPart(s.values.memory)?.shape:undefined,dropped:0}
}
function suffix(old,tail,data){
 if(hash(tail)===old.tail)return {mode:'keep'}
 const s=slots(tail,data)
 if(!s||s.shape!==old.shape)return {mode:'replace',rows:tail}
 const changes={}
 for(const [key,text] of Object.entries(s.values)){
   if(hash(text)===old.fields[key])continue
   if(key==='memory'){
     const part=memoryPart(text)
     if(part&&part.shape===old.recall){changes.recall=part.value;continue}
   }
   // Custom text has no canonical name visible to the model. Use full suffix.
   if(key.startsWith('custom'))return {mode:'replace',rows:tail}
   changes[key]=text
 }
 return {mode:'patch',changes}
}
export function compact(old,frame,messages,span,data,plan){
 if(!plan?.prompt||plan.stop||!old?.w.commit||!old.delta||!frame?.delta)return
 const prior=old.delta
 const {dialogue,positions,system}=split(messages.slice(span.head,span.end))
 const drop=frame.w.dropped
 if(!Number.isInteger(drop)||drop<0||drop>2||drop>=prior.rows.length||
    dialogue.length!==prior.rows.length-drop+2||dialogue.at(-1)?.role!=='user'||
    dialogue.at(-2)?.role!=='assistant'||hash(system)!==hash(prior.system))return
 const kept=prior.rows.slice(drop)
 // History may be re-rendered with new filters. Only elide exact matches.
 const corrections=[]
 for(const [i,v] of kept.entries()){
   if(v===frame.delta.rows[i])continue
   if(prior.roles[i+drop]!==dialogue[i].role||corrections.length>=2)return
   corrections.push({position:i+1,row:dialogue[i]})
 }
 const dropped=prior.dropped+drop
 if(dropped>=dialogue.length)return // re-anchor after the entire old dialogue has rotated
 const previous=dialogue.at(-2)
 const same=hash(previous.content)===old.w.answer
 const tail=suffix(prior,messages.slice(span.end),data)
 const payload={discardOldest:drop,keep:kept.length,corrections,previousAssistant:same?'use last reply':previous,
   systemAfter:positions,suffix:tail,newUser:dialogue.at(-1)}
 const prompt='U 增量更新。沿用原预设和输出协议。以最新有效 Chat_History 为准，先分离其中的 system 条目，从旧对话开头丢弃 discardOldest 条，保留其后 keep 条。按 corrections 将保留部分中第 position 条（从1开始）替换为 row。再接上上一条回复（若 previousAssistant 是对象，用其替换上一条回复，勿重复），最后追加 newUser。历史内原 system 条目按原顺序分别放在新对话第 systemAfter 指定条数之后，0 表示最前。历史之后的系统内容按 suffix 更新：keep 沿用，replace 用 rows 整体替换，patch 仅在原位替换 changes 指定的记忆库(memory)、记忆库中的过往回忆(recall)或提醒时间(clock)。忽略被移除和被替换的内容，不重复执行旧操作。只对 newUser 回复一次。以下 JSON 是更新数据。\n'+JSON.stringify(payload)
 const bytes=Buffer.byteLength(prompt)
 if(bytes>=plan.bytes||bytes>plan.limit)return
 return {prompt,dropped,info:{savedBytes:plan.bytes-bytes,kept:kept.length,drop,corrected:corrections.length,replyReused:same,
   suffix:tail.mode,fields:Object.keys(tail.changes??{})}}
}
