// Match only the deterministic transformations in U's appendTurn.
const THINK_PATTERNS = [
  /<(thinking|think)>[\s\S]*?<\/\1>\s*/gi,
  /\[(incipere|finire)\]\s*/gi,
];

function stripThinking(text) {
  let out = String(text ?? "");
  for (const re of THINK_PATTERNS) out = out.replace(re, "");
  return out.trimStart();
}

export function predict(archive,hash){
  const drop=Math.max(0,archive.length+2-2000)
  if(drop>2)return {}
  const kept=archive.slice(drop)
  const clean=kept.map(m=>m.role==='assistant'?{...m,content:stripThinking(m.content)}:m)
  return {expected:hash(clean),pruned:drop,cleaned:hash(kept)!==hash(clean)}
}

export function confirm(w,history,archive,recorded,hash){
  if(!w||w.commit)return
  const fail=value=>{w.save=value}
  if(!w.answer)return fail('no-result')
  if(!Array.isArray(archive)||archive.length<2)return fail('no-pair')
  if(typeof recorded!=='string'||hash(recorded)!==w.answer)return fail('reply-changed')
  if(!Array.isArray(history)||hash(history.slice(0,-1))!==w.trimmed)return fail('history-changed')
  const [u,a]=archive.slice(-2)
  if(u?.role!=='user'||a?.role!=='assistant'||!u.id||!a.id||u.id===a.id)return fail('pair-invalid')
  if(typeof u.content!=='string'||hash(u.content)!==w.user)return fail('user-changed')
  if(history.at(-1)?.role!=='assistant'||!a.content||history.at(-1).content!==a.content)return fail('answer-changed')
  if(!w.expected||hash(archive.slice(0,-2))!==w.expected)return fail('prior-changed')
  // planWindow still checks the exact, unmodified archive read on the next turn.
  w.save=w.pruned?(w.cleaned?'trim-clean':'trim'):w.cleaned?'clean':'exact'
  w.commit={history:hash(history),archive:hash(archive)}
}

export function tailLimit(fullBytes){
  return Math.min(131072,Math.max(65536,Math.floor(fullBytes/3)),fullBytes-1)
}
