import test from 'node:test'
import assert from 'node:assert/strict'
import {compare} from './compare.mjs'
test('same synthetic prompt, fixed settings, two calls each',async()=>{
 const seen=[]
 await compare(async(endpoint,messages,opts)=>{
   seen.push([endpoint.url,endpoint.model,opts.params.codexReasoningEffort,JSON.stringify(messages)])
   opts.onDelta('OK');opts.onDelta('1')
   return {content:'OK1'}
 },JSON.stringify,()=>{})
 assert.deepEqual(seen.map(r=>r[0]),['codex://local','codex://v2','codex://v2','codex://local'])
 assert.equal(new Set(seen.map(r=>JSON.stringify(r.slice(1)))).size,1)
})
test('no retries after invalid response',async()=>{
 let n=0
 await assert.rejects(compare(async()=>{n++;return {content:'oops'}},JSON.stringify,()=>{}))
 assert.equal(n,1)
})
