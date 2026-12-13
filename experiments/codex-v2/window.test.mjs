import test from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {mkdtempSync,copyFileSync,readFileSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {session} from './window-stage.mjs'
import {bindInjections,beginWindow,commitWindow,fingerprint} from './window.mjs'
const sys=content=>({role:'system',content})
const user=content=>({role:'user',content})
const reply=content=>({role:'assistant',content})
async function fixture(t){
  const dir=mkdtempSync(join(tmpdir(),'u-window-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  for(const name of ['window','history','dynamic','codex-v2'])copyFileSync(new URL(name+'.mjs',import.meta.url),join(dir,name+'.mjs'))
  writeFileSync(join(dir,'sessions.mjs'),session(readFileSync(new URL('sessions.mjs',import.meta.url),'utf8')))
  const {sessions}=await import(pathToFileURL(join(dir,'sessions.mjs')))
  const {register}=await import(pathToFileURL(join(dir,'dynamic.mjs')))
  let thread=0
  const turns=[],logs=[]
  class Fake extends EventEmitter{
    close(){this.closed=true}
    async call(method,p){
      if(method==='thread/start')return {thread:{id:'t'+(++thread),ephemeral:true}}
      if(method==='thread/unsubscribe')return {status:'unsubscribed'}
      assert.equal(method,'turn/start')
      turns.push({thread:p.threadId,prompt:p.input[0].text})
      const send=(method,data)=>this.emit('notification',{method,params:{threadId:p.threadId,turnId:'a',...data}})
      send('item/completed',{item:{type:'agentMessage',text:'response'}})
      send('turn/completed',{turn:{id:'a',status:'completed'}})
      return {turn:{id:'a'}}
    }
  }
  const u=sessions(async()=>new Fake(),JSON.stringify,{trialDefaults:false,log:(_,s)=>logs.push(JSON.parse(s))})
  t.after(()=>u.close())
  const history=[user('expired'),reply('first'),user('retained'),reply('second')]
  const disk=history.map((x,i)=>({...x,id:String(i)}))
  async function turn(mode=''){
    const n=turns.length+1
    if(mode==='edited')history[1]=reply('edit')
    if(mode==='deleted')disk.shift()
    const last=user('private-message-'+n)
    history.push(last)
    const kept=history.slice(-5)
    const woven=[...kept.slice(0,-1),sys('depth'),last]
    const memory='<记忆库>\n<过往回忆>private-recall-'+n+'</过往回忆>\n</记忆库>'
    const custom='latest='+last.content
    const data={rendered:fingerprint(woven),fixed:'preset',store:mode==='memory'?'changed':'same',memory,custom:[custom],recalled:true}
    beginWindow(data,history,kept,disk,mode==='reroll')
    const base=[sys('private-book'.repeat(1000)+(mode==='book'?'edit':'')+'<Chat_History>'),...woven,
      sys('</Chat_History>'+memory+'\n'+custom+(mode==='tools'?'tool change':''))]
    const inject=(a,s)=>{const i=a.findIndex(m=>m.role!=="system");return [...a.slice(0,i),sys(s),...a.slice(i)]}
    const phone=inject(base,'private-phone')
    const messages=inject(phone,mode==='mcp'?'changed':'private-mcp')
    bindInjections(data,base,phone,messages)
    if(mode==='wrong')messages[2]=sys('unverified')
    if(mode==='foreign')messages[3]=user('unverified')
    register(messages,{scope:{account:'a',role:'r',chat:'c'},data})
    const result=await u.run(messages)
    history.splice(0,history.length,...kept,reply('normalized'))
    disk.push({...last,id:'user'+n},{...reply('normalized'),id:'assistant'+n})
    if(mode!=='no-save')commitWindow(data.window,history,disk,mode==='altered'?'different':result)
    return logs.at(-1)
  }
  return {turn,turns,logs}
}
test('rotating history, moved depth, normalized answer, changed recall and last message',async t=>{
 const {turn,turns,logs}=await fixture(t)
 await turn()
 for(const n of [2,3]){
   const r=await turn()
   assert.equal(r.reason,'window-update');assert.equal(r.trim,2);assert.equal(r.added,2);assert.ok(r.continued)
   const {thread,prompt}=turns.at(-1)
   assert.equal(thread,'t1');assert.doesNotMatch(prompt,/private-book|expired|private-recall-1/)
   assert.ok(prompt.includes('private-recall-'+n)&&prompt.includes('private-message-'+n))
 }
 assert.equal((await turn()).window,'round-limit')
 assert.equal(turns.at(-1).thread,'t2')
 assert.doesNotMatch(JSON.stringify(logs),/private|normalized|expired|[a-f0-9]{64}/)
})
for(const mode of ['wrong','foreign','mcp','edited','deleted','memory','reroll','book','tools','no-save','altered']){
 test('fresh thread on '+mode,async t=>{
   const {turn,turns}=await fixture(t)
   const first=['altered','no-save'].includes(mode)
   await turn(first?mode:'')
   const r=await turn(first?'':mode)
   if(mode==='wrong')assert.equal(r.window,'injection-mismatch')
   if(mode==='foreign')assert.equal(r.window,'rendered-history')
   if(mode==='mcp')assert.equal(r.window,'phone-or-tools')
   assert.equal(r.continued,false);assert.equal(turns[1].thread,'t2')
   assert.match(turns[1].prompt,/private-book/)
 })
}
