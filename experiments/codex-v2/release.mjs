// Prepare a minimal overlay from staged U sources. No import of the live application.
import {readFileSync,writeFileSync,mkdirSync,copyFileSync} from 'node:fs'
const read=f=>readFileSync(f,'utf8')
const out='overlay/server/src/'
mkdirSync(out+'codex-session',{recursive:true})
mkdirSync('overlay/client/src/panels',{recursive:true})
function patch(text,anchor,updated){
  if(text.split(anchor).length!==2)throw Error('Unexpected U source at '+anchor.slice(0,55))
  return text.replace(anchor,()=>updated)
}
for(const f of ['lifecycle','sessions','history','dynamic','codex-v2']){
  copyFileSync(f+'.mjs',out+'codex-session/'+f+'.mjs')
}
copyFileSync('api.preview.jsx','overlay/client/src/panels/api.jsx')
const watch="import {resetSessions as resetUCodexSessions} from './codex-session/lifecycle.mjs'\n"
let auth=read('codex-auth.mjs')
for(const name of ['startCodexDeviceLogin','codexLogout']){
  const anchor='export async function '+name+'(){'
  auth=patch(auth,anchor,anchor+'\n resetUCodexSessions();')
}
auth=patch(auth,'if(msg.params?.success){', 'if(msg.params?.success){resetUCodexSessions();')
writeFileSync(out+'codex-auth.mjs',watch+auth)
writeFileSync(out+'codex-chat.mjs',read('prompt.mjs'))
let config=read('config.preview.mjs')
const save='export function saveConfig(config) {'
config=patch(config,save,save+'\n  resetUCodexSessions();')
writeFileSync(out+'config.js',watch+config)
writeFileSync(out+'imessage.js',read('imessage.preview.mjs').replace("from './dynamic.mjs'","from './codex-session/dynamic.mjs'").replace("from './history.mjs'","from './codex-session/history.mjs'"))
copyFileSync('prompt.preview.mjs',out+'prompt.js')
const adapter=`import {sessions as makeUSessions} from './codex-session/sessions.mjs'
import {context as uSessionContext} from './codex-session/dynamic.mjs'
import {onReset as onUSessionReset} from './codex-session/lifecycle.mjs'
import {CodexRPC as USessionRPC} from './codex-auth.mjs'
import {makePrompt as makeUPrompt} from './codex-chat.mjs'
const uThreads=makeUSessions(()=>new USessionRPC().connect(),makeUPrompt,{trialDefaults:false})
onUSessionReset(uThreads.close)
`
const start='async function chatRaw(endpoint, messages, opts = {}) {'
const hook=`
  if (endpoint?.url?.trim()==='codex://local' && endpoint.codexSessionV2===true && uSessionContext(messages)?.scope) {
    try {
      const content=await uThreads.run(messages,{
        model:String(endpoint.model??''),timeoutMs:opts.timeout,signal:opts.signal,
        reasoningEffort:opts.params?.codexReasoningEffort||endpoint.codexReasoningEffort||''
      })
      opts.onDelta?.(content)
      return {content,toolCalls:[],toolsDropped:Boolean(opts.tools?.length)}
    } catch(error) {
      if(error?.aborted)throw error
      throw Error('Codex V2 会话未完成，请检查账号、模型或切回原版。')
    }
  }
`
writeFileSync(out+'llm.js',adapter+patch(read('llm.js'),start,start+hook))
