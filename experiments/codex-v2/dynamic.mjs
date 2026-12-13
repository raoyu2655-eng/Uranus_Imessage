// Values are registered by the renderer, never inferred from timestamps in chat text.
import {createHash} from 'node:crypto'
const hash=s=>createHash('sha256').update(s).digest('hex')
const registered=new WeakMap()
export function register(messages,meta){
  if(Array.isArray(messages))registered.set(messages,meta)
}
export function context(messages){return registered.get(messages)}
export function capture(){
  const data={}
  return {data,clock(v){data.clock=v;return v},memory(v){data.memory=v;return v}}
}
function single(text,needle){
  const i=text.indexOf(needle)
  return i<0||i!==text.lastIndexOf(needle)?null:i
}
// Only trusted wrapped system sections outside Chat_History may change.
export function project(messages,span,source){
  if(!source||!span||!span.head)return {messages}
  const copy=messages.slice()
  const state={}
  function mask(open,close,token,field,record){
    const hits=[]
    for(const [i,m] of copy.entries()){
      if(i>=span.head&&i<span.end)continue
      if(m.role!=='system')continue
      const s=m.content
      if(!s.includes(open)&&!s.includes(close))continue
      const a=single(s,open),b=single(s,close)
      const offset=single(s.slice(a+open.length,b),token)
      const p=offset===null?null:a+open.length+offset
      if(a===null||b===null||p===null||p<a+open.length||p+token.length>b)return
      hits.push({i,p,s})
    }
    if(hits.length!==1)return
    const {i,p,s}=hits[0]
    copy[i]={...copy[i],content:s.slice(0,p)+'\u0000U_'+field+'\u0000'+s.slice(p+token.length)}
    state[field]=record
  }
  const {clock,memory}=source
  if(typeof clock==='string'&&clock.length>3&&clock.length<100&&!/[<>\r\n]/.test(clock))
    mask('<消息格式与功能>','</消息格式与功能>',clock,'clock',clock)
  const open='<记忆库>\n',close='\n</记忆库>'
  if(typeof memory==='string'&&memory.startsWith(open)&&memory.endsWith(close)){
    const body=memory.slice(open.length,-close.length)
    if(body.trim()&&!/[<>]/.test(body))mask(open,close,body,'memory',body)
  }
  return {messages:copy,state}
}
export function stamp(state={}){
  const s={clock:state.clock}
  if(state.memory)s.memory={size:state.memory.length,hash:hash(state.memory)}
  return s
}
export function changes(previous={},state={}){
  const patch={}
  if(previous.clock!==state.clock){
    if(!previous.clock||!state.clock)return null
    patch.currentReminderTime=state.clock
  }
  if(previous.memory||state.memory){
    const old=previous.memory,m=state.memory
    if(!old||!m||m.length<old.size||hash(m.slice(0,old.size))!==old.hash)return null
    if(m.length>old.size){
      if(m[old.size]!=='\n')return null
      patch.appendMemory=m.slice(old.size)
    }
  }
  return patch
}
