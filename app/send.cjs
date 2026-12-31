const endpoint='https://api.live.bilibili.com/msg/send'

async function postChat(session,room,text,reply,signal){
  if(!Number.isSafeInteger(room)||room<=0)return '请先连接直播间'
  if(typeof text!=='string'||!text.trim())return '请输入弹幕'
  let cookies
  try{cookies=await session.cookies.get({url:endpoint})}
  catch{return '读取登录状态失败，未发送，请重新登录'}
  const csrf=cookies.find(c=>c.name==='bili_jct')?.value
  if(!csrf||!cookies.some(c=>c.name==='SESSDATA'&&c.value))return '请先在浮光登录 B 站'
  const fields=new URLSearchParams({
    roomid:String(room),msg:text.trim(),rnd:String(Math.floor(Date.now()/1000)),
    fontsize:'25',mode:'1',color:'16777215',bubble:'0',dm_type:'0',csrf,csrf_token:csrf
  })
  if(reply){
    fields.set('reply_mid',reply.uid)
    fields.set('reply_uname',reply.name)
  }
  signal.throwIfAborted()
  let res
  try{
    // Let Chromium manage the request origin and referrer for main-process POSTs.
    res=await session.fetch(endpoint,{
      method:'POST',credentials:'include',redirect:'error',
      headers:{'Content-Type':'application/x-www-form-urlencoded;charset=UTF-8'},
      body:fields.toString(),signal:AbortSignal.any([signal,AbortSignal.timeout(10000)])
    })
  }catch(e){
    const code=String(e.message).match(/ERR_[A-Z0-9_]+/)?.[0]
    if(code==='ERR_BLOCKED_BY_CLIENT')return '客户端拦截了请求，未发送（ERR_BLOCKED_BY_CLIENT）'
    if(signal.aborted)return '连接已断开，请核对直播间'
    if(e.name==='TimeoutError'||code==='ERR_TIMED_OUT')return '发送超时，请先核对直播间再重试'
    return '网络请求失败（'+(code||'连接异常')+'），请先核对直播间'
  }
  if(!res.ok)return 'HTTP '+res.status+'，请先确认直播间是否收到'
  let data
  try{data=await res.json()}catch{return 'B 站返回了非 JSON 内容，请先核对直播间'}
  if(!Number.isInteger(data?.code))return 'B 站未返回状态码，请先核对直播间'
  const message=String(data.message||data.msg||'').trim()
  if(data.code===0 && (!message||/^(ok|success|0|发送成功)$/i.test(message)))return ''
  if([-101,-111].includes(data.code))return '登录已失效，请重新登录 B 站'
  if(data.code===10031)return '发送太快，请稍后再试'
  return message||'发送未确认，返回码 '+data.code
}
module.exports={postChat}
