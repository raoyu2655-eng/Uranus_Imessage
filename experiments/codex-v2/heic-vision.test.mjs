import {normalizeHeicU,stage} from './heic-vision.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,rmSync,writeFileSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
const ep={model:'deepseek-ai/DeepSeek-V4.1-Flash'}
// Synthetic 128x96 HEVC still with red and blue halves.
const img={mimeType:'image/heic',base64:'AAAAGGZ0eXBoZWljAAAAAG1pZjFoZWljAAABP21ldGEAAAAAAAAAJGhkbHIAAAAAAAAAAHBpY3QAAAAAAAAAAAAAAAAAAAAAAAAADnBpdG0AAAAAAAEAAAAeaWxvYwAAAABEAAABAAEAAAABAAABXwAAACYAAAAjaWluZgAAAAAAAQAAABVpbmZlAgAAAAABAABodmMxAAAAAMBpcHJwAAAAomlwY28AAAB2aHZjQwEBYAAAAJAAAAAAAB7wAPz9+PgAAA8DoAABABhAAQwB//8BYAAAAwCQAAADAAADAB6VmAmhAAEAKUIBAQFgAAADAJAAAAMAAAMAHqAQIGFllZpJMrwFoCAAAAMAIAAAAwMhogABAAdEAcFytCJAAAAAFGlzcGUAAAAAAAAAgAAAAGAAAAAQcGl4aQAAAAADCAgIAAAAFmlwbWEAAAAAAAAAAQABA4ECAwAAAC5tZGF0AAAAIigBrx2A98+A//HMH8peFzOVrsdT/9TPx5mUf1JkaWnZsmA='}
test('HEIC and HEIF turn into JPEG, red and blue preserved',async()=>{
 for(const mimeType of ['image/heic','image/heif']){
  const copy=await normalizeHeicU(ep,{...img,mimeType})
  assert.equal(copy.mimeType,'image/jpeg')
  const data=execFileSync('/usr/bin/convert',['jpeg:-','-resize','2x1!','-depth','8','rgb:-'],{input:Buffer.from(copy.base64,'base64')})
  assert.ok(data.length===6&&data[0]>170&&data[2]<85&&data[3]<85&&data[5]>170)
 }
})
test('untouched screenshots, other models, rejected broken input',async()=>{
 for(const mimeType of ['image/png','image/jpeg','image/avif']){
  const original={...img,mimeType}
  assert.equal(await normalizeHeicU(ep,original),original)
 }
 assert.equal(await normalizeHeicU({model:'gemini'},img),img)
 await assert.rejects(normalizeHeicU(ep,{...img,base64:img.base64.slice(0,36)}))
})
test('installed wrapper changes the data URI, undo restores original',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'heic-test-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 const file=join(dir,'mock.mjs')
 const src='function logDebug(){}\nexport async function describeImage(endpoint, prompt, image) {const mimeType=image.mimeType;return `data:${mimeType};base64,${image.base64}`}'
 writeFileSync(file,src)
 stage(file,'--apply')
 const m=await import(file)
 assert.match(await m.describeImage(ep,'',img),/^data:image\/jpeg;base64,\/9j/)
 stage(file,'--undo')
 assert.equal(readFileSync(file,'utf8'),src)
})
