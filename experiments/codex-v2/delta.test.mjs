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
import {snapshotDelta,compact} from './delta.mjs'
for(const errors of [true,false])test('delta smoke with diagnostics '+errors,t=>{
 const dir=mkdtempSync(join(tmpdir(),'u-budget-'))
 t.after(()=>rmSync(dir,{force:true,recursive:true}))
 const file=n=>new URL(n+'.mjs',import.meta.url)
 const read=n=>readFileSync(file(n),'utf8')
 const write=(n,s)=>writeFileSync(join(dir,n+'.mjs'),s)
 for(const n of ['budget','budget-smoke','delta','delta-smoke','failure','dynamic','history','continuity'])copyFileSync(file(n),join(dir,n+'.mjs'))
 write('budget-smoke',read('budget-smoke').replace('used=362000','used=390000'))
 write('window',windowCode(upgrade(read('window'))))
 const a=read('codex-v2'),s=meter(session(read('sessions')))
 write('sessions',stageDelta(sessionCode(errors?instrumentSessions(s):s)))
 write('codex-v2',adapter(errors?instrumentAdapter(a):a))
 execFileSync(process.execPath,['delta-smoke.mjs'],{cwd:dir,timeout:15000,stdio:'inherit'})
 execFileSync(process.execPath,['budget-smoke.mjs'],{cwd:dir,timeout:15000})
})
const sys=content=>({role:'system',content})
function candidate({changed={},dropped=0,stop,trim=2,system='same',memory='memo',clock='11:01',custom='custom',dup=false}={}){
 const span={head:1,end:7}
 const row=(i,content)=>({role:i%2?'assistant':'user',content})
 const before=[sys('book'),row(0,'0'),row(1,'1'),sys('same'),row(2,'2'),row(3,'3'),row(4,'4')]
 const after=[sys('book'),row(2,'2'),row(3,'3'),sys(system),row(4,'4'),row(5,'5'),row(6,'6')]
 for(const [i,c] of Object.entries(changed))after[i]={...after[i],content:c}
 const suffix=(arr,m,c,k)=>{
  const data={memory:'<记忆库>\n'+m+'\n</记忆库>',clock:c,custom:[k]}
  arr.push(sys('</Chat_History>'+data.memory+' '+c+' '+k+(dup?k:'')))
  return data
 }
 const prev=suffix(before,'memo','11:00','custom'),data=suffix(after,memory,clock,custom)
 const old={w:{commit:{}},delta:{...snapshotDelta(before,span,prev),dropped}}
 const frame={w:{dropped:trim},delta:snapshotDelta(after,span,data)}
 return compact(old,frame,after,span,data,{prompt:'full',bytes:90000,limit:131072,stop})
}
test('clock, unchanged suffix, full memory and ambiguous slot handling',()=>{
 assert.deepEqual(candidate().info.fields,['clock'])
 assert.equal(candidate({clock:'11:00'}).info.suffix,'keep')
 assert.deepEqual(candidate({memory:'new'}).info.fields,['memory','clock'])
 assert.equal(candidate({custom:'changed'}).info.suffix,'replace')
 assert.equal(candidate({dup:true}).info.suffix,'replace')
})
test('bound changes and reject altered system, failed save guard or stale base',()=>{
 assert.equal(candidate({changed:{1:'new'}}).info.corrected,1)
 for(const opts of [{system:'bad'},{trim:1},{stop:'unconfirmed-save'},{dropped:4},{changed:{1:'a',2:'b',4:'c'}}])assert.equal(candidate(opts),undefined)
})
