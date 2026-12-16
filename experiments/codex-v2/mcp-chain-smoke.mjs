import {captureNotes,generatedDiary,generatedMemo} from './notes.mjs'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {sessions,linkMcpU} from './sessions.mjs'
import {register} from './dynamic.mjs'
import {fingerprint,beginWindow,commitWindow} from './window.mjs'
let id=0,reply='ok',image=false,used=155047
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
  send('thread/tokenUsage/updated',{tokenUsage:{last:{inputTokens:used,outputTokens:23},modelContextWindow:258400}})
  send('item/completed',{item:{type:'agentMessage',text:reply}})
  send('turn/completed',{turn:{id:turnId,status:'completed'}})
  return {turn:{id:turnId}}
 }
}
const u=sessions(async()=>new Fake(),JSON.stringify,{log:(type,s)=>{if(type==='[U session]')logs.push(JSON.parse(s))}})
const sys=content=>({role:'system',content})
const history=Array.from({length:20},(_,i)=>({role:i%2?'assistant':'user',content:'private'+i}))
const disk=history.map((m,i)=>({...m,id:String(i)}))
const key='privateRole',mode='short',book='same'
const today=new Date(2026,10,4,12)
const date=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
let memo='privateInitial'
const diaries=[{file:'2026-11-01.md',date:'2026-11-01',text:'privateOld'}]
async function turn(rounds=0){
 const n=calls.length+1
 const mark='<麦当劳点单>'+(mode==='full'?'x'.repeat(3674):'')+'privateMenu</麦当劳点单>'
 const prefix=book+'p'.repeat(400000)+'<消息格式与功能>\n'+mark+'\n</消息格式与功能>\n<Chat_History>'
 const last={role:'user',content:(image?'[用户发来的图片] synthetic':'question')+n}
 history.push(last)
 const kept=history.slice(-21)
 const rows=[sys('z'.repeat(67000)),...kept]
 const floor=new Date(today)
 floor.setDate(floor.getDate()-3)
 const rowsNow=diaries.filter(d=>d.date>=date(floor))
 const diary=rowsNow.map(d=>d.text).join('\n')
 const memory='<记忆库>\n'+'y'.repeat(34000)+'<备忘录>'+memo+'</备忘录><日记>'+diary+'</日记><过往回忆>privateR'+n+'</过往回忆>\n</记忆库>'
 const data={fixed:'fixed',mcdMarks:[{mode,mark}],rendered:fingerprint(rows),store:[],nonRecall:{recent:[],memo:fingerprint(memo),diary:fingerprint(diary)},memory,recalled:true,recallHash:fingerprint(n)}
 captureNotes(data,key,rowsNow,3,today,date,{list:()=>diaries,load:file=>diaries.find(d=>d.file===file)?.text})
 beginWindow(data,history,kept,disk,false)
 const messages=[sys(prefix),...rows,sys('</Chat_History>\n\n'+memory)]
 register(messages,{image,scope:{account:'a',role:'b',chat:'c'},data})
 const chain=[...messages]
 reply=rounds?'[工具:点歌 {}]':'ok'
 let result=await u.run(messages)
 for(let i=0;i<rounds;i++){
  chain.push({role:'assistant',content:result},{role:'user',content:'secret-result-'+i})
  assert.ok(linkMcpU(messages,chain))
  reply=i+1===rounds?'played':'[工具:查询 {}]'
  result=await u.run(chain)
  assert.equal(logs.at(-1).reason,'mcp-result')
  assert.ok(calls.at(-1).includes('secret-result-'+i))
  assert.ok(calls.at(-1).length<500)
  if(i)assert.ok(!calls.at(-1).includes('secret-result-0'))
 }
 const answer={role:'assistant',content:result}
 history.splice(0,history.length,...kept,answer)
 disk.push({...last,id:'u'+n},{...answer,id:'a'+n})
 commitWindow(data.window,history,disk,answer.content)
 return logs.at(-1)
}
try{
 await turn(2)
 assert.equal((await turn()).continued,true)
 image=true
 assert.equal((await turn()).image,true)
 image=false
 const after=await turn()
 assert.equal(after.previousImage,true)
 assert.equal(after.continued,true)
 assert.equal(id,1)
 assert.doesNotMatch(JSON.stringify(logs),/secret-result|private|synthetic/)
 u.close()
 for(const mode of ['tamper','wrong-answer','expired','settings','budget','scope','replay','changed-chain','oversize']){
  const root=[{role:'user',content:'a'}]
  const scope={account:'one',role:'r',chat:'c'}
  register(root,{scope})
  used=mode==='budget'?255000:155047
  reply='call'
  await u.run(root)
  const chain=[...root,{role:'assistant',content:'call'},{role:'user',content:'result'}]
  const before=calls.length
  if(mode==='tamper')root[0].content='b'
  if(mode==='wrong-answer')chain[1].content='other'
  if(mode==='oversize')chain[2].content='x'.repeat(140000)
  if(['tamper','wrong-answer','oversize','budget'].includes(mode)){
    assert.equal(linkMcpU(root,chain),false)
  }else{
    assert.ok(linkMcpU(root,chain))
    if(mode==='expired')u.close()
    if(mode==='scope')scope.role='other'
    if(mode==='changed-chain')chain.at(-1).content='other'
    if(mode==='replay')await u.run(chain)
    await assert.rejects(u.run(chain,mode==='settings'?{model:'other'}:{}))
  }
  assert.equal(calls.length,before+(mode==='replay'?1:0))
  u.close()
 }
 console.log('PASS two MCP results, saved reply, image text, same thread and isolation')
}finally{u.close()}
