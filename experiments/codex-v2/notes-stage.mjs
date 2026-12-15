import {readFileSync,writeFileSync} from 'node:fs'
function once(s,a,b){
 if(s.split(a).length!==2)throw Error('Unexpected U source '+a.slice(0,45))
 return s.replace(a,()=>b)
}
export function writer(s){
 s=once(s,'  const before = lineCount(readMemo(key));','  const previousMemoU=readMemo(key);\n  const before = lineCount(previousMemoU);')
 s=once(s,'  writeMemo(key, text);','  if(writeMemo(key, text))noteMemoU(key,previousMemoU,text);')
 const anchor='  const file = writeDiary(key, localDate(now), text);'
 s=once(s,anchor,anchor+'\n  if(file)noteDiaryU(key,file,text);')
 return "import {generatedMemo as noteMemoU,generatedDiary as noteDiaryU} from './codex-session/notes.mjs'\n"+s
}
export function renderNotes(s){
 s=once(s,'    diaryText = readRecentDiaries(key, days)',`    const noteTimeU=new Date()
    const noteRowsU=readRecentDiaries(key,days,noteTimeU)
    if(guard)captureNotesU(guard,key,noteRowsU,days,noteTimeU,noteDateU,{list:()=>listNotesU(key),load:file=>readNoteU(key,file)})
    diaryText = noteRowsU`)
 s=once(s,'  return { recentText, recalledText, memoText, diaryText };',`  if(guard&&!guard.notes)captureNotesU(guard,key,[],0,new Date(),noteDateU,null)
  return { recentText, recalledText, memoText, diaryText };`)
 return "import {captureNotes as captureNotesU} from './codex-session/notes.mjs'\nimport {localDate as noteDateU,listDiaries as listNotesU,readDiary as readNoteU} from './memorystore.js'\n"+s
}
export function windowNotes(s){
 s=once(s,'const memory={selection:data.selection,','const memory={notes:data.notes,selection:data.selection,')
 s=once(s,"if(a.memo!==b.memo)blocks.push('memo-changed')", "if(a.memo!==b.memo){if(frame.allowed?.memo)memoryChanges.push('memo-auto');else blocks.push('memo-changed')}")
 return once(s,"if(a.diary!==b.diary)blocks.push('diary-changed')","if(a.diary!==b.diary){if(frame.allowed?.diary)memoryChanges.push(frame.allowed.diary);else blocks.push('diary-changed')}")
}
export function sessionNotes(s){
 return "import {authorize as verifyNotesU} from './notes.mjs'\n"+once(s,'    let windowPlan','    if(frame)frame.allowed=verifyNotesU(old?.frame,frame,source?.data)\n    let windowPlan')
}
export function deltaNotes(s){
 s=once(s,'   recent:s?.values.memory?', '   sections:sectionHashes(s?.values.memory),\n   recent:s?.values.memory?')
 s=once(s,'     const recent=recentPart(text,hash)',`     const fields=changedSections(old.sections,text)
     if(fields){Object.assign(changes,fields);continue}
     const recent=recentPart(text,hash)`)
 return "import {sectionHashes,changedSections} from './notes.mjs'\n"+once(s,'记忆库中的近期记忆(recent)','记忆库中的备忘录(memo)、日记或我的日记(diary)、近期记忆(recent)')
}
if(process.argv[2]==='--notes-stage'){
 const store=readFileSync(process.argv[3],'utf8')
 for(const needle of ['export function localDate(','export function listDiaries(','export function readDiary(','from.setDate(from.getDate() - n)','d.date >= floor'])if(!store.includes(needle))throw Error('Unknown diary store')
 for(const [file,fn] of [['memory.js',writer],['prompt.js',renderNotes],['codex-session/window.mjs',windowNotes],['codex-session/sessions.mjs',sessionNotes],['codex-session/delta.mjs',deltaNotes]])writeFileSync(file,fn(readFileSync(file,'utf8')))
}
