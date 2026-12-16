import {readFileSync,writeFileSync,renameSync,unlinkSync,lstatSync,chmodSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {pathToFileURL} from 'node:url'

let visionQueueU=Promise.resolve()
export async function normalizeHeicU(endpoint,image){
 if(!/^image\/hei[cf]$/i.test(image?.mimeType||'')||
    !/^(?:deepseek-ai\/)?DeepSeek-V4\.1-Flash(?:-1017)?$/i.test(String(endpoint?.model||'').trim()))return image
 const task=visionQueueU.then(async()=>{
   const {execFile}=await import('node:child_process')
   const bytes=Buffer.from(image.base64,'base64')
   if(!bytes.length||bytes.length>20*1024*1024||bytes.toString('ascii',4,8)!=='ftyp')
     throw Error('HEIC 文件无效或超过 20 MiB')
   const args=['-limit','thread','1','-limit','memory','192MiB','-limit','map','256MiB','-limit','disk','512MiB',
     'heic:-[0]','-auto-orient','-resize','2048x2048>','-strip','-quality','89','jpeg:-']
   const jpg=await new Promise((resolve,reject)=>{
     const proc=execFile('/usr/bin/convert',args,{encoding:'buffer',timeout:30000,killSignal:'SIGKILL',maxBuffer:8*1024*1024,
       env:{PATH:'/usr/bin:/bin',LANG:'C',OMP_NUM_THREADS:'1'}},(err,out)=>{
       if(err||out.length<100||out[0]!==255||out[1]!==216||out.at(-2)!==255||out.at(-1)!==217)
         return reject(Error('HEIC 转 JPEG 失败，请检查 ImageMagick / libheif，或发送照片截图'))
       resolve(out)
     })
     proc.stdin?.on('error',()=>{})
     proc.stdin?.end(bytes)
   })
   return {...image,name:'vision.jpg',mimeType:'image/jpeg',base64:jpg.toString('base64')}
 })
 visionQueueU=task.then(()=>{},()=>{})
 return task
}
const before='export async function describeImage(endpoint, prompt, image) {'
const after='let visionQueueU=Promise.resolve()\n'+normalizeHeicU.toString()+'\n'+before+
 '\n  const originalImageU=image;\n  image=await normalizeHeicU(endpoint,image);\n  if(image!==originalImageU)logDebug("视觉","HEIC/HEIF 已转换为 JPEG（仅识图副本）");'
export function change(src,mode){
 if(!['--check','--apply','--undo'].includes(mode))throw Error('Unknown mode')
 const undo=mode==='--undo'
 const original=src.replace(after,()=>before)
 if(original.split(before).length!==2||original.includes('normalizeHeicU')||!original.includes('data:${mimeType};base64,${image.base64}'))throw Error('Unrecognized vision source')
 if(undo&&!src.includes(after))throw Error('HEIC patch not installed')
 return undo?original:original.replace(before,()=>after)
}
export function stage(file,mode){
 const st=lstatSync(file)
 if(!st.isFile()||st.uid!==process.getuid())throw Error('Unexpected vision source owner or type')
 const src=readFileSync(file,'utf8'), next=change(src,mode)
 if(next===src){console.log('HEIC already installed');return}
 execFileSync(process.execPath,['--input-type=module','--check'],{input:next})
 if(mode==='--check'){console.log('PASS HEIC preview, U unchanged');return}
 const tmp=file+'.'+randomUUID()
 try{
   writeFileSync(tmp,next,{flag:'wx',mode:0o600})
   chmodSync(tmp,st.mode&0o777)
   if(readFileSync(file,'utf8')!==src)throw Error('Vision source changed during install')
   renameSync(tmp,file)
 }finally{try{unlinkSync(tmp)}catch(e){if(e.code!=='ENOENT')throw e}}
 console.log('CHANGED')
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
 stage('/opt/uranus-ai/app/server/src/llm.js',process.argv[2])
