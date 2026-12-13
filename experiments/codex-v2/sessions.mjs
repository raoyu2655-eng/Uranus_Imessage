import {context,project,changes,stamp} from './dynamic.mjs'
import {layout,signatureOf,reasonFor} from './history.mjs'
import {createHash} from 'node:crypto'
import {createAdapter} from './codex-v2.mjs'
const hash=x=>createHash('sha256').update(x).digest('hex')
export function sessions(connect,makePrompt,{limit=3,log=console.info,trialDefaults=true}={}){
  const pool=new Map(),busy=new Set()
  function close(){
    for(const s of pool.values()){s.controller.abort();s.worker.close()}
    pool.clear()
  }
  async function run(messages,opts={}){
    const {model,reasoningEffort}=opts
    const source=context(messages)
    const scope=source?.scope??opts.scope
    const ids=[scope?.account,scope?.role,scope?.chat]
    if(ids.some(x=>typeof x!=='string'||!x.trim()))throw Error('Missing isolated scope')
    const key=hash(JSON.stringify(ids))
    if(busy.has(key))throw Error('Session already busy')
    const full=makePrompt(messages)
    const effort=reasoningEffort||process.env.URANUS_CODEX_REASONING_EFFORT||'medium'
    const signature=hash(JSON.stringify([model,effort,scope.revision]))
    const span=layout(messages)
    const last=span?.last
    const old=pool.get(key)
    const view=project(messages,span,source?.data)
    const patch=changes(old?.dynamic,view.state)
    const current=signatureOf(view.messages,span)
    let reason=!old?'new-scope':!old.worker.ready()?'expired':old.signature!==signature?'settings-changed':
      reasonFor(old.expected,current)
    if(reason==='append'&&!patch)reason='dynamic-replaced'
    const reuse=reason==='append'
    const rotate=!!old&&['prefix-changed','suffix-changed','history-changed','dynamic-replaced'].includes(reason)
    if(rotate){
      const diff=explain(old.profile,profile(view.messages,span),old.expected,current)
      log('[U diff]',JSON.stringify({diff,clock:!source?.data?.clock?'absent':view.state?.clock?'masked':'unmasked',
        memory:!source?.data?.memory?'absent':view.state?.memory?'masked':'unmasked',dynamicReset:patch===null}))
    }
    if(!reuse&&!rotate){
      old?.worker.close();pool.delete(key)
      if(pool.size>=limit){
        const free=[...pool.keys()].find(k=>!busy.has(k))
        if(!free)throw Error('All trial workers busy')
        pool.get(free).worker.close();pool.delete(free)
      }
    }
    const worker=reuse||rotate?old.worker:createAdapter(connect,x=>x,{trialDefaults,trialPair:true,trialSession:true,log})
    const controller=new AbortController()
    const entry={worker,signature,controller}
    pool.delete(key);pool.set(key,entry);busy.add(key)
    try{
      const update=reuse&&Object.keys(patch).length?'Apply the following U updates at their original system slots. Replace the reminder clock and append only the provided memory data. Preserve all other instructions. '+JSON.stringify(patch)+'\n':''
      const prompt=reuse?update+'Continue the same U conversation under its existing instructions. New message: '+JSON.stringify({role:'user',content:last.content,name:last.name}):full
      const result=await worker.run(prompt,{...opts,signal:opts.signal?AbortSignal.any([controller.signal,opts.signal]):controller.signal,continuePair:reuse,rotateThread:rotate})
      if(controller.signal.aborted){worker.close();throw Object.assign(Error("Session reset"),{aborted:true})}
      entry.expected=signatureOf(view.messages,span,result)
      entry.dynamic=stamp(view.state)
      entry.profile=profile(view.messages,span,result)
      log('[U session]',JSON.stringify({continued:reuse,reason,updates:reuse?Object.keys(patch):[],sentBytes:Buffer.byteLength(prompt)}))
      return result
    }catch(e){worker.close();pool.delete(key);throw e}
    finally{busy.delete(key)}
  }
  return {run,close}
}

