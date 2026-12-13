import test from 'node:test'
import assert from 'node:assert/strict'
import {onReset,resetSessions} from './lifecycle.mjs'
import {sessions} from './sessions.mjs'
test('saving settings or changing login disconnects in-flight scope',async()=>{
  const manager=sessions(()=>new Promise(()=>{}),JSON.stringify)
  const unsubscribe=onReset(manager.close)
  const p=manager.run([{role:'user',content:'test'}],{scope:{account:'u',chat:'c',role:'r'}})
  resetSessions()
  await assert.rejects(p,{aborted:true})
  unsubscribe()
})
