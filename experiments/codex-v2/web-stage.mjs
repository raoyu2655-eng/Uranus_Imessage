import {readFileSync,writeFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
function after(source,anchor,addition){
  if(source.split(anchor).length!==2)throw Error('U web source differs: '+anchor)
  return source.replace(anchor,()=>anchor+addition)
}
export function panel(source,component){
  const start=source.indexOf('export function ProviderSettings(')
  if(start<0||source.includes('CodexSessionMode'))throw Error('Unexpected U provider panel')
  const field=source.indexOf('<Field label="ID"',start)
  const host=source.lastIndexOf('<div className="grid grid-cols-1 gap-6 sm:grid-cols-2">',field)
  if(host<start||field-host>150)throw Error('Provider settings layout changed')
  return source.slice(0,host)+'<CodexSessionMode provider={provider} updateProvider={updateProvider} />\n        '+source.slice(host)+'\n'+component
}
export function settings(source){
  if(source.includes('codexSessionV2'))throw Error('Existing V2 setting')
  const start=source.indexOf('function normalizeProvider(input, id)')
  const end=source.indexOf('function normalizeProviders(',start)
  const route=source.indexOf('export function resolveEndpoint(',end)
  const next=source.indexOf('\n}',route)
  if(start<0||end<0||route<0||next<0)throw Error('U provider configuration layout changed')
  const normalized=after(source.slice(start,end),'url: str(input?.url).trim(),',
    '\n    ...(str(input?.url).trim()==="codex://local" ? {codexSessionV2:input?.codexSessionV2===true} : {}),')
  const resolved=after(source.slice(route,next),'url: provider.url,',
    '\n    ...(provider.url==="codex://local" && provider.codexSessionV2===true ? {codexSessionV2:true} : {}),')
  return source.slice(0,start)+normalized+source.slice(end,route)+resolved+source.slice(next)
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const read=f=>readFileSync(f,'utf8')
  writeFileSync('config.preview.mjs',settings(read('config.js')),{flag:'wx'})
  writeFileSync('api.preview.jsx',panel(read('api.jsx'),read('provider-mode.jsx')),{flag:'wx'})
  console.log('PASS U provider: isolated panel and settings generated')
}
