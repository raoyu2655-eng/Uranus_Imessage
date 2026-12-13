// Compile the server's patched panel with its own build dependencies if installed.
import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
const req=createRequire(resolve(process.argv[2],'package.json'))
let esbuild
try{esbuild=req('esbuild')}catch{
  try{esbuild=createRequire(req.resolve('vite'))('esbuild')}catch{
    console.log('SKIP JSX build: Vite/esbuild unavailable in U client installation')
    process.exit(0)
  }
}
const compile=s=>esbuild.transformSync(s,{loader:'jsx',format:'cjs',jsxFactory:'element'}).code
const src=readFileSync('api.preview.jsx','utf8')
compile(src)
console.log('PASS U JSX: compiled isolated provider panel')
const component=compile(readFileSync('provider-mode.jsx','utf8')+'\nmodule.exports=CodexSessionMode')
const target={}
const element=(tag,props,...children)=>({tag,props,children:children.flat()})
new Function('element','module',component)(element,target)
const provider={id:'one',url:'codex://local',keys:['placeholder']}
const draw=()=>target.exports({provider,updateProvider:(id,patch)=>{
  assert.equal(id,provider.id)
  assert.deepEqual(Object.keys(patch),['codexSessionV2'])
  Object.assign(provider,patch)
}})
const buttons=()=>draw().children.find(c=>c.tag==='div').children
assert.equal(buttons()[0].props['aria-pressed'],true)
buttons()[1].props.onClick()
assert.equal(buttons()[1].props['aria-pressed'],true)
buttons()[0].props.onClick()
assert.equal(provider.codexSessionV2,false)
assert.equal(provider.url,'codex://local')
assert.deepEqual(provider.keys,['placeholder'])
provider.url='https://example.org'
assert.equal(draw(),null)
console.log('PASS U switch: original -> V2 -> original, unchanged URL and keys')
