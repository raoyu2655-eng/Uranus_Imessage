import test from 'node:test'
import assert from 'node:assert/strict'
import {panel,settings} from './web-stage.mjs'
test('provider setting defaults off and applies only to local Codex',async()=>{
 const src=`const str=x=>x||''
export function normalizeProvider(input, id){
 return {id,url: str(input?.url).trim(),}
}
function normalizeProviders(){}
export function resolveEndpoint(provider){
 return {url: provider.url,}
}`
 const m=await import('data:text/javascript,'+encodeURIComponent(settings(src)))
 const go=(url,codexSessionV2)=>m.resolveEndpoint(m.normalizeProvider({url,codexSessionV2},'test'))
 assert.deepEqual(go('codex://local',true),{url:'codex://local',codexSessionV2:true})
 for(const x of [false,undefined,'true'])assert.deepEqual(go('codex://local',x),{url:'codex://local'})
 assert.deepEqual(go('https://example.org',true),{url:'https://example.org'})
})
test('mode switch is inside provider card and does not replace login controls',()=>{
 const source='export function ProviderSettings(){return <Card><div className="grid grid-cols-1 gap-6 sm:grid-cols-2"><Field label="ID"/></div><Login/></Card>}'
 const output=panel(source,'function CodexSessionMode(){}')
 assert.match(output,/<Card><CodexSessionMode/)
 assert.ok(output.includes('<Login/>'))
 assert.throws(()=>panel(output,''))
 assert.throws(()=>panel('unknown',''))
})
