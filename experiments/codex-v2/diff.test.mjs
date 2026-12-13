import {profile,explain} from './sessions.mjs'
import {layout,signatureOf} from './history.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
const sys=content=>({role:'system',content})
const user=content=>({role:'user',content})
function compare(old,now){
  return explain(profile(old,layout(old),'sensitive'),profile(now,layout(now)),signatureOf(old,layout(old),'sensitive'),signatureOf(now,layout(now)))
}
test('concurrent history and suffix changes, numeric drift, no raw or custom tag leak',()=>{
 const h=sys('world<Chat_History>')
 const t=n=>sys('</Chat_History><消息格式与功能><定时提醒>secret '+n+'</定时提醒></消息格式与功能><private>stable</private>')
 const a=[h,user('hidden'),t(1)]
 const b=[h,user('hidden'),{role:'assistant',content:'modified'},user('again'),t(2)]
 const diff=compare(a,b)
 assert.deepEqual(diff.history.groups,['assistant'])
 assert.deepEqual(diff.suffix.groups,['定时提醒'])
 assert.equal(diff.suffix.digitsOnly,true)
 assert.doesNotMatch(JSON.stringify(diff),/secret|private|hidden|sensitive|modified|[a-f0-9]{64}/)
})
test('different memory and suffix are both detected',()=>{
 const f=n=>sys('<记忆库>'+n+'</记忆库><Chat_History>')
 const t=n=>sys('</Chat_History><World_Info>'+n+'</World_Info>')
 const d=compare([f('x'),user('a'),t('x')],[f('y'),user('a'),{role:'assistant',content:'sensitive'},user('b'),t('y')])
 assert.deepEqual(d.prefix.groups,['记忆库']);assert.deepEqual(d.suffix.groups,['World_Info'])
 assert.equal(d.history,undefined)
})
test('head shift with normalized assistant and separate numeric tail',()=>{
 const h=sys('<Chat_History>'),t=n=>sys('</Chat_History><记忆库>'+n+'</记忆库>clock '+n.length)
 const d=compare([h,user('old'),sys('old2'),user('stay'),t('a')],[h,user('stay'),{role:'assistant',content:'edited'},user('new'),t('bb')])
 assert.equal(d.history.shift,2);assert.equal(d.history.aligned,1);assert.equal(d.history.firstMismatch,2)
 assert.deepEqual(d.suffix.parts.map(p=>p.digitsOnly),[false,true])
})
