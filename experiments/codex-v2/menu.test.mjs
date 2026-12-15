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
import {menuFrame} from './menu.mjs'
import {sessionsCode,promptCode} from './menu-stage.mjs'
for(const errors of [true,false])test('menu smoke with diagnostics '+errors,t=>{
 const dir=mkdtempSync(join(tmpdir(),'u-budget-'))
 t.after(()=>rmSync(dir,{force:true,recursive:true}))
 const file=n=>new URL(n+'.mjs',import.meta.url)
 const read=n=>readFileSync(file(n),'utf8')
 const write=(n,s)=>writeFileSync(join(dir,n+'.mjs'),s)
 for(const n of ['menu','menu-smoke','budget','budget-smoke','delta','delta-smoke','failure','dynamic','history','continuity'])copyFileSync(file(n),join(dir,n+'.mjs'))
 write('budget-smoke',read('budget-smoke').replace('used=362000','used=390000'))
 write('window',windowCode(upgrade(read('window'))))
 const a=read('codex-v2'),s=meter(session(read('sessions')))
 write('sessions',sessionsCode(stageDelta(sessionCode(errors?instrumentSessions(s):s))))
 write('codex-v2',adapter(errors?instrumentAdapter(a):a))
 execFileSync(process.execPath,['menu-smoke.mjs'],{cwd:dir,timeout:15000,stdio:'inherit'})
 execFileSync(process.execPath,['delta-smoke.mjs'],{cwd:dir,timeout:15000,stdio:'inherit'})
 execFileSync(process.execPath,['budget-smoke.mjs'],{cwd:dir,timeout:15000})
})
test('no masking user text, missing capture, duplicate or mismatched tags',()=>{
 const mark='<麦当劳点单>test</麦当劳点单>'
 const s='<消息格式与功能>\n'+mark+'\n</消息格式与功能>'
 const capture=[{mode:'short',mark}]
 const run=(content,role='system',c=capture)=>menuFrame([{role,content}],{head:1},c)
 assert.ok(run(s))
 for(const result of [run(s,'user'),run(s,'system',[]),run(s+s),run(s.replace('test','other')),run(s,'system',[...capture,...capture]),run(s,'system',[{mode:'done',mark}])])assert.equal(result,undefined)
})
test('renderer capture excludes pending and non-menu children',()=>{
 const render=new Function('child','orders','tag','text','const marks=[];\n'+promptCode('    marks.push(`<${tag}>${text}</${tag}>`);')+'\nreturn orders.trialCapture.data.mcdMarks')
 const run=(kind,extra)=>render({kind},{mcd:{mode:'full',extra},trialCapture:{data:{}}},'麦当劳点单','test')
 assert.equal(run('mcd','现在有一张还没确认的麦当劳订单：')[0].mode,'pending')
 assert.equal(run('mcd','menu')[0].mode,'full')
 assert.equal(run('other','menu'),undefined)
})
