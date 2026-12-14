import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {instrumentHook,instrumentAdapter,instrumentSessions} from './errors-stage.mjs'
import {describeFailure,errorKind} from './failure.mjs'
test('unknown failure does not leak provider messages, IDs or paths',()=>{
 const e={message:'private',codexErrorInfo:{private:{httpStatusCode:429}},stack:'private'}
 assert.deepEqual(describeFailure(e),{code:'FAILED',http:429})
 assert.deepEqual(errorKind({codexErrorInfo:'usageLimitExceeded'}),{kind:'usageLimitExceeded'})
 assert.deepEqual(describeFailure(new TypeError('private')),{code:'TYPE_ERROR'})
 assert.deepEqual(describeFailure(Error('Session already busy')),{code:'SESSION_BUSY'})
})
test('diagnostics reject unsafe patch anchors',()=>{
 for(const f of [instrumentAdapter,instrumentHook,instrumentSessions])assert.throws(()=>f('unrecognized'))
 const s=readFileSync(new URL('./release.mjs',import.meta.url),'utf8')
 assert.match(instrumentHook(s),/U catch/)
})
