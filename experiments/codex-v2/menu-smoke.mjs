import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {sessions} from './sessions.mjs'
import {register} from './dynamic.mjs'
import {fingerprint,beginWindow,commitWindow} from './window.mjs'
let id=0
const logs=[],calls=[]
class Fake extends EventEmitter{
 close(){this.closed=true}
 async call(method,p){
  if(method==='thread/start')return {thread:{id:String(++id),ephemeral:true}}
  if(method==='thread/unsubscribe')return {status:'unsubscribed'}
  assert.equal(method,'turn/start')
  calls.push(p.input[0].text)
  const turnId=String(calls.length)
  const send=(method,x)=>this.emit('notification',{method,params:{turnId,threadId:p.threadId,...x}})
  send('thread/tokenUsage/updated',{tokenUsage:{last:{inputTokens:155047,outputTokens:23},modelContextWindow:258400}})
  send('item/completed',{item:{type:'agentMessage',text:'ok'}})
  send('turn/completed',{turn:{id:turnId,status:'completed'}})
  return {turn:{id:turnId}}
 }
}
const u=sessions(async()=>new Fake(),JSON.stringify,{log:(type,s)=>{if(type==='[U session]')logs.push(JSON.parse(s))}})
const sys=content=>({role:'system',content})
const history=Array.from({length:20},(_,i)=>({role:i%2?'assistant':'user',content:'private'+i}))
const disk=history.map((m,i)=>({...m,id:String(i)}))
async function turn(mode,book='same',edited=false){
 const n=calls.length+1
 const mark='<麦当劳点单>'+(mode==='full'?'x'.repeat(3674):'')+'privateMenu</麦当劳点单>'
 const prefix=book+'p'.repeat(400000)+'<消息格式与功能>\n'+mark+'\n</消息格式与功能>\n<Chat_History>'
 const last={role:'user',content:'question'+n}
 history.push(last)
 const kept=history.slice(-21)
 const rows=[sys('z'.repeat(67000)),...kept]
 const memory='<记忆库>\n'+'y'.repeat(34000)+'<过往回忆>'+n+'</过往回忆>\n</记忆库>'
 const data={fixed:'fixed',mcdMarks:[{mode,mark}],rendered:fingerprint(rows),store:[],nonRecall:{recent:[]},memory,recalled:true,recallHash:fingerprint(n)}
 if(edited)disk[0].content='removed'
 beginWindow(data,history,kept,disk,false)
 const messages=[sys(prefix),...rows,sys('</Chat_History>\n\n'+memory)]
 register(messages,{scope:{account:'a',role:'b',chat:'c'},data})
 const answer={role:'assistant',content:await u.run(messages)}
 history.splice(0,history.length,...kept,answer)
 disk.push({...last,id:'u'+n},{...answer,id:'a'+n})
 commitWindow(data.window,history,disk,answer.content)
 return logs.at(-1)
}
try{
 await turn('full')
 const short=await turn('short')
 assert.equal(short.menu.to,'short')
 assert.equal(short.continued,true)
 assert.equal(short.delta.savedBytes,short.tailBytes-short.sentBytes)
 assert.ok(calls.at(-1).includes('privateMenu')&&!calls.at(-1).includes('xxxxx'))
 assert.deepEqual(short.memoryChanges,['recall-selection'])
 console.log(JSON.stringify({menu:short.menu,tailBytes:short.tailBytes,sentBytes:short.sentBytes}))
 const full=await turn('full')
 assert.equal(full.menu.to,'full')
 assert.ok(calls.at(-1).includes('xxxxx'))
 assert.equal((await turn('short','changed')).window,'prefix')
 assert.equal((await turn('full','changed',true)).window,'archive-or-edit')
 assert.equal((await turn('pending','changed')).window,'prefix')
 assert.equal(id,4)
 assert.doesNotMatch(JSON.stringify(logs),/privateMenu/)
 console.log('PASS menu switching and reset guards, 0 model calls')
}finally{u.close()}
