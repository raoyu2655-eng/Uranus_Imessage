import {randomBytes} from 'node:crypto'
import {pathToFileURL} from 'node:url'
import {capture,register} from './dynamic.mjs'
import {scopeFromMeta} from './history.mjs'
export async function checkUpdates(chatRaw,report=console.log){
  const sys=content=>({role:'system',content})
  const start=randomBytes(4).toString('hex'),extra=randomBytes(4).toString('hex')
  const history=[{role:'user',content:'Do not use tools. Reply only OK1.'}]
  for(const round of [1,2]){
    const c=capture()
    const memory=c.memory('<记忆库>\nA='+start+(round===2?'\nB='+extra:'')+'\n</记忆库>')
    const time=c.clock(round===1?'12:00':'13:27')
    const messages=[sys(memory+'\n\n<Chat_History>'),...history,sys('</Chat_History>\n\n<消息格式与功能>提醒当前时间 '+time+'</消息格式与功能>')]
    register(messages,{scope:scopeFromMeta({userId:'synthetic',roleId:'one',sessionId:'local'}),data:c.data})
    const r=await chatRaw({url:'codex://local',codexSessionV2:true,model:'gpt-6.3-astra'},messages,{params:{codexReasoningEffort:'medium'}})
    const matched=r.content===(round===1?'OK1':time+' '+start+' '+extra)
    report({round,matched})
    if(!matched)throw Error('Mismatch')
    history.push({role:'assistant',content:r.content},{role:'user',content:'Do not use tools. Output only the updated reminder time (HH:MM), value of A and value of B, separated by single spaces. No labels.'})
  }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const {chatRaw,close}=await import('./trial.mjs')
  try{await checkUpdates(chatRaw)}catch{console.error('动态验证未通过，已停止。');process.exitCode=1}finally{close()}
}
