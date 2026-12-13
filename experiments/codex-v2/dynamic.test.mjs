import test from 'node:test'
import assert from 'node:assert/strict'
import {layout,signatureOf,reasonFor} from './history.mjs'
import {changes,stamp,project} from './dynamic.mjs'
const sys=content=>({role:'system',content})
function frame(clock,body,book='2026-12-13 12:00'){
  const memory='<记忆库>\n'+body+'\n</记忆库>'
  const messages=[sys(book+'\n'+memory+'\n<Chat_History>'),{role:'user',content:'12:00'},sys('</Chat_History>\n<消息格式与功能>\n提醒 '+clock+'\n</消息格式与功能>')]
  const span=layout(messages)
  const view=project(messages,span,{clock,memory})
  return {signature:signatureOf(view.messages,span),state:view.state}
}
test('clock changes and exact append-only memory are delivered',()=>{
 const x=frame('12:00','a'),y=frame('12:01','a\nb')
 assert.equal(reasonFor(x.signature,y.signature),'append')
 assert.deepEqual(changes(stamp(x.state),y.state),{currentReminderTime:'12:01',appendMemory:'\nb'})
 assert.equal(reasonFor(x.signature,frame('12:01','a','2026-12-13 12:01').signature),'prefix-changed')
})
test('edits, deletions, ambiguous clocks, or missing metadata rebuild',()=>{
 const prev=stamp(frame('12:00','a\nb').state)
 for(const content of ['a','a\nc','a\nb2','<memo>a</memo>'])assert.equal(changes(prev,frame('12:00',content).state),null)
 assert.equal(changes(prev,{}),null)
 const m=[sys('<Chat_History>'),{role:'user',content:'12:01'},sys('</Chat_History>\n<消息格式与功能>12:01 12:01</消息格式与功能>')]
 assert.equal(project(m,layout(m),{clock:'12:01'}).state.clock,undefined)
 assert.deepEqual(project(m,layout(m),{}).messages,m)
})
import {checkUpdates} from './dynamic-live.mjs'
import {context} from './dynamic.mjs'
test('synthetic answers verify exact new time and both memories',async()=>{
 const results=[]
 await checkUpdates(async(_,messages)=>{
   const {clock,memory}=context(messages).data
   const labels=[...memory.matchAll(/[AB]=([0-9a-f]+)/g)].map(m=>m[1])
   return {content:labels.length===1?'OK1':[clock,...labels].join(' ')}
 },x=>results.push(x.matched))
 assert.deepEqual(results,[true,true])
 await assert.rejects(checkUpdates(async()=>({content:'OK1'}),()=>{}))
})
