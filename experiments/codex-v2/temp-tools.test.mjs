import {transform as mcp} from './mcp-chain.mjs'
import {transform,stage} from './temp-tools.mjs'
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
for(const errors of [true,false])test('one-shot answer with rolling history with diagnostics '+errors,t=>{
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
 const input=mcp('codex-session/sessions.mjs',readFileSync(join(dir,'sessions.mjs'),'utf8'))
 writeFileSync(target,input)
 const im=mcp('imessage.js',`async function mcpRound(messages,native){
    const convo = [...messages];
    textResultsNote(results, { final })
    onPrompt?.([...convo]);
    chatWithFallback()
 }
 async function spyRound(){}
 describeImages(eps.vision, eps.visionPrompt, eps.maxImages, runner, images)
 trialRegisterV2(messages,{scope:trialScopeV2(promptMeta),data:trialCapture.data});
 if (searched !== null) reply = searched;
 if (viewed !== null) reply = viewed;
 if (spied !== null) reply = spied;
 if (phoned !== null) reply = phoned;
 const forHist = normalizeForHistory(recorded, freshConfig.chat);
 if (searched !== null) reply = searched;`)
 writeFileSync(join(dir,'imessage.js'),im)
 stage(dir,'--check')
 assert.equal(readFileSync(target,'utf8'),input)
 stage(dir,'--apply')
 const patched=readFileSync(target,'utf8')
 assert.ok(readFileSync(join(dir,'imessage.js'),'utf8').includes("finishOneShotU(messages,'phone',reply,phoned)"))
 stage(dir,'--apply')
 stage(dir,'--undo')
 assert.equal(readFileSync(target,'utf8'),input)
 assert.equal(readFileSync(join(dir,'imessage.js'),'utf8'),im)
 assert.throws(()=>transform('imessage.js',im.replace('viewed','changed')))
 write('sessions',patched)
 let code=read('mcp-chain-smoke').split('\ntry{')[0]
 code=code.replace('sessions,linkMcpU','sessions,linkMcpU,finishOneShotU').replace('turn(rounds=0)','turn(rounds=0,kinds=[],bad=false)').replace(' const answer={role:',`
 for(const kind of kinds){
   const answer='public-'+kind
   if(bad==='scope')assert.equal(finishOneShotU([...messages],kind,result,answer),false)
   if(bad==='mutate')messages[0]={...messages[0],content:'edited'}
   if(bad==='expired')u.close()
   const changed=finishOneShotU(messages,kind,bad==='wrong'?'wrong':result,answer)
   assert.equal(changed,!['wrong','expired','mutate'].includes(bad))
   result=answer
 }
 if(bad==='save')result='changed after tool'
 const answer={role:`)
 write('temporary',code+`
 try{
  for(const kind of ['search','menu','screen','phone']){
    u.close()
    await turn(0,[kind],'scope')
    const first=id
    const follow=await turn()
    assert.equal(follow.previousTool,kind)
    assert.equal(follow.continued,true)
    assert.equal(follow.delta.replyReused,false)
    assert.ok(calls.at(-1).includes('public-'+kind))
    assert.equal(id,first)
  }
  u.close()
  await turn(2,['search','menu','screen','phone'])
  const follow=await turn()
  assert.equal(follow.previousTool,'phone')
  assert.equal(follow.continued,true)
  assert.ok(calls.at(-1).includes('public-phone'))
  assert.ok(!calls.at(-1).includes('public-screen'))
  assert.doesNotMatch(JSON.stringify(logs),/secret-result|public-|private/)
  for(const bad of ['wrong','save','mutate','expired']){
    u.close()
    await turn(0,['phone'],bad)
    assert.equal((await turn()).continued,false)
  }
  console.log('PASS temporary tool final replies, MCP chain, rejected edits and expired grants')
 }finally{u.close()}`)
 execFileSync(process.execPath,['temporary.mjs'],{cwd:dir,timeout:15000,stdio:'inherit'})
})
