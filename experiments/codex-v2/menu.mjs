import {createHash} from 'node:crypto'
const digest=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex')
const start='<麦当劳点单>',end='</麦当劳点单>',open='<消息格式与功能>',close='</消息格式与功能>'
export function menuFrame(messages,span,capture){
 if(!span?.head||capture?.length!==1)return
 const {mark,mode}=capture[0]
 if(!['full','short'].includes(mode)||typeof mark!=='string'||!mark.startsWith(start)||!mark.endsWith(end)||Buffer.byteLength(mark)>32768)return
 const prefix=messages.slice(0,span.head)
 const hits=prefix.filter(m=>m.content.includes(start)||m.content.includes(end)||m.content.includes(open)||m.content.includes(close))
 if(hits.length!==1||hits[0].role!=='system')return
 const row=hits[0],s=row.content
 for(const tag of [start,end,open,close])if(!s.includes(tag)||s.indexOf(tag)!==s.lastIndexOf(tag))return
 const at=s.indexOf(mark)
 if(at<=s.indexOf(open)||at+mark.length>s.indexOf(close))return
 if(s[at-1]!=='\n'||s[at+mark.length]!=='\n')return
 const i=prefix.indexOf(row)
 prefix[i]={...row,content:[s.slice(0,at),s.slice(at+mark.length)]}
 return {shape:digest([i,prefix]),mode}
}
export function prepare(old,frame,messages,span,data){
 if(!frame)return
 const current=frame.menu=menuFrame(messages,span,data?.mcdMarks)
 if(!current||current.shape!==old?.menu?.shape||old.prefix===frame.prefix)return
 const mark=data.mcdMarks[0].mark
 return {from:old.menu.mode,to:current.mode,
  text:'U 系统更新。以下 JSON 字符串完整替换原「消息格式与功能」中的「麦当劳点单」一项，旧菜单、价格及订单提示全部失效。只使用本次版本，不根据该更新主动点单或重复任何操作。其他预设不变。\n'+JSON.stringify(mark)+'\n'}
}
