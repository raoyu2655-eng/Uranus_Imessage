import test from 'node:test'
import assert from 'node:assert/strict'
import {layout} from './history.mjs'
import {windowFrame,bindInjections,fingerprint,planWindow} from './window.mjs'
const sys=content=>({role:'system',content})
const user=content=>({role:'user',content})
function inject(arr,s){
 if(!s)return arr
 const at=arr.findIndex(m=>m.role!=='system')
 return [...arr.slice(0,at),sys(s),...arr.slice(at)]
}
function make(prefix,phone,tools,mutate=()=>{}){
 const woven=[user('history'),user('question')]
 const base=[sys('book'.repeat(1000)),...(prefix?[user('example')]:[]),sys('<Chat_History>'),...woven,sys('</Chat_History>')]
 const step=inject(base,phone),messages=inject(step,tools)
 const data={window:{commit:{history:'prev',archive:'disk'},before:'prev',archive:'disk',dropped:2},fixed:'fixed',rendered:fingerprint(woven)}
 bindInjections(data,base,step,messages)
 mutate(messages)
 const span=layout(messages)
 const frame=windowFrame(messages,span,data)
 return {frame,messages,span,data}
}
for(const prefix of [true,false])for(const [phone,tool] of [['phone',''],['','mcp'],['phone','mcp'],['','']]){
 test('verified injection '+(prefix?'before':'inside')+' history '+phone+' '+tool,()=>{
  const {frame,messages,span,data}=make(prefix,phone,tool)
  assert.ok(frame,data.proof)
  const plan=planWindow(frame,frame,messages,span,JSON.stringify(messages))
  assert.ok(plan.prompt)
  for(const s of [phone,tool].filter(Boolean)){
   assert.equal(plan.prompt.includes('"'+s+'"'),!prefix)
   assert.ok(messages.some(m=>m.content===s))
  }
 })
}
test('prefix injection tampering, movement or history edit cannot pass',()=>{
 for(const edit of [a=>a[1]=sys('tampered'),a=>a.splice(1,1),a=>a.splice(2,0,...a.splice(1,1))]){
  const {frame,data}=make(true,'','mcp',edit)
  assert.equal(frame,null);assert.equal(data.proof,'injection-mismatch')
 }
 assert.equal(make(true,'','mcp',a=>a[a.length-2]=user('edited')).data.proof,'rendered-history')
 const a=make(true,'','mcp'),b=make(true,'','changed')
 assert.ok(planWindow(a.frame,b.frame,b.messages,b.span,JSON.stringify(b.messages)).blocks.includes('phone-or-tools'))
})
