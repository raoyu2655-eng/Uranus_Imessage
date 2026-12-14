import {readFileSync,writeFileSync} from 'node:fs'
function once(s,needle,replacement){
  if(s.split(needle).length!==2)throw Error('U source mismatch: '+needle.slice(0,45))
  return s.replace(needle,()=>replacement)
}
export function render(s){
  s=once(s,'function memoryParts(role, config, sent) {','function memoryParts(role, config, sent, guard) {')
  s=once(s,'const all = readMemories(key);','const all = readMemories(key);\n    if(guard)guard.store=all.map(row=>windowHash(row));')
  s=once(s,'      recalledText = formatMemoryLines(recalled);\n    } catch (e) {','      recalledText = formatMemoryLines(recalled);\n    } catch (e) {\n      if(guard)guard.recallFailed=true;')
  s=once(s,'function memoryBlock(entry, role, config, sent) {','function memoryBlock(entry, role, config, sent, guard) {')
  s=once(s,'await memoryParts(role, config, sent);',`await memoryParts(role, config, sent, guard);
  if(guard){
    if(guard.nonRecall)guard.invalid=true;
    guard.nonRecall={recent:recentText?recentText.split('\\n').map(line=>windowHash(line)):[],memo:windowHash(memoText),diary:windowHash(diaryText)};
    guard.recallHash=windowHash(recalledText);
    guard.recalled=!!recalledText;
  }`)
  s=once(s,'opts.trialCapture.memory(await memoryBlock(entry, role, config, sent))','opts.trialCapture.memory(await memoryBlock(entry, role, config, sent, opts.trialCapture.data))')
  s=once(s,'const parts = [];\n  for (const entry of preset.entries)',`const parts = [];
  const guardU=opts?.trialCapture?.data;
  if(guardU){
    guardU.fixed=windowHash([preset,[...world.depths],world.hitNames,role?.maxContext,role?.dropCount,role?.memories,config?.memories,vars.char,vars.user,vars.sep]);
    guardU.custom=[];
  }
  for (const entry of preset.entries)`)
  s=once(s,'const woven = weaveDepths(sent, world.depths);',`const woven = weaveDepths(sent, world.depths);
        if(guardU){
          if(guardU.rendered)guardU.invalid=true;
          guardU.rendered=windowHash(mergeAdjacent(woven));
        }`)
  const custom='parts.push({ role: entry.role ?? "system", content: fill(entry.content ?? "") });'
  s=once(s,custom,custom+`
        if(guardU && parts.at(-1).role==='system' && /\\{\\{\\s*lastusermessage\\s*\\}\\}/i.test(entry.content??''))guardU.custom.push(parts.at(-1).content.trim());`)
  return "import {fingerprint as windowHash} from './codex-session/window.mjs'\n"+s
}
export function delivery(s){
  const anchor='runner.history.set(sessionId, built.history);'
  const start=s.indexOf('const trialCapture=eps.chat')
  const end=s.indexOf('trialRegisterV2(messages',start)
  if(start<0||end<start)throw Error('Missing installed V2 renderer')
  s=s.slice(0,start)+once(s.slice(start,end),anchor,`if(trialCapture)beginWindow(trialCapture.data,runner.history.get(sessionId),built.history,readSession(sessionId).messages,isReroll);
  `+anchor)+s.slice(end)
  const hist=s.indexOf('const forHist = normalizeForHistory(recorded, freshConfig.chat);',end)
  const append=s.indexOf('    appendTurn(\n      sessionId,',hist)
  const after=s.indexOf('\n  } catch (e)',append)
  if(hist<0||append<hist||append-hist>900||after<append||after-append>1200||!s.slice(append,after).includes('content: forHist'))throw Error('Unknown iMessage append path')
  s=s.slice(0,append)+'    const savedWindowU = '+s.slice(append,after).trimStart()+
    '\n    if(trialCapture)commitWindow(trialCapture.data.window,hist,savedWindowU?.messages,recorded);'+s.slice(after)
  const inject='const messages = mcpKit ? injectToolPrompt(withPhone, mcpKit) : withPhone;'
  const bound=s.indexOf('trialRegisterV2(messages',start)
  s=s.slice(0,start)+once(s.slice(start,bound),inject,inject+'\n  if(trialCapture)bindInjections(trialCapture.data,built.messages,withPhone,messages);')+s.slice(bound)
  return "import {beginWindow,commitWindow,bindInjections} from './codex-session/window.mjs'\n"+s
}
export function session(s){
  s=once(s,"    const reuse=reason==='append'",`    const frame=windowFrame(messages,span,source?.data)
    let windowPlan
    if((old?.frame||source?.data?.fixed)&&old?.worker.ready()&&old.signature===signature){
      windowPlan=planWindow(old.frame,frame,messages,span,full)
      if(windowPlan.stop==='no-proof')windowPlan.stop=source?.data?.proof??old.proof??'no-prior-frame'
      if(windowPlan.stop)reason='window-reset'
      else if(reason!=='append'||old.frame.round>0||windowPlan.memoryChanges.length)reason='window-update'
    }
    const refresh=reason==='window-update'
    const reuse=reason==='append'||refresh`)
  s=once(s,"['prefix-changed','suffix-changed'", "['window-reset','prefix-changed','suffix-changed'")
  s=once(s,'const update=reuse&&','const update=reuse&&!refresh&&')
  s=once(s,'const prompt=reuse?', 'const prompt=refresh?windowPlan.prompt:reuse?')
  s=once(s,'entry.dynamic=stamp(view.state)',`entry.dynamic=stamp(view.state)
      entry.proof=source?.data?.proof
      if(frame){
        frame.w.answer=hash(JSON.stringify(result))
        frame.round=reuse?(old.frame?.round??0)+1:0
        entry.frame=frame
      }`)
  s=once(s,'updates:reuse?Object.keys(patch):[]',`updates:refresh?['history-and-suffix']:reuse?Object.keys(patch):[],window:windowPlan?.stop??frame?.round,trim:frame?.w.dropped,tailBytes:windowPlan?.bytes,proof:entry.proof,added:frame?.added,blocks:windowPlan?.blocks,memoryChanges:windowPlan?.memoryChanges`)
  return "import {windowFrame,planWindow} from './window.mjs'\n"+s
}
if(process.argv[2]==='--stage'){
  for(const [file,fn] of [['prompt.js',render],['imessage.js',delivery],['codex-session/sessions.mjs',session]]){
    writeFileSync(file,fn(readFileSync(file,'utf8')))
  }
}
