// Opt-in bounded refresh. The thread still contains earlier turns until reset.
// Keep hashes only in the worker pool, never the rendered archive or memory text.
import {createHash} from 'node:crypto'
export const fingerprint=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex')
export function beginWindow(data,history,trimmed,archive,reroll){
  if(reroll||!Array.isArray(history)||!Array.isArray(trimmed)||!Array.isArray(archive))return
  const last=history.at(-1)
  if(last?.role!=='user'||!last.content||!trimmed.length||
    fingerprint(history.slice(-trimmed.length))!==fingerprint(trimmed))return
  data.window={before:fingerprint(history.slice(0,-1)),trimmed:fingerprint(trimmed),
    user:fingerprint(last.content),archive:fingerprint(archive),dropped:history.length-trimmed.length}
}
// Called only after the U iMessage send path has persisted its normalized assistant message.
export function commitWindow(w,history,archive,recorded){
  if(!w?.answer||w.commit||!Array.isArray(archive)||archive.length<2||
    fingerprint(recorded)!==w.answer||fingerprint(history.slice(0,-1))!==w.trimmed)return
  const [u,a]=archive.slice(-2)
  if(u.role!=='user'||a.role!=='assistant'||!u.id||!a.id||fingerprint(u.content)!==w.user||
    history.at(-1)?.role!=='assistant'||history.at(-1).content!==a.content||
    fingerprint(archive.slice(0,-2))!==w.archive)return
  w.commit={history:fingerprint(history),archive:fingerprint(archive)}
}
// Verify each renderer insertion at its source, before the final array is registered.
// Both U injectors currently preserve every existing object by reference.
export function bindInjections(data,base,phone,final){
  const rows=[]
  function add(a,b){
    if(!Array.isArray(a)||!Array.isArray(b))return false
    if(a===b){rows.push(null);return true}
    const i=a.findIndex(m=>m.role!=='system')
    if(i<0||b.length!==a.length+1||b[i]?.role!=='system'||typeof b[i].content!=='string'||
       !a.every((m,j)=>m===b[j+(j>=i?1:0)]))return false
    rows.push(b[i])
    return true
  }
  if(!add(base,phone)||!add(phone,final)){data.invalidInjection=true;return}
  const added=rows.filter(Boolean)
  data.injection={at:base.findIndex(m=>m.role!=='system'),count:added.length,
    digest:fingerprint(rows),block:fingerprint(added)}
}
// Mask only renderer-supplied system slots. Never infer boundaries from user text.
export function windowFrame(messages,span,data){
  const w=data?.window
  const fail=reason=>{if(data)data.proof=reason;return null}
  if(!w)return fail('source-history')
  if(!span?.head||!span.last)return fail('layout')
  if(!data.fixed||data.invalid||!data.rendered)return fail('renderer')
  if(data.invalidInjection)return fail('injection-layout')
  const extra=data.injection
  const history=messages.slice(span.head,span.end)
  if(extra?.count){
    const at=extra.at-span.head
    if(at<0||at+extra.count>history.length||
       fingerprint(history.splice(at,extra.count))!==extra.block)return fail('injection-mismatch')
  }
  if(data.rendered!==fingerprint(history))return fail('rendered-history')
  const tail=messages.slice(span.end).map(m=>({...m}))
  if(!tail.length||tail.some(m=>m.role!=='system'))return fail('tail-layout')
  const slots=[data.memory,...(data.custom??[]),data.clock].filter(x=>typeof x==='string'&&x.trim())
  // No ambiguous masking, including overlapping renderer slots.
  const ranges=tail.map(()=>[])
  for(const [n,token] of slots.entries()){
    let hit
    for(const [i,m] of tail.entries()){
      const at=m.content.indexOf(token)
      if(at<0)continue
      if(hit||m.content.lastIndexOf(token)!==at)return fail('ambiguous-slot')
      hit={i,at,end:at+token.length,n}
    }
    if(!hit)continue
    ranges[hit.i].push(hit)
  }
  const remainder=[]
  for(const [i,m] of tail.entries()){
    let pos=0
    const parts=[]
    for(const x of ranges[i].sort((a,b)=>a.at-b.at)){
      if(x.at<pos)return fail('overlap-slot')
      parts.push(m.content.slice(pos,x.at),x.n);pos=x.end
    }
    parts.push(m.content.slice(pos))
    remainder.push({...m,content:parts})
  }
  const prefix=fingerprint(messages.slice(0,span.head))
  const memory=fingerprint([data.store,data.nonRecall,data.recalled])
  return {w,prefix,addons:extra?.digest,added:extra?.count??0,fixed:data.fixed,memory,suffix:fingerprint(remainder),round:0}
}
export function planWindow(old,frame,messages,span,full){
  if(!old||!frame)return {stop:'no-proof'}
  if(old.round>=2)return {stop:'round-limit'}
  if(old.prefix!==frame.prefix)return {stop:'prefix'}
  if(old.addons!==frame.addons)return {stop:'phone-or-tools'}
  if(old.fixed!==frame.fixed)return {stop:'preset-or-depth'}
  if(old.memory!==frame.memory)return {stop:'memory-source'}
  if(old.suffix!==frame.suffix)return {stop:'other-suffix'}
  if(!old.w.commit)return {stop:'unconfirmed-save'}
  if(old.w.commit.archive!==frame.w.archive||old.w.commit.history!==frame.w.before)
    return {stop:'archive-or-edit'}
  if(frame.w.dropped>2)return {stop:'large-trim'}
  const prompt='U conversation refresh. Keep the original instructions and all entries through the opening <Chat_History> marker. Replace everything after that marker, including previous dialogue, earlier assistant replies and the old memory selection, with this current JSON message array. Ignore superseded entries and do not repeat past actions. Use only the latest history and recalled memories. Reply once to the last user in this array in the original format. JSON data follows:\n'+JSON.stringify(messages.slice(span.head))
  const bytes=Buffer.byteLength(prompt)
  if(bytes>65536||bytes>=Buffer.byteLength(full))return {stop:'tail-size',bytes}
  return {prompt,bytes}
}
