const test=require('node:test')
const assert=require('node:assert/strict')
const {postChat}=require('../app/send.cjs')
const signal=new AbortController().signal
function session(code=0,message=''){
  return {cookies:{get:async()=>[{name:'SESSDATA',value:'dummy'},{name:'bili_jct',value:'testcsrf'}]},
    calls:[],async fetch(url,opts){this.calls.push({url,opts});return {ok:true,json:async()=>({code,message})}}}
}
test('authenticated room post encodes text without sharing login cookie in body',async()=>{
  const s=session()
  assert.equal(await postChat(s,7734200,'早上好 & +',null,signal),'')
  const [{url,opts}]=s.calls
  assert.equal(url,'https://api.live.bilibili.com/msg/send')
  assert.equal(opts.method,'POST')
  assert.equal(opts.credentials,'include')
  assert(!Object.keys(opts.headers).some(key=>/^(origin|referer)$/i.test(key)))
  const body=new URLSearchParams(opts.body)
  assert.equal(body.get('msg'),'早上好 & +')
  assert.equal(body.get('roomid'),'7734200')
  assert.equal(body.get('csrf'),'testcsrf')
  assert.equal(body.has('reply_mid'),false)
  assert(!opts.body.includes('dummy'))
})
test('distinguish blocked requests, timeouts and malformed responses without resending',async()=>{
  for(const [result,pattern] of [
    [new Error('net::ERR_BLOCKED_BY_CLIENT'),/客户端拦截/],
    [new DOMException('timeout','TimeoutError'),/超时/],
    [{ok:true,json:async()=>{throw new SyntaxError()}},/非 JSON/],
    [{ok:true,json:async()=>null},/状态码/]
  ]){
    const s=session()
    let calls=0
    s.fetch=async()=>{calls++;if(result instanceof Error)throw result;return result}
    assert.match(await postChat(s,42,'早',null,signal),pattern)
    assert.equal(calls,1)
  }
})
test('reply, rate limit, login and rejection messages',async()=>{
  for(const [code,msg,pattern] of [[10031,'',/太快/],[-111,'',/登录/],[0,'发言受限',/受限/]]){
    const s=session(code,msg)
    assert.match(await postChat(s,42,'早',{uid:'73',name:'小满'},signal),pattern)
    assert.equal(s.calls.length,1)
    assert.equal(new URLSearchParams(s.calls[0].opts.body).get('reply_mid'),'73')
  }
})
test('no guest, blank or stale dispatch',async()=>{
  const s=session()
  assert(await postChat(s,null,'ok',null,signal))
  assert(await postChat(s,42,'  ',null,signal))
  await assert.rejects(postChat(s,42,'ok',null,AbortSignal.abort()))
  s.cookies.get=async()=>[]
  assert(await postChat(s,42,'ok',null,signal))
  assert.equal(s.calls.length,0)
})
