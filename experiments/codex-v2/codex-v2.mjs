// U-only experimental adapter. A busy worker is never shared.
export function createAdapter(connect,makePrompt,{idleMs=120000,log=console.info,trialDefaults=false,trialPair=false,trialSession=false}={}){
  let warm,timer,pairId,pairModel,pairEffort
  const close=()=>{clearTimeout(timer);warm?.close();warm=null}
  async function run(messages,{model='',reasoningEffort='',signal,timeoutMs=300000,onDelta,continuePair=false,rotateThread=false}={}){
    const effort=String(reasoningEffort||process.env.URANUS_CODEX_REASONING_EFFORT||'medium').trim().toLowerCase()
    if(!['low','medium','high','xhigh'].includes(effort)||model&&!/^[\w.-]{2,100}$/.test(model))throw Error('Invalid Codex settings')
    const prompt=makePrompt(messages)
    const aborted=()=>Object.assign(Error('Codex cancelled'),{aborted:true})
    if(signal?.aborted)throw aborted()
    let rpc=warm,finished=false,threadId,turnId,usage,last='',active=false
    const begin=Date.now()
    let reused=!!rpc&&!rpc.closed
    if(continuePair&&(!trialPair||!pairId||!reused||model!==pairModel||effort!==pairEffort))
      throw Error('No matching trial thread')
    if(continuePair)threadId=pairId
    if(rotateThread&&(!trialSession||!trialPair||continuePair||!pairId||model!==pairModel||effort!==pairEffort))throw Error('Invalid rotation')
    if(trialPair&&!continuePair&&pairId&&!rotateThread)throw Error('Pair already started')
    warm=null;clearTimeout(timer)
    let cancel,resolve,reject
    const stop=new Promise((_,r)=>{cancel=r})
    const complete=new Promise((y,n)=>{resolve=y;reject=n})
    complete.catch(()=>{})
    const abort=()=>cancel(aborted())
    const lost=()=>cancel(Error('Codex disconnected'))
    const timeout=setTimeout(()=>cancel(Error('Codex timeout')),Math.min(300000,Math.max(1000,Number(timeoutMs)||300000)))
    signal?.addEventListener('abort',abort,{once:true})
    const race=p=>Promise.race([p,stop])
    const early=[]
    const finalIds=new Set()
    const event=({method,params:p,id})=>{
      if(id!=null)return cancel(Error('Unexpected Codex server request'))
      if(!active||p?.threadId!==threadId)return
      if(!turnId){
        if(early.length>4096)return cancel(Error('Too many early events'))
        early.push({method,params:p});return
      }
      if((p.turnId??p.turn?.id)!==turnId)return
      const item=p.item
      if(method==='thread/tokenUsage/updated')usage=p.tokenUsage?.last??usage
      if(method==='item/started'){
        if(item?.type==='agentMessage'&&item.phase==='final_answer')finalIds.add(item.id)
        if(['commandExecution','fileChange','mcpToolCall','dynamicToolCall','webSearch'].includes(item?.type))
          return cancel(Error('Unexpected Codex tool activity'))
      }
      if(method==='item/agentMessage/delta'&&finalIds.has(p.itemId)&&typeof p.delta==='string'){
        try{onDelta?.(p.delta)}catch{}
      }
      if(method==='item/completed'&&item?.type==='agentMessage'&&item.phase!=='commentary'&&typeof item.text==='string')last=item.text
      if(method==='turn/completed'){
        if(p.turn.status!=='completed'||!last.trim())reject(Error('No completed Codex answer'))
        else resolve(last.trim())
      }
    }
    try{
      const retired=rotateThread?pairId:null
      if(rotateThread){
        pairId=null
        let clean=false
        if(reused){
          try{
            const u=await race(rpc.call('thread/unsubscribe',{threadId:retired},2000))
            clean=u?.status==='unsubscribed'&&!rpc.closed
          }catch{/* only reconnect before submitting a turn */}
        }
        if(!clean){rpc?.close();rpc=null;reused=false}
        if(signal?.aborted)throw aborted()
      }
      if(!reused)rpc=await race(connect().then(x=>{if(finished)x.close();return x}))
      rpc.on('closed',lost);rpc.on('notification',event)
      if(!continuePair){
      const started=await race(rpc.call('thread/start',{
        ...(model&&model!=='codex-default'?{model}:{}),ephemeral:true,sandbox:'read-only',
        approvalPolicy:'never',...(trialDefaults?{}:{config:{'features.shell_tool':false,'features.multi_agent':false,web_search:'disabled'}})
      }))
      threadId=started?.thread?.id
      if(!threadId||threadId===retired||started.thread.ephemeral!==true)throw Error('Expected fresh ephemeral thread')
      }
      const setupMs=Date.now()-begin
      active=true
      const startedTurn=await race(rpc.call('turn/start',{threadId,effort,input:[{type:'text',text:prompt,text_elements:[]}]},30000))
      turnId=startedTurn?.turn?.id
      if(!turnId)throw Error('Missing turn id')
      for(const item of early)event(item)
      const content=await race(complete)
      active=false
      const n=v=>Number.isSafeInteger(v)&&v>=0?v:null
      const input=n(usage?.inputTokens),cached=n(usage?.cachedInputTokens)
      const metrics={model:model||'default',effort,reused,...(trialSession?{setupMs,elapsedMs:Date.now()-begin}:{}),input,cached,output:n(usage?.outputTokens),thinking:n(usage?.reasoningOutputTokens),
        hit:input&&cached!=null?+(100*cached/input).toFixed(2):null}
      log('[U V2]',JSON.stringify(metrics))
      if(trialPair){
        if((trialSession||!continuePair)&&!rpc.closed){
          pairId=threadId;pairModel=model;pairEffort=effort
          rpc.off('notification',event);rpc.off('closed',lost)
          warm=rpc;rpc=null;timer=setTimeout(close,idleMs);timer.unref()
        }
        return content
      }
      try{
        const u=await race(rpc.call('thread/unsubscribe',{threadId},2000))
        if(u?.status==='unsubscribed'&&!warm&&!rpc.closed){
          rpc.off('notification',event);rpc.off('closed',lost)
          warm=rpc;rpc=null;timer=setTimeout(close,idleMs);timer.unref()
        }
      }catch{/* discard worker on incompatible cleanup */}
      return content
    }finally{
      finished=true;clearTimeout(timeout);signal?.removeEventListener('abort',abort)
      rpc?.off('notification',event);rpc?.off('closed',lost);rpc?.close()
    }
  }
  return {run,close,ready:()=>!!warm&&!warm.closed}
}
