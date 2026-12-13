import {sessions} from './sessions.mjs'
import {EventEmitter} from 'node:events'
import test from 'node:test'
import assert from 'node:assert/strict'
for(const mode of ['ok','error','unknown','sameId','cancel']){
 test('session rotation '+mode,async()=>{
  const c=new AbortController(),turns=[],logs=[]
  let n=0,k=0
  class RPC extends EventEmitter{
   close(){this.closed=true}
   async call(m,p){
    if(m==='thread/unsubscribe'){
     assert.equal(p.threadId,'t1')
     if(mode==='cancel')c.abort()
     if(mode==='error')throw Error('unavailable')
     return {status:mode==='unknown'?'unknown':'unsubscribed'}
    }
    if(m==='thread/start'){
     assert.equal(p.config['features.shell_tool'],false)
     k++;return {thread:{id:mode==='sameId'?'t1':'t'+k,ephemeral:true}}
    }
    assert.equal(m,'turn/start')
    turns.push([p.threadId,p.input[0].text])
    const send=(method,data)=>this.emit('notification',{method,params:{threadId:p.threadId,turnId:'z',...data}})
    send('item/completed',{item:{type:'agentMessage',text:'reply'}})
    send('turn/completed',{turn:{id:'z',status:'completed'}})
    return {turn:{id:'z'}}
   }
  }
  const u=sessions(async()=>{n++;return new RPC()},JSON.stringify,{trialDefaults:false,log:(tag,v)=>logs.push(JSON.parse(v))})
  const opts={scope:{account:'a',role:'b',chat:'c'},signal:c.signal}
  const msg=content=>({role:'user',content})
  try{
   await u.run([msg('removed')],opts)
   const b=[msg('fresh')]
   const p=u.run(b,opts)
   if(mode==='cancel'||mode==='sameId'){
    await assert.rejects(p,mode==='cancel'?{aborted:true}:/ephemeral/)
    assert.equal(turns.length,1);return
   }
   await p
   assert.equal(n,mode==='ok'?1:2)
   assert.equal(logs.at(-1).continued,false);assert.equal(logs.at(-2).reused,mode==='ok')
   assert.deepEqual(turns[1],['t2',JSON.stringify(b)])
   await u.run([...b,{role:'assistant',content:'reply'},msg('next')],opts)
   assert.equal(turns[2][0],'t2');assert.equal(logs.at(-1).continued,true)
   assert.doesNotMatch(JSON.stringify(logs),/removed|fresh|reply/)
  }finally{u.close()}
 })
}
