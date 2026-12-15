import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,mkdtempSync,copyFileSync,writeFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {upgrade,meter} from './continuity-stage.mjs'
import {session} from './window-stage.mjs'
import {tailLimit} from './continuity.mjs'
const tmp=mkdtempSync(join(tmpdir(),'u-save-'))
let mod
try{
 copyFileSync(new URL('./continuity.mjs',import.meta.url),join(tmp,'continuity.mjs'))
 writeFileSync(join(tmp,'window.mjs'),upgrade(readFileSync(new URL('./window.mjs',import.meta.url),'utf8')))
 mod=await import(join(tmp,'window.mjs'))
 assert.match(meter(session(readFileSync(new URL('./sessions.mjs',import.meta.url),'utf8'))),/save:windowPlan/)
}finally{rmSync(tmp,{recursive:true,force:true})}
const {beginWindow,commitWindow,fingerprint,planWindow}=mod
const user={role:'user',content:'u'},reply={role:'assistant',content:'a'}
function build(n,edit=()=>{}){
 const disk=Array.from({length:n},(_,i)=>({...reply,id:String(i)}))
 disk.at(-1).content='<think>hidden</think> a'
 const data={}
 beginWindow(data,[user],[user],disk,false)
 const w=data.window
 w.answer=fingerprint('a')
 const saved=[...disk.slice(-1998),{...user,id:'u'},{...reply,id:'a'}]
 saved[saved.length-3]={...reply,id:String(n-1)}
 edit(saved)
 commitWindow(w,[user,reply],saved,'a')
 return w
}
test('save checks predicted normalization and 2000 record cap',()=>{
 for(const n of [2,1998,1999,2000]){
  const w=build(n)
  assert.ok(w.commit);assert.equal(w.save,n>1998?'trim-clean':'clean')
 }
 for(const edit of [s=>s.shift(),s=>s[0].content='edited',s=>s.at(-1).content='wrong',s=>s.at(-2).id='']){
  assert.equal(build(2000,edit).commit,undefined)
 }
})
test('large tail allowed only with save proof and exact next archive',()=>{
 const w=build(5),old={w,memory:{},round:0}
 const next={...old,w:{before:w.commit.history,archive:w.commit.archive,dropped:2}}
 const run=(length=101622)=>planWindow(old,next,[{content:'x'.repeat(length)}],{head:0,end:1},'x'.repeat(501687))
 assert.equal(tailLimit(501687),131072)
 assert.equal(tailLimit(225000),75000)
 assert.ok(run().prompt)
 assert.ok(run(131072).blocks.includes('tail-size'))
 next.w.archive='edited'
 assert.ok(run().blocks.includes('archive-or-edit'))
 delete w.commit
 assert.ok(run().blocks.includes('unconfirmed-save'))
})
