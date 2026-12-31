// SEND_GIFT_V2 contains a Base64 SendGiftBroadcast. Decode only the fields
// needed by the overlay. Keep uint64 values as decimal strings across IPC.
function fields(buf, wanted) {
  let pos=0
  const values=new Map()
  function uint(){
    let n=0n
    for(let i=0;i<10 && pos<buf.length;i++){
      const byte=buf[pos++]
      if(i===9 && byte>1)break
      n|=BigInt(byte&127)<<BigInt(i*7)
      if(byte<128)return n
    }
    throw Error('invalid varint')
  }
  while(pos<buf.length){
    const key=Number(uint())
    if(key<8||key>0xffffffff)throw Error('invalid tag')
    const id=key>>>3,wire=key&7
    let value
    if(wire===0)value=uint()
    else{
      const length=wire===2?Number(uint()):wire===1?8:wire===5?4:-1
      if(length<0||length>buf.length-pos)throw Error('invalid field')
      if(wire===2)value=buf.subarray(pos,pos+length)
      pos+=length
    }
    if(!wanted.includes(id)||value===undefined)continue
    if(!values.has(id))values.set(id,[])
    const list=values.get(id)
    if(list.length>=512)throw Error('too many items')
    list.push(value)
  }
  return {
    bytes:id=>(values.get(id)||[]).filter(Buffer.isBuffer),
    text:id=>values.get(id)?.[0]?.toString()||''
  }
}

function giftV2(encoded){
  if(typeof encoded!=='string'||!encoded.length||encoded.length>1048576)return []
  const out=[]
  let sender
  try{sender=fields(Buffer.from(encoded,'base64'),[1,2,3,9,10])}
  catch{return []}
  const uid=sender.text(1),uname=sender.text(2),face=sender.text(3)
  let box=''
  const blind=sender.bytes(9)[0]
  if(blind)try{box=fields(blind,[3]).text(3)}catch{}
  const items=sender.bytes(10)
  for(const [index,bytes] of items.entries()){
    let item
    try{item=fields(bytes,[1,2,3,9,35])}catch{continue}
    const giftId=item.text(1)
    const giftName=item.text(2)||box||(giftId?'礼物 #'+giftId:'')
    if(!giftName)continue
    let icon=''
    const snap=item.bytes(35)[0]
    if(snap)try{icon=fields(snap,[1]).text(1)}catch{}
    const tid=item.text(9)
    out.push({uid,uname,face,giftId,giftName,icon,num:Number(item.text(3)||1),
      tid:tid && tid!=='0' && items.length>1?tid+'/'+index:tid})
  }
  return out
}
module.exports={giftV2}
