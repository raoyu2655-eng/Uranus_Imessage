import {createAdapter} from './codex-v2.mjs'
import {EventEmitter} from 'node:events'
import test from 'node:test'
import assert from 'node:assert/strict'
function fixture(){
  const seen=[],logs=[]
  class Mock extends EventEmitter{
    close(){this.closed=true;this.emit('closed')}
    async call(method,p){
      if(method==='thread/start')return {thread:{id:'t'+seen.length,ephemeral:p.ephemeral}}
      if(method==='thread/unsubscribe')return {status:'unsubscribed'}
      const text=p.input[0].text
      seen.push(text)
      if(text==='wait')return {turn:{id:'turn'}}
      const notify=(method,params)=>this.emit('notification',{method,params:{turnId:'turn',threadId:p.threadId,...params}})
      const item={id:'msg',type:'agentMessage',phase:'final_answer'}
      notify('item/started',{item})
      notify('item/agentMessage/delta',{threadId:'foreign',itemId:'msg',delta:'foreign'})
      notify('item/agentMessage/delta',{itemId:'msg',delta:text})
      notify('item/completed',{item:{...item,text}})
      notify('thread/tokenUsage/updated',{tokenUsage:{last:{inputTokens:100,cachedInputTokens:80},total:{inputTokens:500}}})
      notify('turn/completed',{turn:{status:'completed',id:'turn'}})
      return {turn:{id:'turn'}}
    }
  }
  return {...createAdapter(async()=>new Mock(),x=>x,{log:(_,s)=>logs.push(JSON.parse(s))}),seen,logs}
}
test('new thread and exact prompt on reused worker, filter foreign deltas',async()=>{
 const f=fixture(),d=[]
 for(const s of ['A','B'])assert.equal(await f.run(s,{onDelta:x=>d.push(x)}),s)
 assert.deepEqual(d,['A','B']);assert.deepEqual(f.seen,d)
 assert.deepEqual(f.logs.map(l=>[l.reused,l.hit]),[[false,80],[true,80]])
 f.close()
})
test('concurrent requests do not share busy worker',async()=>{
 const f=fixture()
 assert.deepEqual(await Promise.all([f.run('A'),f.run('B')]),['A','B'])
 assert.ok(f.logs.every(l=>!l.reused))
 f.close()
})
test('abort never returns partial answer',async()=>{
 const f=fixture(),c=new AbortController()
 const p=f.run('wait',{signal:c.signal})
 setImmediate(()=>c.abort())
 await assert.rejects(p,{aborted:true});f.close()
})
