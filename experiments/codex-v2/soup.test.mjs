import {transform as mcp} from './mcp-chain.mjs'
import {transform as temp} from './temp-tools.mjs'
import {transform,stage,soupUpdateU} from './soup.mjs'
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
for(const errors of [true,false])test('turtle soup with rolling history with diagnostics '+errors,t=>{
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
 const base=mcp('codex-session/sessions.mjs',readFileSync(join(dir,'sessions.mjs'),'utf8'))
 const input=errors?temp('codex-session/sessions.mjs',base):base
 writeFileSync(target,input)
 const imBase=mcp('imessage.js',`async function mcpRound(messages,native){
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
 const im=errors?temp('imessage.js',imBase):imBase
 writeFileSync(join(dir,'imessage.js'),im)
 stage(dir,'--check')
 stage(dir,'--apply')
 const patched=readFileSync(target,'utf8')
 assert.ok(readFileSync(join(dir,'imessage.js'),'utf8').includes('linkMcpU(messages,convo,{kit,run,results})'))
 stage(dir,'--apply')
 stage(dir,'--undo')
 assert.equal(readFileSync(target,'utf8'),input)
 assert.equal(readFileSync(join(dir,'imessage.js'),'utf8'),im)
 write('sessions',patched)
 let code=read('mcp-chain-smoke').split('\ntry{')[0]
 const begin=code.indexOf('  chain.push('),end=code.indexOf(' }\n const answer=',begin)
 assert.ok(begin>0&&end>begin)
 code=code.slice(0,begin)+`
  const count=++step
  const data={surface:'surface',logs:[{id:1,text:'long-old-log'.repeat(80)},...Array.from({length:count},(_,j)=>({id:j+2,text:'row-'+(j+1)}))],auto_hint:'hint-'+count}
  const text=JSON.stringify(data)
  const row={role:'user',content:'<工具结果>'+text+'</工具结果>'}
  chain.push({role:'assistant',content:result},row)
  const meta={kit:{byName:new Map([['play',{name:'play',tool:'play',server:{url:'https://toy.cedarstar.org/private'}}]])},run:[{name:'play',args:{game:'turtle_soup',action:'status',params:{room_id:'room'}}}],results:[{name:'play',ok:true,text}]}
  assert.ok(linkMcpU(messages,chain,meta))
  reply=i+1===rounds?'done':'next'
  result=await u.run(chain)
  assert.equal(row.content,'<工具结果>'+text+'</工具结果>')
  const body=calls.at(-1)
  assert.ok(body.includes('surface')&&body.includes('hint-'+count)&&body.includes('row-'+count))
  assert.equal(body.includes('long-old-log'),count===1||count===4)
  assert.equal(body.includes('u_previous_logs'),count===2||count===3)
 `+code.slice(end)
 write('run-soup',code+`
 let step=0
 try{
  await turn(2)
  await turn(1)
  assert.equal(id,1)
  u.close()
  await turn(1)
  assert.equal(id,2)
 }finally{u.close()}`)
 execFileSync(process.execPath,['run-soup.mjs'],{cwd:dir,timeout:15000,stdio:'inherit'})
})
test('never trim changed rooms, partial logs, hint changes, mixed calls or other games',()=>{
 const run=(prior,options={})=>{
  const {room_id='A',action='status',game='turtle_soup',server='https://toy.cedarstar.org/token',changed=false,limit=false,partial=false,batch=false}=options
  const item={id:1,hint:changed,content:'known'.repeat(90)}
  const text=JSON.stringify({data:{surface:'test',logs_truncated:partial,logs:[item]}})
  const args=JSON.stringify({action,game,params:{room_id,...(limit?{log_limit:1}:{})}})
  const call={name:'p',args}
  const meta={kit:{byName:new Map([['p',{name:'p',tool:'play',server:{url:server}}]])},run:batch?[call,call]:[call],results:[{name:'p',text,ok:true}]}
  return soupUpdateU({role:'user',content:text},meta,prior,fingerprint)
 }
 const prev=run().state
 assert.equal(run(prev).info.skipped,1)
 for(const opts of [{room_id:'B'},{action:'ask'},{action:'guess'},{game:'duel'},{server:'https://other.com'},{server:'https://toy.cedarstar.org/different'},{changed:true},{limit:true},{partial:true},{batch:true}]){
  assert.equal(run(prev,opts)?.row,undefined)
 }
 assert.ok(run(prev,{action:'join'}).row.content.includes('room_id'))
})
