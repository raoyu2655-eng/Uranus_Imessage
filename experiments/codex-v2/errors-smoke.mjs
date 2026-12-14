// This file is run against the staged modules with a local fake RPC only.
import {strict as assert} from 'node:assert'
import {EventEmitter} from 'node:events'
import {sessions} from './codex-session/sessions.mjs'
import {register} from './codex-session/dynamic.mjs'
import {fingerprint,beginWindow,commitWindow} from './codex-session/window.mjs'
const logs=[],scope={account:'private',role:'private',chat:'private'}
let calls=0
class Fake extends EventEmitter{
 close(){this.closed=true}
 async call(method,p){
  if(method==='thread/start')return {thread:{id:'private',ephemeral:true}}
  assert.equal(method,'turn/start')
  calls++
  const id='turn'+calls
  const emit=(method,data)=>this.emit('notification',{method,params:{turnId:id,threadId:'private',...data}})
  if(calls===1){
   emit('item/completed',{item:{type:'agentMessage',text:'private'}})
   emit('turn/completed',{turn:{id,status:'completed'}})
  }else{
   const error={message:'private',codexErrorInfo:'contextWindowExceeded'}
   emit('error',{error,willRetry:false})
   emit('turn/completed',{turn:{id,status:'failed',error}})
  }
  return {turn:{id}}
 }
}
const u=sessions(async()=>new Fake(),JSON.stringify,{trialDefaults:false,log:(kind,s)=>logs.push([kind,JSON.parse(s)])})
try{
 const history=[],disk=[]
 for(let i=0;i<2;i++){
  history.push({role:'user',content:'private'+i})
  const data={fixed:'test',rendered:fingerprint(history),store:[],nonRecall:{recent:[]},recalled:false,recallHash:fingerprint('')}
  beginWindow(data,history,history,disk,false)
  const messages=[{role:'system',content:'x'.repeat(841000)+'<Chat_History>'},...history,{role:'system',content:'</Chat_History>'}]
  register(messages,{scope,data})
  if(!i){
   const content=await u.run(messages)
   history.push({role:'assistant',content})
   disk.push(...history.map((m,j)=>({...m,id:String(j)})))
   commitWindow(data.window,history,disk,content)
  }else await assert.rejects(u.run(messages),/No completed/)
 }
 assert.equal(calls,2)
 const [kind,d]=logs.at(-1)
 assert.equal(kind,'[U error]');assert.equal(d.failure.kind,'contextWindowExceeded')
 assert.equal(d.stage,'response');assert.equal(d.attempts,1);assert.equal(d.continued,true)
 assert.doesNotMatch(JSON.stringify(logs),/private/)
 console.log('PASS staged U V2 synthetic success and simulated failure, 0 model calls')
}finally{u.close()}
