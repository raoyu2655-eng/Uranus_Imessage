import {createHash} from 'node:crypto'
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
const open='<Chat_History>',close='</Chat_History>'
// Compare the complete envelope. Never remove or reorder instructions in a full request.
export function layout(messages){
  const marks=[]
  for(const [index,m] of messages.entries()){
    if(typeof m.content!=='string')return null
    for(const match of m.content.matchAll(/<\/?Chat_History>/g)){
      if(m.role!=='system')return null
      marks.push({index,token:match[0]})
    }
  }
  let head=0,end=messages.length
  if(marks.length){
    if(marks.length!==2||marks[0].token!==open||marks[1].token!==close)return null
    head=marks[0].index+1
    end=marks[1].index
    if(head>=end||!messages[head-1].content.trimEnd().endsWith(open)||
       !messages[end].content.trimStart().startsWith(close))return null
    if(messages.slice(end).some(m=>m.role!=='system'))return null
  }
  const last=messages[end-1]
  if(last?.role!=='user'||!last.content.trim()||last.tool_calls||last.tool_call_id)return null
  return {head,end,last}
}
export function signatureOf(messages,span,answer){
  if(!span)return null
  const {head,end}=span
  const middle=messages.slice(head,answer===undefined?end-1:end)
  if(answer!==undefined)middle.push({role:'assistant',content:answer})
  return {prefix:digest(messages.slice(0,head)),suffix:digest(messages.slice(end)),history:digest(middle)}
}
export function reasonFor(old,current){
  if(!current||!old)return 'unsupported-layout'
  for(const k of ['prefix','suffix','history'])if(old[k]!==current[k])return k+'-changed'
  return 'append'
}
export function scopeFromMeta(meta){
  const ids=[meta?.userId,meta?.roleId,meta?.sessionId]
  if(ids.some(id=>typeof id!=='string'||!id.trim()))throw Error('Missing U identity')
  return {account:ids[0],role:ids[1],chat:ids[2],revision:meta.presetName??''}
}
