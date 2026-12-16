import {test} from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {run} from './window1m.mjs'
function fixture({limit=950000,wrong=false,compact=false,mismatch=false,quota=5,fail=false,allow=3}={}){
 let calls=0,starts=0,closed=0,asked=0
 const reports=[]
 class RPC extends EventEmitter{
  close(){closed++}
  async call(method,p){
   if(method==='account/read')return {account:{private:'secret'}}
   if(method==='account/rateLimits/read')return {rateLimits:{primary:{usedPercent:quota}}}
   if(method==='thread/start'){
    starts++
    assert.equal(p.config.model_context_window,1000000)
    assert.equal(p.ephemeral,true);assert.equal(p.sandbox,'read-only')
    assert.equal(p.model,'gpt-6.3-astra')
    return {model:mismatch?'wrong':p.model,thread:{id:'thread',ephemeral:true}}
   }
   assert.equal(method,'turn/start')
   calls++;const input=11543
   const send=(method,data)=>this.emit('notification',{method,params:{threadId:'thread',turnId:'t',...data}})
   assert.equal(p.effort,'low')
   assert.ok(p.input[0].text.length<200)
   const answer=p.input[0].text.split('\n').at(-1)
   assert.match(answer,/^CHECK_[a-f0-9]{10}$/)
   if(fail)throw Error('secret')
   if(compact)send('thread/compacted',{})
   send('thread/tokenUsage/updated',{tokenUsage:{modelContextWindow:limit,last:{inputTokens:input,cachedInputTokens:0}}})
   send('item/completed',{item:{type:'agentMessage',text:wrong?'secret':answer}})
   send('turn/completed',{turn:{id:'t',status:'completed'}})
   return {turn:{id:'t'}}
  }
 }
 return {go:()=>run(async()=>new RPC(),async()=>++asked<=allow,s=>reports.push(JSON.parse(s))),
  read:()=>({calls,starts,closed,asked,reports})}
}
test('one short call only, no long capacity claim or content logged',async()=>{
 const f=fixture()
 assert.ok(await f.go())
 const {calls,closed,reports,asked}=f.read()
 assert.equal(calls,1);assert.equal(closed,2);assert.equal(asked,1)
 assert.equal(reports.at(-1).outcome,'REPORTED_ONLY')
 assert.doesNotMatch(JSON.stringify(reports),/secret|CHECK_/)
})
for(const [name,cfg,count] of [
 ['unchanged',{limit:486400},1],['missing',{limit:null},1],['wrong answer',{wrong:true},1],
 ['compaction',{compact:true},1],['quota',{quota:100},0],['decline',{allow:0},0]
])test(name+' stops before further calls',async()=>{
 const f=fixture(cfg);assert.equal(await f.go(),false);assert.equal(f.read().calls,count)
})
test('wrong model or RPC failure never resubmits',async()=>{
 for(const cfg of [{mismatch:true},{fail:true}]){
  const f=fixture(cfg)
  await assert.rejects(f.go())
  assert.equal(f.read().calls,cfg.fail?1:0)
  assert.equal(f.read().closed,2)
 }
})
