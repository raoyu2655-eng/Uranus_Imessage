// Only the trusted renderer can supply this proof. Do not log row hashes or timestamps.
export function recentProof(inject,now,rows,hash){
 const days=Number(inject.days??3)
 const cutoff=now-days*86400000
 if(!inject.enabled||!Number.isFinite(cutoff)||days<0||!Array.isArray(rows))return
 const kept=[]
 for(const row of rows){
   const ts=Number(row?.timestamp)
   if(!Number.isSafeInteger(ts)||ts<cutoff||ts<=0)return
   kept.push({ts,key:hash(row)})
 }
 return {days,cutoff,kept}
}
export function expiredOnly(a,b){
 const x=a.selection,y=b.selection
 if(!x||!y||x.days!==y.days||x.cutoff>=y.cutoff)return false
 if(!Array.isArray(a.store)||!Array.isArray(b.store)||!a.store.length||
    a.store.length!==b.store.length||!a.store.every((v,i)=>v===b.store[i]))return false
 const retained=x.kept.filter(r=>r.ts>=y.cutoff)
 return retained.length<x.kept.length&&retained.length===y.kept.length&&
   retained.every((r,i)=>r.ts===y.kept[i].ts&&r.key===y.kept[i].key)
}
export function recentPart(text,hash){
 const open='<近期记忆>',close='</近期记忆>'
 const i=text.indexOf(open),j=text.indexOf(close)
 if(i<0||j<i+open.length||i!==text.lastIndexOf(open)||j!==text.lastIndexOf(close))return
 return {shape:hash([text.slice(0,i),text.slice(j+close.length)]),value:text.slice(i,j+close.length)}
}
