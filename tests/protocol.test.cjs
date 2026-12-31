const test=require('node:test')
const assert=require('node:assert/strict')
const {deflateSync,brotliCompressSync}=require('node:zlib')
const {packet,decode,roomId,signed,giftTracker}=require('../app/protocol.cjs')
function uint(n){
  const out=[]
  for(n=BigInt(n);n>=128n;n>>=7n)out.push(Number(n&127n)|128)
  return Buffer.from([...out,Number(n)])
}
function field(id,value){
  const bytes=typeof value==='string'?Buffer.from(value):value
  return Buffer.isBuffer(bytes)?Buffer.concat([uint(id*8+2),uint(bytes.length),bytes]):Buffer.concat([uint(id*8),uint(bytes)])
}
test('V2 multi-gift with shared transaction, 64-bit UID, unknown fields and corrupted frame',()=>{
  const msg=(id,title,num)=>Buffer.concat([field(1,id),field(2,title),field(3,num),field(9,'shared'),field(35,field(1,'icon'))])
  const pb=Buffer.concat([field(1,9007199254740993n),field(2,'测试昵称'),field(3,'avatar'),field(77,'ignored'),
    field(10,msg(8,'星星',5)),field(10,msg(9,'花朵',1))]).toString('base64')
  const event=pb=>packet(5,JSON.stringify({cmd:'SEND_GIFT_V2',data:{pb}}),0)
  const received=[],track=giftTracker()
  decode(packet(5,brotliCompressSync(Buffer.concat([event('////'),event(pb),event(pb)])),3),(type,value)=>{
    if(type==='giftError')received.push('bad')
    else{
      assert.equal(type,'gift')
      const gift=track(value)
      if(gift)received.push([gift.name,gift.uid,gift.face,gift.gift,gift.count,gift.icon])
    }
  })
  assert.deepEqual(received,['bad',['测试昵称','9007199254740993','avatar','星星',5,'icon'],['测试昵称','9007199254740993','avatar','花朵',1,'icon']])
})

test('compressed gifts, repeated transactions, cumulative combos and different users',()=>{
  const track=giftTracker(), result=[]
  const base={uid:1,uname:'星星',face:'photo',giftName:'星光',giftId:3,batch_combo_id:'a'}
  const send=(num,tid,more={})=>packet(5,JSON.stringify({cmd:'SEND_GIFT',data:{...base,num,tid,...more}}))
  const combo=n=>packet(5,JSON.stringify({cmd:'COMBO_SEND',data:{uid:1,uname:'星星',gift_name:'星光',gift_id:3,batch_combo_id:'a',combo_num:n}}))
  const stream=Buffer.concat([send(2,'x'),send(2,'x'),combo(2),combo(5),send(3,'y'),combo(3),
    send(1,'z',{uid:2}),send(1,'w',{batch_combo_id:''}),send(-1,'invalid')])
  decode(packet(5,brotliCompressSync(stream),3),(type,event)=>{
    assert.equal(type,'gift')
    const item=track(event)
    if(item)result.push(item)
  })
  assert.deepEqual(result.map(v=>v.count),[2,5,1,1])
  assert.equal(result[1].face,'photo')
  assert.equal(result[1].giftId,'3')
  assert.notEqual(result[1].group,result[2].group)
  assert.equal(result[3].group,'')
})

test('short and long room IDs',()=>{
  assert.equal(roomId('6'),6)
  assert.equal(roomId('https://live.bilibili.com/22625025?from=app'),22625025)
  for(const input of ['0','invalid','https://example.com/6','12abc'])assert.throws(()=>roomId(input))
})
test('auth, heartbeat, zlib and brotli with multiple messages and incomplete profiles',()=>{
  const meta=[]
  meta[15]={user:{uid:31,base:{name:'星星',face:'https://i0.hdslb.com/bfs/face/test.jpg'}}}
  const msg=packet(5,JSON.stringify({cmd:'DANMU_MSG:4',info:[meta,'早上好',[31,'星*']]}),0)
  const guest=packet(5,JSON.stringify({cmd:'DANMU_MSG',info:[[],'晚上好',[0,'访客']]}),0)
  const block=Buffer.concat([packet(3),msg,packet(5,'bad'),packet(5,'{"cmd":"SEND_GIFT"}'),guest])
  for(const [ver,zip] of [[2,deflateSync],[3,brotliCompressSync]]){
    const events=[]
    decode(Buffer.concat([packet(8,'{"code":0}'),packet(5,zip(block),ver)]),(...args)=>events.push(args))
    assert.deepEqual(events,[['auth',0],['chat',{name:'星星',uid:'31',face:meta[15].user.base.face,text:'早上好'}],['chat',{name:'访客',uid:'',face:'',text:'晚上好'}]])
  }
})
test('reject invalid framing',()=>{
  for(const bad of [Buffer.alloc(1),Buffer.alloc(16),packet(5,'x').subarray(0,16)])assert.throws(()=>decode(bad,()=>{}))
})
test('signed request includes timestamp and digest',()=>{
  const keys={img_url:'https://example.com/'+'a'.repeat(32)+'.png',sub_url:'https://example.com/'+'b'.repeat(32)+'.png'}
  assert.match(signed(123,keys,77),/^id=123&type=0&wts=77&w_rid=[a-f0-9]{32}$/)
})
