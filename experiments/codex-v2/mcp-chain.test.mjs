import {transform,stage} from './mcp-chain.mjs'
import {mkdirSync} from 'node:fs'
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
for(const errors of [true,false])test('MCP chain with rolling history with diagnostics '+errors,t=>{
 const dir=mkdtempSync(join(tmpdir(),'u-budget-'))
 t.after(()=>rmSync(dir,{force:true,recursive:true}))
 const file=n=>new URL(n+'.mjs',import.meta.url)
 const read=n=>readFileSync(file(n),'utf8')
 const write=(n,s)=>writeFileSync(join(dir,n+'.mjs'),s)
 for(const n of ['notes','mcp-chain-smoke','recent','recent-smoke','menu','menu-smoke','budget','budget-smoke','delta','delta-smoke','failure','dynamic','history','continuity'])copyFileSync(file(n),join(dir,n+'.mjs'))
 write('budget-smoke',read('budget-smoke').replace('used=362000','used=390000'))
 write('window',windowNotes(windowRecent(windowCode(upgrade(read('window'))))))
 write('delta',deltaNotes(deltaRecent(read('delta'))))
 const a=read('codex-v2'),s=meter(session(read('sessions')))
 write('sessions',sessionNotes(sessionsCode(stageDelta(sessionCode(errors?instrumentSessions(s):s)))))
 write('codex-v2',adapter(errors?instrumentAdapter(a):a))
 mkdirSync(join(dir,'codex-session'))
 const target=join(dir,'codex-session/sessions.mjs')
 const input=readFileSync(join(dir,'sessions.mjs'),'utf8')
 writeFileSync(target,input)
 const im=`async function mcpRound(messages,native){
    const convo = [...messages];
    textResultsNote(results, { final })
    onPrompt?.([...convo]);
    chatWithFallback()
 }
 async function spyRound(){}
 describeImages(eps.vision, eps.visionPrompt, eps.maxImages, runner, images)
 trialRegisterV2(messages,{scope:trialScopeV2(promptMeta),data:trialCapture.data});`
 writeFileSync(join(dir,'imessage.js'),im)
 stage(dir,'--check')
 assert.equal(readFileSync(target,'utf8'),input)
 stage(dir,'--apply')
 const patched=readFileSync(target,'utf8')
 assert.ok(readFileSync(join(dir,'imessage.js'),'utf8').includes('if(!native)linkMcpU(messages,convo)'))
 stage(dir,'--apply')
 stage(dir,'--undo')
 assert.equal(readFileSync(target,'utf8'),input)
 assert.equal(readFileSync(join(dir,'imessage.js'),'utf8'),im)
 assert.throws(()=>transform('imessage.js',im.replace('chatWithFallback','changed')))
 write('sessions',patched)
 execFileSync(process.execPath,['mcp-chain-smoke.mjs'],{cwd:dir,timeout:15000,stdio:'inherit'})
})
