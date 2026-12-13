import test from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {pair} from './pair.mjs'
import {createAdapter} from './codex-v2.mjs'
test('one ephemeral thread, second message contains neither book nor answer',async()=>{
 let starts=0,turns=0,code,closed=false
 const reports=[]
 class Fake extends EventEmitter{
   close(){closed=true}
   async call(method,p){
     if(method==='thread/start'){
       starts++;assert.equal(p.ephemeral,true)
       return {thread:{id:'pair',ephemeral:true}}
     }
     assert.equal(method,'turn/start');assert.equal(p.threadId,'pair')
     const text=p.input[0].text
     const id=String(++turns)
     if(turns===1){code=text.match(/label ([0-9a-f]{10})/)[1];assert.match(text,/Archive 519/)}
     else {assert.ok(!text.includes(code));assert.doesNotMatch(text,/Archive/)}
     const emit=(method,params)=>this.emit('notification',{method,params:{threadId:'pair',turnId:id,...params}})
     emit('item/completed',{item:{type:'agentMessage',text:turns===1?'OK1':code}})
     emit('thread/tokenUsage/updated',{tokenUsage:{last:{inputTokens:20000,cachedInputTokens:turns===1?0:19000}}})
     emit('turn/completed',{turn:{id,status:'completed'}})
     return {turn:{id}}
   }
 }
 await pair(async()=>new Fake(),JSON.stringify,s=>reports.push(JSON.parse(s)))
 assert.equal(starts,1);assert.equal(turns,2);assert.ok(closed)
 assert.equal(reports[1].uncached,1000);assert.ok(reports[1].matched)
})
test('continuation never silently falls back to a new thread',async()=>{
 const worker=createAdapter(async()=>assert.fail(),x=>x,{trialPair:true})
 await assert.rejects(worker.run('short',{continuePair:true}),/No matching/)
})