// Diagnostic fingerprints only. No text, custom tag names, IDs or hashes in logs.
const fixedTags=['消息格式与功能','定时提醒','记忆库','World_Info','Character','User','User_Choices','Phone_Call','线上聊天记录','瑞幸点单','麦当劳点单','查看手机','放歌','查岗','看屏幕','操控手机','联网搜索','引用回复','Generate_Image','send_emoji','小红书','instagram']
const tagRE=new RegExp('</?('+fixedTags.join('|')+')>','g')
function blocks(messages){
  const result=[]
  const add=(name,s,i)=>{
    if(!s)return
    const bytes=Buffer.byteLength(s)
    const shape=hash(s.replace(/\d+/g,'#'))
    result.push({name,i,bytes,shape,key:hash(s)})
  }
  for(const [i,m] of messages.entries()){
    const s=m.content
    let pos=0
    const stack=[]
    for(const tag of s.matchAll(tagRE)){
      if(result.length>=512)break
      add(stack.at(-1)??'other',s.slice(pos,tag.index),i)
      if(tag[0].startsWith('</')){
        if(stack.at(-1)===tag[1])stack.pop()
      }else if(stack.length<16)stack.push(tag[1])
      pos=tag.index+tag[0].length
    }
    add(result.length>=512?'other':stack.at(-1)??'other',s.slice(pos),i)
    if(result.length>=512)break
  }
  return result
}
export function profile(messages,span,answer){
  if(!span)return null
  const mid=messages.slice(span.head,answer===undefined?span.end-1:span.end)
  if(answer!==undefined)mid.push({role:'assistant',content:answer})
  return {prefix:blocks(messages.slice(0,span.head)),suffix:blocks(messages.slice(span.end)),
    history:mid.map(m=>({key:hash(JSON.stringify(m)),name:['assistant','user','system'].includes(m.role)?m.role:'other',bytes:Buffer.byteLength(m.content)}))}
}
export function explain(before,after,oldSig,newSig){
  if(!before||!after||!oldSig||!newSig)return {}
  const diff={}
  for(const key of ['prefix','suffix','history']){
    if(oldSig[key]===newSig[key])continue
    const a=before[key],b=after[key]
    let start=0,end=0
    const same=(x,y)=>x.key===y.key&&x.name===y.name&&x.i===y.i
    while(start<Math.min(a.length,b.length)&&same(a[start],b[start]))start++
    while(start+end<Math.min(a.length,b.length)&&same(a.at(-1-end),b.at(-1-end)))end++
    const old=a.slice(start,a.length-end),now=b.slice(start,b.length-end)
    const changed=old.length===now.length?old.flatMap((x,i)=>same(x,now[i])?[]:[x,now[i]]):[...old,...now]
    const groups=[...new Set(changed.map(x=>x.name))]
    diff[key]={first:start+1,groups:groups.length?groups:['structure'],oldCount:old.length,newCount:now.length,
      byteDelta:now.reduce((s,v)=>s+v.bytes,0)-old.reduce((s,v)=>s+v.bytes,0)}
    if(key==='history'){
      // Alignment describes matching positions only. It cannot prove why entries vanished.
      const shift=a.length-b.length
      const overlap=Math.min(a.length,b.length)
      const moved=a.slice(Math.max(shift,0)),target=b.slice(Math.max(-shift,0))
      let aligned=0,firstMismatch=null
      const roles=new Set()
      for(let i=0;i<overlap;i++){
        if(same(moved[i],target[i]))aligned++
        else{firstMismatch??=i+1;roles.add(moved[i].name);roles.add(target[i].name)}
      }
      Object.assign(diff[key],{shift,overlap,aligned,firstMismatch,roles:[...roles]})
    }else if(old.length===now.length){
      diff[key].parts=old.flatMap((x,i)=>same(x,now[i])?[]:[{group:x.name,byteDelta:now[i].bytes-x.bytes,digitsOnly:x.shape===now[i].shape}]).slice(0,8)
    }
    if(key!=='history'&&old.length&&old.length===now.length)
      diff[key].digitsOnly=old.every((x,i)=>x.shape===now[i].shape&&x.name===now[i].name)
  }
  return diff
}
