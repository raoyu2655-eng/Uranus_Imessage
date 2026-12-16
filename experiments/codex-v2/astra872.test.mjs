import test from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {mkdtempSync,readFileSync,writeFileSync,rmSync,copyFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {adapter} from './budget-stage.mjs'
import {instrumentAdapter} from './errors-stage.mjs'
import {stage,change} from './astra872.mjs'
const src=readFileSync(new URL('./codex-v2.mjs',import.meta.url),'utf8')
test('reject conflicting configuration and missing usage meter',()=>{
 assert.throws(()=>change(src,'--apply'))
 assert.throws(()=>change(adapter(src)+'//model_context_window','--apply'))
})
for(const diagnostics of [true,false])test('872K install and exact rollback, diagnostics '+diagnostics,async t=>{
 const dir=mkdtempSync(join(tmpdir(),'astra872-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 copyFileSync(new URL('./failure.mjs',import.meta.url),join(dir,'failure.mjs'))
 const file=join(dir,'adapter.mjs'),base=adapter(diagnostics?instrumentAdapter(src):src)
 writeFileSync(file,base)
 stage(file,'--check')
 assert.equal(readFileSync(file,'utf8'),base)
 stage(file,'--apply');stage(file,'--apply')
 const {createAdapter}=await import(file)
 for(const trialDefaults of [true,false])for(const model of ['gpt-6.3-astra','gpt-6-astra','gpt-6-luna','codex-default']){
  const target=model==='gpt-6.3-astra'
  let starts=0,turns=0
  class RPC extends EventEmitter{
   close(){}
   async call(method,p){
    if(method==='thread/start'){
     starts++
     assert.equal(p.config?.model_context_window,target?872000:undefined)
     assert.equal(p.config?.['features.shell_tool'],trialDefaults?undefined:false)
     assert.equal(p.sandbox,'read-only')
     return {thread:{id:'a',ephemeral:true}}
    }
    assert.equal(method,'turn/start');assert.equal(p.effort,'low')
    const id='t'+(++turns)
    const emit=(method,data)=>this.emit('notification',{method,params:{threadId:'a',turnId:id,...data}})
    emit('thread/tokenUsage/updated',{tokenUsage:{modelContextWindow:target&&turns===1?828400:258400,last:{inputTokens:100,outputTokens:1}}})
    emit('item/completed',{item:{type:'agentMessage',text:'ok'}})
    emit('turn/completed',{turn:{status:'completed',id}})
    return {turn:{id}}
   }
  }
  const w=createAdapter(async()=>new RPC(),x=>x,{trialDefaults,trialSession:true,trialPair:true,log:()=>{}})
  for(const continuePair of [false,true]){
   assert.equal(await w.run('test',{model,reasoningEffort:'low',continuePair}),'ok')
   assert.equal(w.stats().limit,target&&!continuePair?828400:258400)
  }
  w.close();assert.equal(starts,1);assert.equal(turns,2)
 }
 stage(file,'--undo')
 assert.equal(readFileSync(file,'utf8'),base)
})
