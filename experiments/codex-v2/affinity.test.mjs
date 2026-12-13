import test from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {affinity} from './affinity.mjs'
for(const mode of ['changed','same','absent','missingUsage']){
 test('isolated affinity '+mode,async()=>{
  let starts=0,closed=false,code
  const seen=[],reports=[]
  class Fake extends EventEmitter{
   close(){closed=true}
   async call(method,p){
    if(method==='thread/start'){
     assert.equal(p.config['features.shell_tool'],false)
     assert.equal(p.ephemeral,true)
     starts++
     return {thread:{id:'private'+starts,ephemeral:true,sessionId:mode==='absent'?undefined:'private'+(mode==='same'?0:starts)}}
    }
    if(method==='thread/unsubscribe')return {status:'unsubscribed'}
    const text=p.input[0].text
    if(!seen.length)code=text.match(/label ([0-9a-f]{10})/)[1]
    seen.push(text)
    const id='turn'+seen.length
    assert.equal(p.threadId,seen.length===1?'private1':'private2')
    const send=(method,data)=>this.emit('notification',{method,params:{threadId:p.threadId,turnId:id,...data}})
    send('item/completed',{item:{type:'agentMessage',text:seen.length===3?code:'OK1'}})
    if(mode!=='missingUsage')send('thread/tokenUsage/updated',{tokenUsage:{last:{inputTokens:13000,cachedInputTokens:seen.length===3?12000:0}}})
    send('turn/completed',{turn:{id,status:'completed'}})
    return {turn:{id}}
   }
  }
  const run=affinity(async()=>new Fake(),JSON.stringify,s=>reports.push(JSON.parse(s)))
  if(mode==='missingUsage'){await assert.rejects(run);assert.equal(seen.length,1);return}
  await run
  assert.ok(closed);assert.equal(starts,2);assert.equal(seen.length,3)
  assert.equal(seen[0],seen[1]);assert.ok(!seen[2].includes(code))
  assert.equal(reports[1].sessionChanged,mode==='absent'?null:mode==='changed')
  assert.doesNotMatch(JSON.stringify(reports),new RegExp('private|Shelf|'+code))
 })
}
