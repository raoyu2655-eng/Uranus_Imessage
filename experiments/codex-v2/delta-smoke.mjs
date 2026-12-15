// Exercise installed session, adapter and window guards with synthetic data only.
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {sessions} from './sessions.mjs'
import {register} from './dynamic.mjs'
import {fingerprint,beginWindow,commitWindow} from './window.mjs'
const user=content=>({role:'user',content}),reply=content=>({role:'assistant',content}),sys=content=>({role:'system',content})
const logs=[],requests=[]
let id=0
class Fake extends EventEmitter{
 close(){this.closed=true}
 async call(method,p){
  if(method==='thread/start')return {thread:{id:String(++id),ephemeral:true}}
  if(method==='thread/unsubscribe')return {status:'unsubscribed'}
  assert.equal(method,'turn/start')
  requests.push(p.input[0].text)
  const turnId='t'+requests.length
  const send=(method,d)=>this.emit('notification',{method,params:{threadId:p.threadId,turnId,...d}})
  send('thread/tokenUsage/updated',{tokenUsage:{last:{inputTokens:153066+requests.length*1500,outputTokens:25},modelContextWindow:258400}})
  send('item/completed',{item:{type:'agentMessage',text:'privateanswer'}})
  send('turn/completed',{turn:{id:turnId,status:'completed'}})
  return {turn:{id:turnId}}
 }
}
const u=sessions(async()=>new Fake(),JSON.stringify,{log:(type,s)=>{if(type==='[U session]')logs.push(JSON.parse(s))}})
const history=Array.from({length:20},(_,i)=>(i%2?reply:user)('privatehistory'+i))
const disk=history.map((m,i)=>({...m,id:'m'+i}))
const fixed=sys('privatebook'+'编'.repeat(133333)+'<Chat_History>')
async function turn(n,edit=false){
 const last=user('new'+n)
 history.push(last)
 const kept=history.slice(-21)
 const rendered=[...kept.slice(0,-2),sys('privatedepth'+'词'.repeat(22222)),...kept.slice(-2)]
 const recall='newrecall'+n
 const memory='<记忆库>\n<近期>privatestatic'+'文'.repeat(10300)+'</近期>\n<过往回忆>'+recall+'</过往回忆>\n</记忆库>'
 const data={fixed:'fixed',rendered:fingerprint(rendered),store:[],nonRecall:{recent:[]},memory,recalled:true,recallHash:fingerprint(recall)}
 if(edit)disk[0].content='deleted'
 beginWindow(data,history,kept,disk,false)
 const messages=[fixed,...rendered,sys('</Chat_History>\n\n'+memory)]
 register(messages,{scope:{account:'a',role:'b',chat:'c'},data})
 const result=await u.run(messages)
 const a=reply(n===2?'normalized':result)
 history.splice(0,history.length,...kept,a)
 disk.push({...last,id:'u'+n},{...a,id:'a'+n})
 commitWindow(data.window,history,disk,result)
 return logs.at(-1)
}
try{
 const first=await turn(1)
 for(let n=2;n<=4;n++){
  const r=await turn(n)
  assert.equal(r.continued,true)
  assert.equal(r.delta.kept,19)
  assert.equal(r.delta.replyReused,n!==3)
  assert.deepEqual(r.delta.fields,['recall'])
  assert.equal(r.delta.savedBytes,r.tailBytes-r.sentBytes)
  assert.ok(r.sentBytes<2500)
  const prompt=requests.at(-1)
  assert.doesNotMatch(prompt,/privatebook|privatehistory|privatedepth|privatestatic|privateanswer/)
  const payload=JSON.parse(prompt.split('\n').at(-1))
  assert.equal(payload.newUser.content,'new'+n)
  assert.equal(payload.suffix.changes.recall,'<过往回忆>newrecall'+n+'</过往回忆>')
  assert.deepEqual(payload.systemAfter,[19])
  if(n===3)assert.deepEqual(payload.previousAssistant,reply('normalized'))
  if(n===2)console.log(JSON.stringify({firstBytes:first.sentBytes,refreshBytes:r.tailBytes,deltaBytes:r.sentBytes}))
 }
 const reset=await turn(5,true)
 assert.equal(reset.continued,false)
 assert.equal(reset.window,'archive-or-edit')
 assert.equal(reset.delta,undefined)
 assert.equal(id,2)
 assert.equal(requests.length,5)
 assert.doesNotMatch(JSON.stringify(logs),/private|newrecall|normalized/)
 console.log('PASS verified rolling delta, edits reset, 0 model calls')
}finally{u.close()}
