import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,writeFileSync,copyFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {pathToFileURL} from 'node:url'
test('U preview retains its original runCodexChat binding and standalone trial loads',async t=>{
  const cwd=mkdtempSync(join(tmpdir(),'u-stage-'))
  t.after(()=>rmSync(cwd,{recursive:true,force:true}))
  for(const f of ['stage.mjs','hook.txt','codex-v2.mjs','sessions.mjs','history.mjs','dynamic.mjs'])copyFileSync(new URL(f,import.meta.url),join(cwd,f))
  const write=(f,s)=>writeFileSync(join(cwd,f),s)
  write('codex-auth.mjs','export class CodexRPC {}')
  write('codex-chat.mjs','function makePrompt(messages){return messages};export function runCodexChat(){return "original"}')
  write('llm.js',`import { runCodexChat } from "./codex-chat.mjs";
async function chatRaw(endpoint, messages, opts = {}) {
  if(endpoint.url==="codex://local")return await runCodexChat(messages,opts)
  const label = opts.label ?? "API";
  return label
}
export {chatRaw}`)
  execFileSync(process.execPath,['stage.mjs'],{cwd})
  for(const f of ['llm.preview.mjs','trial.mjs']){
    const m=await import(pathToFileURL(join(cwd,f)))
    assert.equal(await m.chatRaw({url:'codex://local'},[]),'original')
    assert.equal(await m.chatRaw({url:'codex://local',codexSessionV2:true},[]),'original')
  }
})
