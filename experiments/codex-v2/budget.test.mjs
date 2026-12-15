import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,copyFileSync,mkdtempSync,rmSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {session} from './window-stage.mjs'
import {upgrade,meter} from './continuity-stage.mjs'
import {instrumentAdapter,instrumentSessions} from './errors-stage.mjs'
import {adapter,sessionCode,windowCode} from './budget-stage.mjs'
import {nextState,decide} from './budget.mjs'
for(const errors of [true,false])test('budget smoke with diagnostics '+errors,t=>{
 const dir=mkdtempSync(join(tmpdir(),'u-budget-'))
 t.after(()=>rmSync(dir,{force:true,recursive:true}))
 const file=n=>new URL(n+'.mjs',import.meta.url)
 const read=n=>readFileSync(file(n),'utf8')
 const write=(n,s)=>writeFileSync(join(dir,n+'.mjs'),s)
 for(const n of ['budget','budget-smoke','failure','dynamic','history','continuity'])copyFileSync(file(n),join(dir,n+'.mjs'))
 write('window',windowCode(upgrade(read('window'))))
 const a=read('codex-v2'),s=meter(session(read('sessions')))
 write('sessions',sessionCode(errors?instrumentSessions(s):s))
 write('codex-v2',adapter(errors?instrumentAdapter(a):a))
 execFileSync(process.execPath,['budget-smoke.mjs'],{cwd:dir,timeout:15000})
})
test('missing fields never extend fallback, compaction resets',()=>{
 const first=nextState(null,{limit:260000,input:153066,output:248},false,499809)
 assert.equal(decide(first,99679).used,153314)
 assert.equal(decide(first,99679).stop,undefined)
 assert.equal(decide({...first,limit:200000},99679).stop,'context-budget')
 assert.equal(decide(nextState(first,{limit:260000,input:30000,output:16},true,10000),100).stop,'compacted')
 for(const input of [null,undefined,-1,NaN,0]){
   const state=nextState(first,{limit:260000,input,output:0},true,100)
   assert.equal(decide(state,100).mode,'fallback')
 }
})
