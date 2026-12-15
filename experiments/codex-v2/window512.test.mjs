import {test} from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {run,sample} from './window512.mjs'
function fixture({limit=486400,wrong=false,compact=false,truncate=false,mismatch=false,quota=5,fail=false,allow=3}={}){
 let calls=0,starts=0,closed=0,asked=0
 const reports=[]
 class RPC extends EventEmitter{
  close(){closed++}
  async call(method,p){
   if(method==='account/read')return {account:{private:'secret'}}
   if(method==='account/rateLimits/read')return {rateLimits:{primary:{usedPercent:quota}}}
   if(method==='thread/start'){
    starts++
    assert.equal(p.config.model_context_window,512000)
    assert.equal(p.ephemeral,true);assert.equal(p.sandbox,'read-only')
    assert.equal(p.model,'gpt-6.3-astra')
    return {model:mismatch?'wrong':p.model,thread:{id:'thread',ephemeral:true}}
   }
   assert.equal(method,'turn/start')
   const input=[12000,291000,452000][calls++]
   const send=(method,data)=>this.emit('notification',{method,params:{threadId:'thread',turnId:'t',...data}})
   const answer=Array.from(p.input[0].text.matchAll(/^(?:START|MIDDLE|END)=(\w+)$/gm),m=>m[1]).join(' ')
   assert.equal(answer.length,26)
   if(fail)throw Error('secret')
   if(compact&&calls===2)send('thread/compacted',{})
   send('thread/tokenUsage/updated',{tokenUsage:{modelContextWindow:limit,last:{inputTokens:truncate?11000:input,cachedInputTokens:0}}})
   send('item/completed',{item:{type:'agentMessage',text:wrong?'secret':answer}})
   send('turn/completed',{turn:{id:'t',status:'completed'}})
   return {turn:{id:'t'}}
  }
 }
 return {go:()=>run(async()=>new RPC(),async()=>++asked<=allow,s=>reports.push(JSON.parse(s))),
  read:()=>({calls,starts,closed,asked,reports})}
}
test('isolated short, cross and near use measured input, not configured limit',async()=>{
 const f=fixture()
 assert.ok(await f.go())
 const {calls,closed,reports}=f.read()
 assert.equal(calls,3);assert.equal(closed,6)
 assert.deepEqual(reports.filter(x=>x.phase).map(x=>x.input),[12000,291000,452000])
 assert.doesNotMatch(JSON.stringify(reports),/secret|START=/)
 assert.ok(Buffer.byteLength(sample(4400).prompt)<1500000)
})
for(const [name,cfg,count] of [
 ['unchanged',{limit:258400},1],['missing',{limit:null},1],['wrong answer',{wrong:true},1],
 ['compaction',{compact:true},2],['truncated',{truncate:true},2],['quota',{quota:100},0],
 ['decline short',{allow:0},0],['decline cross',{allow:1},1],['decline near',{allow:2},2],
 ['small increase',{limit:350000},2]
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
