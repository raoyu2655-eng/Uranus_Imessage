import {matrix} from './matrix.mjs'
import {EventEmitter} from 'node:events'
import test from 'node:test'
import assert from 'node:assert/strict'
test('each profile has its own worker; same prompt and independent threads',async()=>{
 const starts=[],turns=[],logs=[]
 let workers=0
 class Fake extends EventEmitter{
   close(){this.closed=true}
   async call(method,p){
     if(method==='thread/start'){
       starts.push([workers,!!p.config,p.sandbox,p.ephemeral])
       return {thread:{id:'t'+starts.length,ephemeral:true}}
     }
     if(method==='thread/unsubscribe')return {status:'unsubscribed'}
     turns.push(p.input[0].text)
     const emit=(method,params)=>this.emit('notification',{method,params:{threadId:p.threadId,turnId:'a',...params}})
     emit('item/completed',{item:{type:'agentMessage',text:'OK1'}})
     emit('thread/tokenUsage/updated',{tokenUsage:{last:{inputTokens:100,cachedInputTokens:20}}})
     emit('turn/completed',{turn:{id:'a',status:'completed'}})
     return {turn:{id:'a'}}
   }
 }
 await matrix(async()=>{workers++;return new Fake()},JSON.stringify,s=>logs.push(s))
 assert.deepEqual(starts,[[1,true],[1,true],[2,false],[2,false]].map(a=>[...a,'read-only',true]))
 assert.equal(new Set(turns).size,1)
 assert.deepEqual(logs.slice(1).map(s=>JSON.parse(s).uncached),[80,80,80,80])
})
