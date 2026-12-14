const adapterErrors=new Map([
 ['No completed Codex answer','NO_ANSWER'],['Codex timeout','TIMEOUT'],
 ['Codex disconnected','DISCONNECTED'],['Missing turn id','NO_TURN_ID'],
 ['Unexpected Codex tool activity','TOOL_BLOCKED'],['Unexpected Codex server request','SERVER_REQUEST'],
 ['Inconclusive trial','INCONCLUSIVE'],['Too many early events','EVENT_OVERFLOW'],
 ['Expected fresh ephemeral thread','THREAD_INVALID'],['No matching trial thread','THREAD_LOST']
])
export function errorKind(error){
  const info=error?.codexErrorInfo
  const key=typeof info==='string'?info:Object.keys(info??{})[0]
  const known=['contextWindowExceeded','usageLimitExceeded','badRequest','unauthorized','sandboxError','httpConnectionFailed','responseStreamConnectionFailed','responseStreamDisconnected','responseTooManyFailedAttempts','serverOverloaded','internalServerError','cyberPolicy','other']
  const nested=typeof info==='object'?info?.[key]:null
  const http=nested?.httpStatusCode??error?.httpStatusCode
  const out={}
  if(known.includes(key))out.kind=key
  if(Number.isInteger(http)&&http>=400&&http<600)out.http=http
  const message=typeof error?.message==='string'?error.message:''
  for(const [re,hint] of [
    [/context window|context length|too many tokens|context limit/i,'CONTEXT'],
    [/usage limit|quota|out of credits|额度/i,'QUOTA'],
    [/rate limit|too many requests|\b429\b/i,'RATE_LIMIT'],
    [/model.{0,100}(not supported|unsupported|not available|does not exist|not found)|unsupported model/i,'MODEL'],
    [/unauthorized|sign in|log in|authentication|\b401\b/i,'AUTH'],
    [/forbidden|permission denied|\b403\b/i,'ACCESS'],
    [/timeout|timed out|超时/i,'TIMEOUT'],[/network|connection|disconnected|websocket/i,'CONNECTION']
  ])if(re.test(message)){out.hint=hint;break}
  return out
}
for(const pair of [
 ['Session already busy','SESSION_BUSY'],['All trial workers busy','POOL_BUSY'],
 ['Missing isolated scope','MISSING_SCOPE'],['Invalid Codex settings','SETTINGS'],
 ['Invalid rotation','INVALID_ROTATION'],['Pair already started','PAIR_STATE']
])adapterErrors.set(...pair)
export function describeFailure(e){
 const msg=typeof e?.message==='string'?e.message:''
 let code=adapterErrors.get(msg)
 if(!code){
   if(msg.includes('超过 4 MiB'))code='PROMPT_SIZE'
   else if(msg.includes('仅支持'))code='UNSUPPORTED_INPUT'
   else if(e instanceof TypeError)code='TYPE_ERROR'
   else if(e instanceof RangeError)code='RANGE_ERROR'
   else if(e instanceof ReferenceError)code='REFERENCE_ERROR'
   else code='FAILED'
 }
 return {code,...errorKind(e)}
}
