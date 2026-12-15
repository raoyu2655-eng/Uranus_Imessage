import {readFileSync,writeFileSync} from 'node:fs'
function once(s,a,b){
 if(s.split(a).length!==2)throw Error('Unknown menu patch anchor '+a.slice(0,48))
 return s.replace(a,()=>b)
}
export function promptCode(s){
 const anchor='    marks.push(`<${tag}>${text}</${tag}>`);'
 return once(s,anchor,anchor+`
    if(child.kind==='mcd' && orders.trialCapture?.data){
      const source=orders.mcd;
      const mode=source?.extra?.includes?.('还没确认的麦当劳订单')?'pending':source?.mode;
      (orders.trialCapture.data.mcdMarks??=[]).push({mode,mark:marks.at(-1)});
    }`)
}
export function sessionsCode(s){
 s=once(s,'    let windowPlan',`    const menu=prepare(old?.frame,frame,messages,span,source?.data)
    let windowPlan`)
 s=once(s,'windowPlan=planWindow(old.frame,frame,messages,span,full)',`windowPlan=planWindow(menu?{...old.frame,prefix:frame.prefix}:old.frame,frame,messages,span,full)`)
 s=once(s,"else if(reason!=='append'||old.frame.round", "else if(menu||reason!=='append'||old.frame.round")
 s=once(s,'    const budget=reuse?',`    let menuUpdate
    if(menu&&refresh){
      const combined=menu.text+prompt
      if(Buffer.byteLength(combined)>windowPlan.limit){
        delta=undefined;reuse=false;refresh=false;reason='window-reset';prompt=full
        windowPlan={...windowPlan,stop:'menu-size',blocks:['menu-size']}
      }else{
        prompt=combined
        menuUpdate={from:menu.from,to:menu.to,bytes:Buffer.byteLength(menu.text)}
        if(delta)delta.info.savedBytes=windowPlan.bytes-Buffer.byteLength(prompt)
      }
    }
    const budget=reuse?`)
 s=once(s,'delta:delta?.info,updates:', 'menu:reuse?menuUpdate:undefined,delta:delta?.info,updates:')
 return "import {prepare} from './menu.mjs'\n"+s
}
if(process.argv[2]==='--menu-stage'){
 for(const [file,fn] of [['prompt.js',promptCode],['codex-session/sessions.mjs',sessionsCode]])writeFileSync(file,fn(readFileSync(file,'utf8')))
}
