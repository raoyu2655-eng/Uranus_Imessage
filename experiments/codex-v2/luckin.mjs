import {readFileSync,writeFileSync,renameSync,unlinkSync,lstatSync,chmodSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {pathToFileURL} from 'node:url'
import {join} from 'node:path'
const anchor="    if(child.kind==='mcd' && orders.trialCapture?.data){"
const capture=`    if(child.kind==='luckin' && orders.trialCapture?.data){
      const source=orders.luckin;
      const mode=source?.extra?.includes?.('还没确认的瑞幸订单')?'pending':source?.mode;
      (orders.trialCapture.data.luckinMarks??=[]).push({mode,mark:marks.at(-1)});
    }
`
const signature='export function menuFrame(messages,span,capture){'
const prepare='export function prepare(old,frame,messages,span,data){'
const update=`export function prepare(old,frame,messages,span,data){
 if(!frame)return
 // Each shape masks exactly one verified slot. Simultaneous changes fail closed.
 const current=frame.luckin=menuFrame(messages,span,data?.luckinMarks,'<瑞幸点单>','</瑞幸点单>')
 const mcd=prepareMcd(old,frame,messages,span,data)
 if(mcd||!current||old?.luckin?.shape!==current.shape||old.prefix===frame.prefix)return mcd
 const mark=data.luckinMarks[0].mark
 return {from:old.luckin.mode,to:current.mode,
  text:'U 系统更新。以下 JSON 字符串完整替换原「消息格式与功能」中的「瑞幸点单」一项，旧菜单、价格及订单提示全部失效。只使用本次版本，不根据该更新主动点单或重复任何操作。其他预设不变。\\n'+JSON.stringify(mark)+'\\n'}
}
function prepareMcd(old,frame,messages,span,data){`
const edits={
 'codex-session/menu.mjs':[
 [signature,"export function menuFrame(messages,span,capture,start='<麦当劳点单>',end='</麦当劳点单>'){"],
 [prepare,update]],
 'prompt.js':[[anchor,capture+anchor]]
}
export function transform(name,src,undo=false){
 const rows=edits[name]
 const active=rows.every(([,b])=>src.includes(b))
 if(!undo&&active)return src
 if(undo&&!active)throw Error('No complete Luckin patch')
 for(let [a,b] of rows){
   if(undo)[a,b]=[b,a]
   if(src.split(a).length!==2||!undo&&src.includes(b))throw Error('Unknown or partial menu patch: '+name)
   src=src.replace(a,()=>b)
 }
 return src
}
export function stage(root,mode){
 if(!['--check','--apply','--undo'].includes(mode))throw Error('Invalid mode')
 const files=Object.keys(edits).map(name=>{
   const file=join(root,name),st=lstatSync(file)
   if(!st.isFile()||st.uid!==process.getuid())throw Error('Unexpected source owner/type')
   const src=readFileSync(file,'utf8'),next=transform(name,src,mode==='--undo')
   execFileSync(process.execPath,['--input-type=module','--check'],{input:next,stdio:['pipe','ignore','pipe']})
   return {file,src,next,mode:st.mode&0o777}
 })
 if(files.every(x=>x.src===x.next)){console.log('Luckin already installed');return}
 if(files.some(x=>x.src===x.next))throw Error('Partial Luckin installation')
 if(mode==='--check'){console.log('PASS Luckin preview, U unchanged');return}
 if(mode==='--undo')files.reverse()
 function swap(x,from,to){
   const tmp=x.file+'.'+randomUUID()
   try{
     writeFileSync(tmp,to,{flag:'wx',mode:0o600})
     chmodSync(tmp,x.mode)
     if(readFileSync(x.file,'utf8')!==from)throw Error('U changed during installation')
     renameSync(tmp,x.file)
   }finally{try{unlinkSync(tmp)}catch(e){if(e.code!=='ENOENT')throw e}}
 }
 const done=[]
 try{for(const x of files){swap(x,x.src,x.next);done.push(x)}}
 catch(e){for(const x of done.reverse())swap(x,x.next,x.src);throw e}
 console.log('CHANGED')
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
 stage('/opt/uranus-ai/app/server/src',process.argv[2])

