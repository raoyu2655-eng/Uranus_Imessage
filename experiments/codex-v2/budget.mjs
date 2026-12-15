const valid=n=>Number.isSafeInteger(n)&&n>0
export function nextState(previous,stats,continued,bytes){
  const used=valid(stats?.input)&&Number.isSafeInteger(stats.output)&&stats.output>=0?stats.input+stats.output:null
  const limit=valid(stats?.limit)?stats.limit:null
  const growth=continued&&used&&previous?.used?stats.input-previous.used:null
  const observed=growth>0&&bytes>=8192?growth/bytes:0
  return {used,limit,round:continued?previous.round+1:0,
    ratio:Math.max(.4,continued?previous.ratio:0,observed),
    compacted:!!(continued&&(stats?.compacted||growth!==null&&growth< -2048))}
}
export function decide(state,bytes){
  if(state?.compacted)return {stop:'compacted'}
  if(!valid(state?.limit)||!valid(state?.used))
    return {mode:'fallback',stop:state?.round>=2?'round-limit':undefined}
  // Heuristic, not a tokenizer. Allow extra envelope and output space.
  const estimate=Math.ceil(bytes*state.ratio*1.25)+2048
  const reserve=Math.max(16384,Math.ceil(state.limit*.05))
  const remaining=state.limit-state.used-estimate-reserve
  return {mode:'dynamic',used:state.used,limit:state.limit,estimate,reserve,remaining,
    stop:remaining<0?'context-budget':undefined}
}
