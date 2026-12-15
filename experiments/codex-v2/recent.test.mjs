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
import {stageDelta} from './delta-stage.mjs'
import {windowRecent,deltaRecent} from './recent-stage.mjs'
import {recentProof,expiredOnly} from './recent.mjs'
import {sessionsCode,promptCode} from './menu-stage.mjs'
for(const errors of [true,false])test('recent smoke with diagnostics '+errors,t=>{
 const dir=mkdtempSync(join(tmpdir(),'u-budget-'))
 t.after(()=>rmSync(dir,{force:true,recursive:true}))
 const file=n=>new URL(n+'.mjs',import.meta.url)
 const read=n=>readFileSync(file(n),'utf8')
 const write=(n,s)=>writeFileSync(join(dir,n+'.mjs'),s)
 for(const n of ['recent','recent-smoke','menu','menu-smoke','budget','budget-smoke','delta','delta-smoke','failure','dynamic','history','continuity'])copyFileSync(file(n),join(dir,n+'.mjs'))
 write('budget-smoke',read('budget-smoke').replace('used=362000','used=390000'))
 write('window',windowRecent(windowCode(upgrade(read('window')))))
 write('delta',deltaRecent(read('delta')))
 const a=read('codex-v2'),s=meter(session(read('sessions')))
 write('sessions',sessionsCode(stageDelta(sessionCode(errors?instrumentSessions(s):s))))
 write('codex-v2',adapter(errors?instrumentAdapter(a):a))
 execFileSync(process.execPath,['recent-smoke.mjs'],{cwd:dir,timeout:15000,stdio:'inherit'})
 execFileSync(process.execPath,['menu-smoke.mjs'],{cwd:dir,timeout:15000,stdio:'inherit'})
 execFileSync(process.execPath,['delta-smoke.mjs'],{cwd:dir,timeout:15000,stdio:'inherit'})
 execFileSync(process.execPath,['budget-smoke.mjs'],{cwd:dir,timeout:15000})
})
test('boundary, changed selection, clock rollback and edited source',()=>{
 const at=(cutoff,values,days=3)=>({store:['a','b'],selection:recentProof({enabled:true,days},cutoff+days*86400000,values.map(timestamp=>({timestamp})),JSON.stringify)})
 const old=at(100,[200,100])
 assert.ok(expiredOnly(old,at(101,[200])))
 assert.ok(expiredOnly(old,at(201,[])))
 for(const next of [at(100,[200]),at(99,[200]),at(101,[]),at(101,[201]),at(101,[200],4),{...at(101,[200]),store:['a','edit']},{}])assert.equal(expiredOnly(old,next),false)
})
