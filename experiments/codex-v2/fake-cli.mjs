#!/usr/bin/env node
import {createInterface} from 'node:readline'
const emit=x=>console.log(JSON.stringify(x))
let n=0,turns=0
for await(const line of createInterface({input:process.stdin})){
  const {id,method,params}=JSON.parse(line)
  const reply=result=>emit({id,result})
  if(method==='initialize')reply({})
  if(method==='thread/start')reply({thread:{id:'t'+(++n),ephemeral:params.ephemeral}})
  if(method==='thread/unsubscribe')reply({status:'unsubscribed'})
  if(method==='turn/start'){
    const prompt=params.input[0].text
    if(prompt.includes('SESSION_CHECK')){
      const step=Number(prompt.match(/SESSION_CHECK(\d)/g).at(-1).slice(13))
      if(++turns!==step||prompt.includes('conversation_json')!==(step===1))process.exit(2)
      reply({turn:{id:'s'+step}})
      const notify=(method,p)=>emit({method,params:{threadId:params.threadId,turnId:'s'+step,...p}})
      notify('item/completed',{item:{type:'agentMessage',text:'reply'+step}})
      notify('turn/completed',{turn:{id:'s'+step,status:'completed'}})
      continue
    }
    if(!prompt.includes('OK'+n)||!prompt.includes('conversation_json'))process.exit(1)
    const notify=(method,p)=>emit({method,params:{threadId:params.threadId,turnId:'turn',...p}})
    reply({turn:{id:'turn'}})
    const item={id:'msg',type:'agentMessage',phase:'final_answer'}
    notify('item/started',{item})
    for(const delta of ['OK',String(n)])notify('item/agentMessage/delta',{itemId:item.id,delta})
    notify('item/completed',{item:{...item,text:'OK'+n}})
    notify('thread/tokenUsage/updated',{tokenUsage:{last:{inputTokens:100,cachedInputTokens:50,outputTokens:2}}})
    notify('turn/completed',{turn:{id:'turn',status:'completed'}})
  }
}
