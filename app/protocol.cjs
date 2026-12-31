const { brotliDecompressSync, inflateSync } = require('node:zlib')
const { createHash } = require('node:crypto')
const {giftV2}=require('./gift-v2.cjs')
const limit = 8 * 1024 * 1024

function packet(op, body = '', version = 1) {
  const bytes = Buffer.isBuffer(body) ? body : Buffer.from(body)
  const h = Buffer.alloc(16)
  h.writeUInt32BE(bytes.length + 16)
  h.writeUInt16BE(16, 4)
  h.writeUInt16BE(version, 6)
  h.writeUInt32BE(op, 8)
  h.writeUInt32BE(1, 12)
  return Buffer.concat([h, bytes])
}

function chat(data) {
  if (data.cmd?.split?.(':')[0] !== 'DANMU_MSG') return
  const info = data.info
  if (typeof info?.[1] !== 'string' || !info[1]) return
  const user = info[0]?.[15]?.user
  return {
    name: String(user?.base?.name || info[2]?.[1] || '匿名'),
    face: String(user?.base?.face || ''),
    uid: String(user?.uid || info[2]?.[0] || ''),
    text: info[1]
  }
}

function gift(json) {
  const cmd=json.cmd?.split?.(':')[0]
  const d=json.data
  if(!d || (cmd!=='SEND_GIFT' && cmd!=='COMBO_SEND'))return
  const title=d.giftName || d.gift_name || d.gift_info?.name
  if(typeof title!=='string' || !title.trim())return
  const uid=String(d.uid || d.sender_uinfo?.uid || '')
  const profile=d.sender_uinfo?.base || d.user_info?.base
  const name=String(profile?.name || d.uname || '匿名')
  const face=String(profile?.face || d.face || '')
  const batch=d.batch_combo_id || d.batch_combo_send?.batch_combo_id || d.combo_id || d.combo_send?.combo_id
  const group=batch && String(batch)!=='0' ? JSON.stringify([uid||name,title,String(batch)]) : ''
  const summary=cmd==='COMBO_SEND'
  // A summary is a cumulative count, never another purchase.
  if(summary && !group)return
  const num=summary?0:Number(d.num)
  const total=Number(d.batch_combo_send?.batch_combo_num || d.batch_combo_num ||
    d.combo_send?.combo_num || d.combo_num || (summary?d.total_num:0))
  const count=n=>Number.isSafeInteger(n)&&n>0?n:0
  if(!count(num)&&!count(total))return
  return {name,face,uid,gift:title,giftId:String(d.giftId || d.gift_id || ''),group,num:count(num),total:count(total),
    icon:d.icon||d.gift_info?.img_basic||'',v2:!!json.v2,
    tid:!summary && d.tid && String(d.tid)!=='0'?String(d.tid):''}
}

// Keep deduplication and combo state local to one room connection.
function giftTracker(){
  const groups=new Map(), seen=new Set()
  return item=>{
    if(item.tid){
      if(seen.has(item.tid))return
      seen.add(item.tid)
      if(seen.size>2048)seen.delete(seen.values().next().value)
    }
    const {group,name,face,uid,gift,num,total}=item
    const prev=group?groups.get(group):null
    const sent=(prev?.sent||0)+num
    const count=Math.max(sent,total,prev?.count||0)
    const avatar=face||prev?.face||''
    if(group){
      groups.delete(group)
      groups.set(group,{sent,count,face:avatar})
      if(groups.size>512)groups.delete(groups.keys().next().value)
    }
    if(prev && count===prev.count && avatar===prev.face)return
    return {name,face:avatar,uid,gift,giftId:item.giftId,count,group,icon:item.icon,v2:item.v2}
  }
}

function decode(buf, emit, depth = 0) {
  if (depth > 3 || buf.length > limit) throw Error('消息超限')
  for (let offset = 0; offset < buf.length;) {
    if (buf.length - offset < 16) throw Error('包头不完整')
    const end = offset + buf.readUInt32BE(offset)
    const head = buf.readUInt16BE(offset + 4)
    const ver = buf.readUInt16BE(offset + 6)
    const op = buf.readUInt32BE(offset + 8)
    if (head < 16 || end < offset + head || end > buf.length) throw Error('包长度异常')
    const body = buf.subarray(offset + head, end)
    offset = end
    if (op === 5 && (ver === 2 || ver === 3)) {
      const unpack = ver === 2 ? inflateSync : brotliDecompressSync
      decode(unpack(body, { maxOutputLength: limit }), emit, depth + 1)
    } else if (op === 8) {
      emit('auth', JSON.parse(body).code)
    } else if (op === 5) {
      let json
      try { json = JSON.parse(body) } catch { continue }
      if(typeof json?.cmd==='string' && json.cmd.split(':')[0]==='SEND_GIFT_V2'){
        const rows=giftV2(json.data?.pb)
        let handled=false
        for(const data of rows.length?rows:[json.data]){
          const present=gift({cmd:'SEND_GIFT',data,v2:true})
          if(present){handled=true;emit('gift',present)}
        }
        if(!handled)emit('giftError','SEND_GIFT_V2')
        continue
      }
      const item = json && chat(json)
      if (item) emit('chat', item)
      else {
        const present=json && gift(json)
        if(present)emit('gift',present)
      }
    }
  }
}

function signed(id, img, now = Math.floor(Date.now()/1000)) {
  const raw = [img.img_url, img.sub_url].map(url => new URL(url).pathname.split('/').pop().split('.')[0]).join('')
  const order = [46,47,18,2,53,8,23,32,15,50,10,31,58,3,45,35,27,43,5,49,33,9,42,19,29,28,14,39,12,38,41,13]
  const key = order.map(i => raw[i]).join('')
  const q = 'id=' + id + '&type=0&wts=' + now
  return q + '&w_rid=' + createHash('md5').update(q + key).digest('hex')
}

function roomId(value) {
  const m = String(value).trim().match(/^(?:(?:https?:\/\/)?live\.bilibili\.com\/)?(\d+)(?:[/?#].*)?$/i)
  if (!m || !Number.isSafeInteger(+m[1]) || +m[1] <= 0) throw Error('请填写正确的直播间号或链接')
  return +m[1]
}
module.exports = { packet, decode, signed, roomId, limit, giftTracker }
