// Transform temporary source copies only. Do not import or run the live U service.
import {readFileSync,writeFileSync} from 'node:fs'
function once(s,needle,replacement){
  if(s.split(needle).length!==2)throw Error('U renderer source differs at '+needle.slice(0,32))
  return s.replace(needle,()=>replacement)
}
let prompt=readFileSync('prompt.js','utf8')
let im=readFileSync('imessage.js','utf8')
prompt=once(prompt,'/g, st.now)','/g, orders.trialCapture ? orders.trialCapture.clock(st.now) : st.now)')
prompt=once(prompt,'reminder: opts?.reminder })','reminder: opts?.reminder, trialCapture: opts?.trialCapture })')
const mem='await memoryBlock(entry, role, config, sent)'
prompt=once(prompt,'content: '+mem+',','content: opts?.trialCapture ? opts.trialCapture.memory('+mem+') : '+mem+',')
im="import {capture as trialCaptureV2,register as trialRegisterV2} from './dynamic.mjs'\nimport {scopeFromMeta as trialScopeV2} from './history.mjs'\n"+im
const marker='const reminder = await reminderStateFor(freshRole);'
im=once(im,marker,marker+"\n  const trialCapture=eps.chat?.url?.trim()==='codex://local' && eps.chat?.codexSessionV2===true?trialCaptureV2():null;")
const begin=im.indexOf('const trialCapture=')
const split=im.indexOf('notePrompt(promptMeta, messages);',begin)
if(split<0)throw Error('No iMessage prompt metadata')
const head=im.slice(0,begin)
const block=once(im.slice(begin,split),'{ luckin, mcd, reminder }','{ luckin, mcd, reminder, trialCapture }')
im=head+block+'if(trialCapture && [promptMeta.userId,promptMeta.roleId,promptMeta.sessionId].every(x=>typeof x==="string"&&x.trim()))trialRegisterV2(messages,{scope:trialScopeV2(promptMeta),data:trialCapture.data});\n  '+im.slice(split)
writeFileSync('prompt.preview.mjs',prompt,{flag:'wx'})
writeFileSync('imessage.preview.mjs',im,{flag:'wx'})
console.log('PASS U source anchors: reminder, memory, iMessage promptMeta')
