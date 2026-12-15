import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {mock} from 'node:test'
import {sessions} from './sessions.mjs'
import {register} from './dynamic.mjs'
import {fingerprint,beginWindow,commitWindow} from './window.mjs'
mock.timers.enable({apis:['setTimeout','Date'],now:1000})
let thread=0,calls=0,rpc,limit=400000,used=153066
const logs=[]
class Fake extends EventEmitter{
 close(){this.closed=true}
 async call(method,p){
   if(method==='thread/start')return {thread:{id:String(++thread),ephemeral:true}}
   if(method==='thread/unsubscribe')return {status:'unsubscribed'}
   assert.equal(method,'turn/start')
   const id=String(++calls)
   const send=(method,x)=>this.emit('notification',{method,params:{turnId:id,threadId:p.threadId,...x}})
   send('thread/tokenUsage/updated',{tokenUsage:{last:{inputTokens:used,outputTokens:16},total:{inputTokens:9999999},modelContextWindow:limit}})
   send('item/completed',{item:{type:'agentMessage',text:'answer'}})
   send('turn/completed',{turn:{id,status:'completed'}})
   return {turn:{id}}
 }
}
const u=sessions(async()=>rpc=new Fake(),JSON.stringify,{log:(kind,s)=>{if(kind==='[U session]')logs.push(JSON.parse(s))}})
const history=[],disk=[]
async function turn(){
 const last={role:'user',content:'private'+calls}
 history.push(last)
 const data={fixed:'same',rendered:fingerprint(history),store:[],nonRecall:{recent:[]},recallHash:fingerprint('')}
 beginWindow(data,history,history,disk,false)
 const messages=[{role:'system',content:'x'.repeat(400000)+'<Chat_History>'},...history,{role:'system',content:'</Chat_History>'+'y'.repeat(99000)}]
 register(messages,{scope:{account:'a',role:'b',chat:'c'},data})
 const content=await u.run(messages)
 const assistant={role:'assistant',content}
 history.push(assistant)
 disk.push({...last,id:'u'+calls},{...assistant,id:'a'+calls})
 commitWindow(data.window,history,disk,content)
 return logs.at(-1)
}
try{
 assert.equal((await turn()).reason,'new-scope')
 for(const n of [1,2,3]){
   mock.timers.tick(3599000);used+=33000
   const log=await turn()
   assert.equal(log.gapMs,3599000)
   assert.equal(log.budget.mode,'dynamic')
   assert.equal(log.window,n);assert.equal(log.continued,true)
 }
 used=362000
 await turn()
 used=153066
 assert.equal((await turn()).window,'context-budget')
 mock.timers.tick(3600001)
 assert.equal((await turn()).expiredBy,'idle-timeout')
 rpc.close()
 limit=null
 assert.equal((await turn()).expiredBy,'disconnected')
 await turn();await turn()
 assert.equal((await turn()).window,'round-limit')
 assert.equal(calls,logs.length)
 assert.doesNotMatch(JSON.stringify(logs),/private/)
 console.log('PASS dynamic, idle, disconnected and fallback, 0 model calls')
}finally{u.close();mock.timers.reset()}
