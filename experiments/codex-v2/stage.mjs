import {readFileSync,writeFileSync} from 'node:fs'
const read=f=>readFileSync(f,'utf8')
const write=(f,s)=>writeFileSync(f,s,{flag:'wx',mode:0o600})
const auth=read('codex-auth.mjs'),chat=read('codex-chat.mjs'),llm=read('llm.js')
if(!auth.includes('export class CodexRPC')||!chat.includes('function makePrompt(messages)'))throw Error('Unknown U adapter')
write('prompt.mjs',chat+'\nexport {makePrompt}\n')
const start=llm.indexOf('async function chatRaw(endpoint, messages, opts = {}) {')
const end=llm.indexOf('  const label = opts.label ?? "API";',start)
const block=llm.slice(start,end)
if(start<0||end<0||!block.includes('await runCodexChat(messages,')||!block.includes('codex://local')||block.length>2500)throw Error('Unknown U chatRaw')
const hook=read('hook.txt')
const patched=block.replace('opts = {}) {','opts = {}) {\n'+hook)
const imports=`import {context as uV2Context} from './dynamic.mjs'
import {sessions} from './sessions.mjs'
import {createAdapter} from './codex-v2.mjs'
import {CodexRPC} from './codex-auth.mjs'
import {makePrompt} from './prompt.mjs'
const sessionV2=sessions(()=>new CodexRPC().connect(),makePrompt)
const v2=createAdapter(()=>new CodexRPC().connect(),makePrompt)
`
// Only the standalone harness lacks U's existing codex-chat import.
write('trial.mjs',imports+`import {runCodexChat} from './codex-chat.mjs'
export const close=()=>{v2.close();sessionV2.close()}
export `+patched+'  throw Error("Trial accepts local Codex only")\n}\n')
write('llm.preview.mjs',imports+llm.slice(0,start)+patched+llm.slice(end))
