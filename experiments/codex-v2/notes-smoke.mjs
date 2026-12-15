import {captureNotes,generatedDiary,generatedMemo} from './notes.mjs'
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
const key='privateRole',mode='short',book='same'
const today=new Date(2026,10,4,12)
const date=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
let memo='privateInitial'
const diaries=[{file:'2026-11-01.md',date:'2026-11-01',text:'privateOld'}]
async function turn(){
 const n=calls.length+1
 const mark='<麦当劳点单>'+(mode==='full'?'x'.repeat(3674):'')+'privateMenu</麦当劳点单>'
 const prefix=book+'p'.repeat(400000)+'<消息格式与功能>\n'+mark+'\n</消息格式与功能>\n<Chat_History>'
 const last={role:'user',content:'question'+n}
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
 register(messages,{scope:{account:'a',role:'b',chat:'c'},data})
 const answer={role:'assistant',content:await u.run(messages)}
 history.splice(0,history.length,...kept,answer)
 disk.push({...last,id:'u'+n},{...answer,id:'a'+n})
 commitWindow(data.window,history,disk,answer.content)
 return logs.at(-1)
}
try{
 await turn()
 generatedMemo(key,memo,'privateNew');memo='privateNew'
 const entry={file:'2026-11-04.md',text:'privateDiary',date:'2026-11-04'}
 diaries.push(entry)
 generatedDiary(key,entry.file,entry.text)
 const second=await turn()
 assert.equal(second.continued,true)
 assert.deepEqual(second.memoryChanges,['memo-auto','diary-new','recall-selection'])
 assert.deepEqual(second.delta.fields,['memo','diary','recall'])
 assert.ok(calls[1].includes(memo)&&calls[1].includes(entry.text)&&!calls[1].includes('privateInitial'))
 assert.ok(second.sentBytes<3000)
 console.log(JSON.stringify({tailBytes:second.tailBytes,sentBytes:second.sentBytes,changes:second.memoryChanges}))
 today.setDate(5)
 const third=await turn()
 assert.ok(third.memoryChanges.includes('diary-expired'))
 assert.ok(!calls[2].includes('privateOld'))
 memo='manual'
 assert.equal((await turn()).window,'memo-changed')
 entry.text='manualEdit'
 assert.equal((await turn()).window,'diary-changed')
 diaries.pop()
 assert.equal((await turn()).window,'diary-changed')
 assert.doesNotMatch(JSON.stringify(logs),/private|manual/)
 console.log('PASS generated notes, rollover, manual edit and deletion, 0 model calls')
}finally{u.close()}
