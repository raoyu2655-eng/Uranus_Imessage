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

import {mkdtempSync,copyFileSync,writeFileSync,mkdirSync,rmSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'
test('installed auth dependency and offline check before live confirmation',t=>{
 const dir=mkdtempSync(join(tmpdir(),'u-affinity-test-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 const shell=readFileSync(new URL('./affinity.sh',import.meta.url),'utf8')
 assert.match(shell,/cp .*codex-session\/lifecycle\.mjs codex-session\//)
 assert.ok(shell.includes('node affinity.mjs --check')&&shell.indexOf('node affinity.mjs --check')<shell.indexOf('read -rp'))
 for(const f of ['affinity.mjs','codex-v2.mjs'])copyFileSync(new URL(f,import.meta.url),join(dir,f))
 writeFileSync(join(dir,'codex-auth.mjs'),"import {resetSessions} from './codex-session/lifecycle.mjs'; export class CodexRPC{constructor(){throw Error('secret')}}")
 writeFileSync(join(dir,'prompt.mjs'),'export const makePrompt=JSON.stringify')
 const run=mode=>spawnSync(process.execPath,['affinity.mjs',mode],{cwd:dir,encoding:'utf8'})
 const missing=run('--check')
 assert.equal(missing.status,1);assert.match(missing.stderr,/ERR_MODULE_NOT_FOUND/);assert.match(missing.stderr,/"turnAttempts":0/)
 mkdirSync(join(dir,'codex-session'))
 copyFileSync(new URL('./lifecycle.mjs',import.meta.url),join(dir,'codex-session/lifecycle.mjs'))
 const ready=run('--check')
 assert.equal(ready.status,0);assert.match(ready.stdout,/0 model calls/)
 const failed=run('--live')
 assert.equal(failed.status,1);assert.match(failed.stderr,/"stage":"connect"/);assert.doesNotMatch(failed.stderr,/secret/)
})

import {probe,safeFailure} from './affinity.mjs'
test('probe only reads account and limits, no account data logged',async()=>{
 for(const pct of [20,100,null]){
  const calls=[],reports=[]
  const ok=await probe(async()=>({call:async method=>{
   calls.push(method)
   return method==='account/read'?{account:{email:'private'}}:{rateLimits:{primary:{usedPercent:pct}}}
  },close(){calls.push('closed')}}),x=>reports.push(x))
  assert.equal(ok,pct===20)
  assert.deepEqual(calls,['account/read','account/rateLimits/read','closed'])
  assert.doesNotMatch(reports.join(''),/private/)
 }
})
for(const mode of ['failed','interrupted','completed','tool']){
 test('A response '+mode+' preserves safe error category without resubmission',async()=>{
  const status={}
  class Fake extends EventEmitter{
   close(){}
   async call(method){
    if(method==='thread/start')return {thread:{id:'private',ephemeral:true}}
    const send=(method,data)=>this.emit('notification',{method,params:{threadId:'private',turnId:'secret',...data}})
    setImmediate(()=>{
     if(mode==='tool')return send('item/started',{item:{type:'commandExecution'}})
     if(mode==='failed')send('error',{error:{message:'secret',codexErrorInfo:'usageLimitExceeded'},willRetry:false})
     send('turn/completed',{turn:{id:'secret',status:mode,error:mode==='failed'?{message:'secret',codexErrorInfo:{httpConnectionFailed:{httpStatusCode:429}}}:null}})
    })
    return {turn:{id:'secret'}}
   }
  }
  await assert.rejects(affinity(async()=>new Fake(),JSON.stringify,()=>assert.fail(),status),e=>{
   const d=safeFailure(e,status)
   assert.equal(d.stage,'response');assert.equal(d.phase,'A');assert.equal(d.turnAttempts,1)
   assert.equal(d.code,mode==='tool'?'TOOL_BLOCKED':'NO_ANSWER')
   if(mode==='failed'){assert.equal(d.failure.http,429);assert.equal(d.lastError.kind,'usageLimitExceeded')}
   assert.doesNotMatch(JSON.stringify(d),/secret|private/)
   return true
  })
 })
}

test('CLI --probe reaches account RPC after prompt validation and never starts a turn',t=>{
 const dir=mkdtempSync(join(tmpdir(),'u-probe-cli-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 for(const f of ['affinity.mjs','codex-v2.mjs'])copyFileSync(new URL(f,import.meta.url),join(dir,f))
 writeFileSync(join(dir,'prompt.mjs'),'export const makePrompt=JSON.stringify')
 writeFileSync(join(dir,'codex-auth.mjs'),`
 export class CodexRPC {
   async connect(){return this}
   async call(method){
     if(method==='account/read')return {account:process.argv[3]==='out'?null:{email:'private'}}
     if(method==='account/rateLimits/read')return {rateLimits:{primary:{usedPercent:5},secondary:{usedPercent:30}}}
     throw Error('unexpected call')
   }
   close(){}
 }`)
 const run=mode=>spawnSync(process.execPath,['affinity.mjs','--probe',mode],{cwd:dir,encoding:'utf8'})
 const ready=run('in')
 assert.equal(ready.status,0,ready.stderr)
 assert.deepEqual(JSON.parse(ready.stdout),{accountPresent:true,primary:5,secondary:30,modelCalls:0,gate:'OK'})
 const out=run('out')
 assert.equal(out.status,2);assert.match(out.stdout,/NO_ACCOUNT/)
})
