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
    // The first non-system message may be a preset example before Chat_History.
    // Verify the entire insertion at its recorded absolute position first.
    const start=extra.at,end=start+extra.count
    const prefixOnly=end<=span.head-1
    const inside=start>=span.head&&end<=span.end
    if(start<0||(!prefixOnly&&!inside)||fingerprint(messages.slice(start,end))!==extra.block)
      return fail('injection-mismatch')
    // Prefix inserts remain part of the prefix hash. Only remove in-history
    // inserts from this comparison copy; never change the actual messages.
    if(inside)history.splice(start-span.head,extra.count)
  }
  if(data.rendered!==fingerprint(history))return fail('rendered-history')
  const tail=messages.slice(span.end).map(m=>({...m}))
  if(!tail.length||tail.some(m=>m.role!=='system'))return fail('tail-layout')
  // mergeAdjacent omits empty system entries and joins populated ones with two newlines.
  // Remove only the exact captured block and its own separator on the comparison copy.
  let memorySlot=data.memory
  if(typeof memorySlot==='string'&&memorySlot.startsWith('<记忆库>\n')&&memorySlot.endsWith('\n</记忆库>')){
    const matches=tail.filter(m=>m.content.includes(memorySlot))
    if(matches.length>1)return fail('ambiguous-memory')
    if(matches.length){
      const m=matches[0],at=m.content.indexOf(memorySlot),end=at+memorySlot.length
      if(m.content.lastIndexOf(memorySlot)!==at)return fail('ambiguous-memory')
      if(at>=2&&m.content.slice(at-2,at)==='\n\n'&&(end===m.content.length||m.content.slice(end,end+2)==='\n\n')){
        m.content=m.content.slice(0,at-2)+m.content.slice(end)
        memorySlot=null
      }
    }
  }
  const slots=[memorySlot,...(data.custom??[]),data.clock]
  // No ambiguous masking, including overlapping renderer slots.
  const ranges=tail.map(()=>[])
  for(const [n,token] of slots.entries()){
    if(typeof token!=='string'||!token.trim())continue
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
  const memory={store:data.store,recent:data.nonRecall?.recent,memo:data.nonRecall?.memo,
    diary:data.nonRecall?.diary,recalled:data.recalled,recallHash:data.recallHash,failed:data.recallFailed}
  return {w,prefix,addons:extra?.digest,added:extra?.count??0,fixed:data.fixed,memory,suffix:fingerprint(remainder),round:0}
}
export function planWindow(old,frame,messages,span,full){
  if(!old||!frame)return {stop:'no-proof'}
  const blocks=[],memoryChanges=[]
  if(old.round>=2)blocks.push('round-limit')
  if(old.prefix!==frame.prefix)blocks.push('prefix')
  if(old.addons!==frame.addons)blocks.push('phone-or-tools')
  if(old.fixed!==frame.fixed)blocks.push('preset-or-depth')
  const a=old.memory,b=frame.memory
  function compareList(before,after){
    if(before===after)return 'same'
    if(!Array.isArray(before)||!Array.isArray(after))return 'source'
    if(before.length>after.length)return 'removed'
    if(!before.every((hash,i)=>hash===after[i]))return 'modified'
    return before.length===after.length?'same':'appended'
  }
  const store=compareList(a.store,b.store)
  const recent=compareList(a.recent,b.recent)
  if(store==='appended')memoryChanges.push('store-append')
  else if(store!=='same')blocks.push('store-'+store)
  if(recent==='appended'&&store==='appended')memoryChanges.push('recent-append')
  else if(recent!=='same')blocks.push('recent-'+recent)
  if(a.memo!==b.memo)blocks.push('memo-changed')
  if(a.diary!==b.diary)blocks.push('diary-changed')
  if(a.failed||b.failed)blocks.push('recall-error')
  if(a.recalled!==b.recalled||a.recallHash!==b.recallHash){
    if(!Array.isArray(a.store)||!Array.isArray(b.store)||!a.recallHash||!b.recallHash)blocks.push('recall-unverified')
    else memoryChanges.push(a.recalled===b.recalled?'recall-selection':b.recalled?'recall-start':'recall-empty')
  }
  if(old.suffix!==frame.suffix)blocks.push('other-suffix')
  if(!old.w.commit)blocks.push('unconfirmed-save')
  else if(old.w.commit.archive!==frame.w.archive||old.w.commit.history!==frame.w.before)
    blocks.push('archive-or-edit')
  if(frame.w.dropped>2)blocks.push('large-trim')
  const prompt='U conversation refresh. Keep the original instructions and all entries through the opening <Chat_History> marker. Replace everything after that marker, including previous dialogue, earlier assistant replies and the old memory selection, with this current JSON message array. Ignore superseded entries and do not repeat past actions. Use only the latest history and recalled memories. Reply once to the last user in this array in the original format. JSON data follows:\n'+JSON.stringify(messages.slice(span.head))
  const bytes=Buffer.byteLength(prompt)
  if(bytes>65536||bytes>=Buffer.byteLength(full))blocks.push('tail-size')
  return blocks.length?{stop:blocks[0],blocks,bytes,memoryChanges}:{prompt,bytes,memoryChanges}
}
