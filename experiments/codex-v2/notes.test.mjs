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
import {captureNotes,generatedMemo,authorize,changedSections,sectionHashes} from './notes.mjs'
import {windowNotes,deltaNotes,sessionNotes,writer} from './notes-stage.mjs'
import {fingerprint} from './window.mjs'
import {sessionsCode,promptCode} from './menu-stage.mjs'
for(const errors of [true,false])test('notes smoke with diagnostics '+errors,t=>{
 const dir=mkdtempSync(join(tmpdir(),'u-budget-'))
 t.after(()=>rmSync(dir,{force:true,recursive:true}))
 const file=n=>new URL(n+'.mjs',import.meta.url)
 const read=n=>readFileSync(file(n),'utf8')
 const write=(n,s)=>writeFileSync(join(dir,n+'.mjs'),s)
 for(const n of ['notes','notes-smoke','recent','recent-smoke','menu','menu-smoke','budget','budget-smoke','delta','delta-smoke','failure','dynamic','history','continuity'])copyFileSync(file(n),join(dir,n+'.mjs'))
 write('budget-smoke',read('budget-smoke').replace('used=362000','used=390000'))
 write('window',windowNotes(windowRecent(windowCode(upgrade(read('window'))))))
 write('delta',deltaNotes(deltaRecent(read('delta'))))
 const a=read('codex-v2'),s=meter(session(read('sessions')))
 write('sessions',sessionNotes(sessionsCode(stageDelta(sessionCode(errors?instrumentSessions(s):s)))))
 write('codex-v2',adapter(errors?instrumentAdapter(a):a))
 execFileSync(process.execPath,['notes-smoke.mjs'],{cwd:dir,timeout:15000,stdio:'inherit'})
})
function state(key,text){
 const data={}
 captureNotes(data,key,[],0,new Date(),()=>'',null)
 return {memory:{notes:data.notes,memo:fingerprint(text)}}
}
test('automatic memo receipts must span exact consecutive values and match scope',()=>{
 const a=state('alice','a'),b=state('bob','a')
 generatedMemo('alice','a','b')
 generatedMemo('alice','b','c')
 assert.equal(authorize(a,state('alice','c')).memo,true)
 assert.equal(authorize(b,state('bob','c')).memo,undefined)
 assert.equal(authorize(a,state('alice','manual')).memo,undefined)
 generatedMemo('alice','manual','d')
 assert.equal(authorize(a,state('alice','d')).memo,undefined)
})
test('expired diary requires intact original, same window and a later day',()=>{
 const row={date:'2026-11-01',file:'2026-11-01.md',text:'before'}
 const before={},after={}
 const local=d=>d.toISOString().slice(0,10)
 captureNotes(before,'roll',[row],3,new Date('2026-11-04T12:00Z'),local,null)
 captureNotes(after,'roll',[],3,new Date('2026-11-05T12:00Z'),local,{list:()=>[row],load:()=>row.text})
 const check=()=>authorize({memory:before},{memory:after},after).diary
 assert.equal(check(),'diary-expired')
 row.text='edited';assert.equal(check(),undefined)
 row.text='';assert.equal(check(),undefined)
})
test('ambiguous, nested, or altered templates do not produce a partial update',()=>{
 const old=sectionHashes('<我的日记>a</我的日记>')
 assert.deepEqual(changedSections(old,'<我的日记>b</我的日记>'),{diary:'<我的日记>b</我的日记>'})
 assert.equal(changedSections(old,'new<我的日记>b</我的日记>'),undefined)
 assert.equal(sectionHashes('<日记>x</日记><我的日记>y</我的日记>'),undefined)
 assert.equal(sectionHashes('<日记><备忘录>x</备忘录></日记>'),undefined)
})
test('writer records successful writes only, preserving original calls',()=>{
 const body=writer(`  const before = lineCount(readMemo(key));
  writeMemo(key, text);
  const file = writeDiary(key, localDate(now), text);`).split('\n').slice(1).join('\n')
 const run=new Function('key','text','readMemo','writeMemo','writeDiary','noteMemoU','noteDiaryU','const lineCount=x=>x.length,now=1,localDate=()=>1;'+body)
 for(const ok of [false,true]){
   const calls=[]
   run('k','next',()=> 'old',()=>ok,()=>ok?'d.md':null,(...a)=>calls.push(a),(...a)=>calls.push(a))
   assert.deepEqual(calls,ok?[['k','old','next'],['k','d.md','next']]:[])
 }
})
