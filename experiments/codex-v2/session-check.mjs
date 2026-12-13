import {capture,register,context} from './dynamic.mjs'
import {chatRaw,close} from './trial.mjs'
import {readFileSync,writeFileSync} from 'node:fs'
import {scopeFromMeta} from './history.mjs'
import assert from 'node:assert/strict'
const ask=i=>({role:'user',content:'SESSION_CHECK'+i})
const reply=i=>({role:'assistant',content:'reply'+i})
const book={role:'system',content:'Synthetic book'}
async function step(role,messages,n){
  const r=await chatRaw({url:context(messages)?'codex://local':'codex://v2-session',codexSessionV2:true,model:'gpt-6.3-astra'},messages,{trialScope:scopeFromMeta({userId:'test',roleId:role,sessionId:'same'})})
  assert.equal(r.content,'reply'+n)
}
try{
 const a=[book,ask(1)]
 await step('A',a,1)
 await step('B',[book,ask(1),reply(1),ask(1)],1)
 await step('A',[...a,reply(1),ask(2)],2)
 await step('A',[...a,reply(1),ask(2),reply(2),ask(3)],3)
 await step('A',[{...book,content:'Changed'},...a.slice(1),reply(1),ask(2),reply(2),ask(3),reply(3),ask(1)],1)
 await step('A',a,1)
 console.log('PASS U session: scope, three turns, changed book, truncated history')
 const source=readFileSync('prompt.js','utf8')
 const merge=source.match(/^export function mergeAdjacent\(messages\) \{[\s\S]*?^\}/m)?.[0]
 if(!merge)throw Error('Unrecognized U mergeAdjacent')
 writeFileSync('merge.mjs',merge,{flag:'wx'})
 const {mergeAdjacent}=await import('./merge.mjs')
 const sys=content=>({role:'system',content})
 const build=(history,format='Fixed format')=>mergeAdjacent([
   sys('World_Info'),sys('<Chat_History>'),...history,sys('</Chat_History>'),sys(format)
 ])
 await step('C',build([ask(1)]),1)
 await step('C',build([ask(1),reply(1),ask(2)]),2)
 await step('C',build([ask(1),reply(1),ask(2),reply(2),ask(1)],'Fixed format 12:01'),1)
 console.log('PASS U history: merged tags, suffix preserved, time update rebuilt')
 const dynamic=(history,time,body)=>{
   const c=capture()
   const messages=mergeAdjacent([
     sys('Fixed book 12:00'),sys(c.memory('<记忆库>\n'+body+'\n</记忆库>')),
     sys('<Chat_History>'),...history,sys('</Chat_History>'),
     sys('<消息格式与功能>提醒 '+c.clock(time)+'</消息格式与功能>')
   ])
   register(messages,{scope:scopeFromMeta({userId:'test',roleId:'D',sessionId:'same'}),data:c.data})
   return messages
 }
 await step('D',dynamic([ask(1)],'12:00','first'),1)
 await step('D',dynamic([ask(1),reply(1),ask(2)],'12:01','first\nsecond'),2)
 await step('D',dynamic([ask(1),reply(1),ask(2),reply(2),ask(1)],'12:02','second'),1)
 console.log('PASS U dynamic: clock and appended memory, memory deletion rebuilt')
}finally{close()}
