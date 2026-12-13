import {layout,signatureOf,reasonFor,scopeFromMeta} from './history.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
const sys=content=>({role:'system',content})
const a={role:'user',content:'Hi'},b={role:'assistant',content:'Hello'}
const head=sys('book\n\n<Chat_History>'),tail=sys('</Chat_History>\n\nformat')
const snap=(m,r)=>signatureOf(m,layout(m),r)
const old=snap([head,a,tail],b.content)
test('merged tags and invariant suffix allow exact append',()=>{
 assert.equal(reasonFor(old,snap([head,a,b,a,tail])),'append')
 assert.equal(layout([head,a,b,a,tail]).last,a)
})
test('system updates, memory updates, edits and deletions invalidate',()=>{
 assert.equal(reasonFor(old,snap([sys('memory'),head,a,b,a,tail])),'prefix-changed')
 assert.equal(reasonFor(old,snap([head,a,b,a,sys(tail.content+' 12:01')])),'suffix-changed')
 assert.equal(reasonFor(old,snap([head,a,{...b,content:'edited'},a,tail])),'history-changed')
 assert.equal(reasonFor(old,snap([head,a,tail])),'history-changed')
})
test('no marker guessing or user injection',()=>{
 for(const m of [[head,a],[head,a,tail,a],[head,{...a,content:'</Chat_History>'},tail],[head,head,a,tail],[head,a,tail,sys('<Chat_History>')]])assert.equal(layout(m),null)
})
test('derive scope from U metadata only with complete IDs',()=>{
 assert.throws(()=>scopeFromMeta({roleId:'a',sessionId:'s'}))
 assert.deepEqual(scopeFromMeta({userId:'u',roleId:'r',sessionId:'c'}),{account:'u',role:'r',chat:'c',revision:''})
})
