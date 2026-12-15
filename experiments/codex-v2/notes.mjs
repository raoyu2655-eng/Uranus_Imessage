// Process-local receipts. Never store raw keys, note contents or filenames.
import {createHash} from 'node:crypto'
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex')
const receipts=[]
let seq=0
function record(key,kind,from,to){
 receipts.push({scope:hash(key),kind,from,to,seq:++seq})
 if(receipts.length>256)receipts.shift()
}
export function generatedMemo(key,before,after){
 if(typeof before==='string'&&typeof after==='string'&&after.trim())record(key,'memo',hash(before),hash(after))
}
export function generatedDiary(key,file,text){
 if(file&&typeof text==='string'&&text.trim())record(key,'diary',hash(file),hash(text))
}
export function captureNotes(guard,key,diaries,days,now,localDate,readDiary){
 const from=new Date(now)
 from.setDate(from.getDate()-Math.max(0,Number(days)||0))
 const rows=diaries.map(d=>({file:hash(d.file),date:d.date,content:hash(d.text)}))
 guard.notes={scope:hash(key),seq,days,floor:localDate(from),rows}
 // Called synchronously only for a date rollover. This closure is never pooled.
 guard.unchangedDiary=(id,content)=>{
   try{
     const name=readDiary.list().find(d=>hash(d.file)===id)?.file
     return !!name&&hash(readDiary.load(name))===content
   }catch{return false}
 }
}
export function authorize(old,current,data){
 const a=old?.memory?.notes,b=current?.memory?.notes
 if(!a||!b||a.scope!==b.scope||a.seq>b.seq||b.seq-a.seq>256)return
 const events=receipts.filter(e=>e.seq>a.seq&&e.seq<=b.seq&&e.scope===a.scope)
 const allowed={}
 let value=old.memory.memo
 const chain=events.filter(e=>e.kind==='memo')
 if(chain.length&&chain.every(e=>{
   if(value!==e.from)return false
   value=e.to
   return true
 })&&value===current.memory.memo)allowed.memo=true
 if(a.days!==b.days||a.floor>b.floor)return allowed
 const prior=new Map(a.rows.map(r=>[r.file,r]))
 const next=new Map(b.rows.map(r=>[r.file,r]))
 if(prior.size!==a.rows.length||next.size!==b.rows.length)return allowed
 let added=0,expired=0
 for(const r of a.rows){
   const match=next.get(r.file)
   if(match){
     if(match.date!==r.date||match.content!==r.content)return allowed
   }else{
     if(r.date>=b.floor||r.date<a.floor||!data?.unchangedDiary?.(r.file,r.content))return allowed
     expired++
   }
 }
 for(const r of b.rows){
   if(prior.has(r.file))continue
   if(!events.some(e=>e.kind==='diary'&&e.from===r.file&&e.to===r.content))return allowed
   added++
 }
 if(added||expired)allowed.diary=added&&expired?'diary-roll':added?'diary-new':'diary-expired'
 return allowed
}
export function sections(text){
 const tags=['备忘录','日记','我的日记','近期记忆','过往回忆']
 const names=['memo','diary','diary','recent','recall']
 const ranges=[],values={}
 for(const [i,name] of tags.entries()){
   const open='<'+name+'>',close='</'+name+'>'
   const start=text.indexOf(open),end=text.indexOf(close)
   if(start<0&&end<0)continue
   if(start<0||end<start+open.length||start!==text.lastIndexOf(open)||end!==text.lastIndexOf(close)||values[names[i]])return
   ranges.push({start,end:end+close.length,field:names[i]})
   values[names[i]]=text.slice(start,end+close.length)
 }
 const skeleton=[]
 let pos=0
 for(const r of ranges.sort((a,b)=>a.start-b.start)){
   if(r.start<pos)return
   skeleton.push(text.slice(pos,r.start),r.field)
   pos=r.end
 }
 skeleton.push(text.slice(pos))
 return {shape:hash(skeleton),values}
}
export function sectionHashes(text){
 const parts=text&&sections(text)
 if(parts)return {shape:parts.shape,fields:Object.fromEntries(Object.entries(parts.values).map(([k,v])=>[k,hash(v)]))}
}
export function changedSections(old,text){
 const next=sections(text)
 if(!old||old.shape!==next?.shape)return
 const changed=Object.entries(next.values).filter(([k,v])=>old.fields[k]!==hash(v))
 if(changed.length)return Object.fromEntries(changed)
}
