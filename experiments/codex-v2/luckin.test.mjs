import {transform} from './luckin.mjs'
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
for(const errors of [true,false])test('Luckin image and menu smoke with diagnostics '+errors,t=>{
 const dir=mkdtempSync(join(tmpdir(),'u-budget-'))
 t.after(()=>rmSync(dir,{force:true,recursive:true}))
 const file=n=>new URL(n+'.mjs',import.meta.url)
 const read=n=>readFileSync(file(n),'utf8')
 const write=(n,s)=>writeFileSync(join(dir,n+'.mjs'),s)
 for(const n of ['menu','menu-smoke','budget','budget-smoke','delta','delta-smoke','failure','dynamic','history','continuity'])copyFileSync(file(n),join(dir,n+'.mjs'))
 write('menu',transform('codex-session/menu.mjs',read('menu')))
 write('menu-smoke',read('menu-smoke').replaceAll('麦当劳点单','瑞幸点单').replaceAll('mcdMarks','luckinMarks')
   .replace("content:'question'+n","content:'[用户发来的图片] 合成描述'+n")
   .replace("assert.ok(calls.at(-1).includes('xxxxx'))","assert.ok(calls.at(-1).includes('xxxxx')&&calls.at(-1).includes('瑞幸点单')&&!calls.at(-1).includes('麦当劳点单'))"))
 write('budget-smoke',read('budget-smoke').replace('used=362000','used=390000'))
 write('window',windowCode(upgrade(read('window'))))
 const a=read('codex-v2'),s=meter(session(read('sessions')))
 write('sessions',sessionsCode(stageDelta(sessionCode(errors?instrumentSessions(s):s))))
 write('codex-v2',adapter(errors?instrumentAdapter(a):a))
 execFileSync(process.execPath,['menu-smoke.mjs'],{cwd:dir,timeout:15000,stdio:'inherit'})
 execFileSync(process.execPath,['delta-smoke.mjs'],{cwd:dir,timeout:15000,stdio:'inherit'})
 execFileSync(process.execPath,['budget-smoke.mjs'],{cwd:dir,timeout:15000})
})
test('capture only renderer-owned Luckin, exclude pending orders and restore both files',()=>{
 const raw=promptCode('    marks.push(`<${tag}>${text}</${tag}>`);')
 const updated=transform('prompt.js',raw)
 const render=new Function('child','orders','tag','text','const marks=[];\n'+updated+'\nreturn orders.trialCapture.data.luckinMarks')
 const run=(kind,extra)=>render({kind},{luckin:{mode:'full',extra},trialCapture:{data:{}}},'瑞幸点单','test')
 assert.equal(run('luckin','现在有一张还没确认的瑞幸订单：')[0].mode,'pending')
 assert.equal(run('luckin','menu')[0].mode,'full')
 assert.equal(run('mcd','menu'),undefined)
 for(const [name,src] of [['prompt.js',raw],['codex-session/menu.mjs',readFileSync(new URL('./menu.mjs',import.meta.url),'utf8')]]){
  const out=transform(name,src)
  assert.equal(transform(name,out),out)
  assert.equal(transform(name,out,true),src)
 }
})
