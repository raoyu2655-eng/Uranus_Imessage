import {chatRaw,close} from './trial.mjs'
import assert from 'node:assert/strict'
const ask=i=>({role:'user',content:'SESSION_CHECK'+i})
const reply=i=>({role:'assistant',content:'reply'+i})
const book={role:'system',content:'Synthetic book'}
async function step(role,messages,n){
  const r=await chatRaw({url:'codex://v2-session',model:'gpt-6.3-astra'},messages,{trialScope:{account:'test',role,chat:'same'}})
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
}finally{close()}
