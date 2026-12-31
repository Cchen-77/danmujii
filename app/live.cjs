const WebSocket = require('ws')
const { setTimeout: pause } = require('node:timers/promises')
const { packet, decode, signed, limit, giftTracker } = require('./protocol.cjs')
const api = 'https://api.live.bilibili.com/'
const origin = 'https://live.bilibili.com'
const navUrl = 'https://api.bilibili.com/x/web-interface/nav'

async function request(session, url, signal, allowGuest = false) {
  const res = await session.fetch(url, {
    credentials: 'include', redirect: 'error',
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10000)]) : AbortSignal.timeout(10000),
    headers: { Referer: origin + '/' }
  })
  if (!res.ok) throw Error('HTTP ' + res.status)
  const json = await res.json()
  if (json.code !== 0 && !(allowGuest && json.code === -101)) throw Error('接口返回 ' + json.code)
  return json.data
}
const nav = (session, signal) => request(session, navUrl, signal, true)

function socket(host, join, signal, emit, ua) {
  return new Promise((resolve, reject) => {
    if (!/^[a-z0-9.-]+\.bilibili\.com$/i.test(host.host) || !Number.isInteger(host.wss_port) || host.wss_port<1 || host.wss_port>65535)
      throw Error('弹幕服务器地址异常')
    signal.throwIfAborted()
    const ws = new WebSocket('wss://' + host.host + ':' + host.wss_port + '/sub', {
      origin, headers: { 'User-Agent': ua }, handshakeTimeout: 10000, maxPayload: limit, perMessageDeflate: false
    })
    let heartbeat, timer, done = false
    const abort = () => stop(Error('停止连接'))
    function stop(error) {
      if (done) return
      done = true
      clearTimeout(timer)
      clearInterval(heartbeat)
      signal.removeEventListener('abort', abort)
      ws.terminate()
      reject(error)
    }
    const watchdog = () => stop(Error('弹幕连接超时'))
    timer = setTimeout(watchdog, 16000)
    signal.addEventListener('abort', abort, { once: true })
    ws.on('error', () => stop(Error('实时连接失败')))
    ws.on('close', () => stop(Error('实时连接断开')))
    ws.on('open', () => ws.send(packet(7, JSON.stringify(join))))
    ws.on('message', bytes => {
      if (done) return
      try {
        decode(bytes, (type, value) => {
          if (type === 'auth') {
            if (value !== 0) throw Error('认证失败 ' + value)
            if (heartbeat) return
            emit('status', '实时连接 · ' + join.roomid + (join.uid ? ' · 已登录' : ' · 游客'))
            const beat = () => { if (ws.readyState === WebSocket.OPEN) ws.send(packet(2)) }
            beat()
            heartbeat = setInterval(beat, 25000)
          } else if (heartbeat) emit(type, value)
        })
        if (heartbeat) {
          clearTimeout(timer)
          timer = setTimeout(watchdog, 65000)
        }
      } catch (err) { stop(err) }
    })
  })
}

async function run(session, id, signal, emit, resolved=()=>{}) {
  const track=giftTracker()
  const icons=new Map()
  let loadedRoom
  let retryRounds=3
  function receive(type,data){
    if(type==='status')retryRounds=3
    if(type==='gift'){
      data=track(data)
      if(data)data.icon=icons.get(data.giftId)||data.icon
    }
    if(data)emit(type,data)
  }
  const get = url => request(session, url, signal)
  let attempt = 0
  while (!signal.aborted) {
    try {
      emit('status', '正在连接 · ' + id)
      const { room_id: roomid } = await get(api + 'room/v1/Room/room_init?id=' + id)
      resolved(roomid)
      if(loadedRoom!==roomid){
        loadedRoom=roomid
        get(api+'xlive/web-room/v1/giftPanel/roomGiftList?platform=pc&room_id='+roomid).then(data=>{
          if(signal.aborted || loadedRoom!==roomid)return
          for(const gift of data.gift_config.base_config.list){
            icons.set(String(gift.id),gift.gif || gift.img_basic)
          }
        }).catch(()=>{loadedRoom=null})
      }
      try {
        const account = await nav(session, signal)
        let buvid = (await session.cookies.get({ url: origin, name: 'buvid3' }))[0]?.value
        if (!buvid) {
          buvid = (await get('https://api.bilibili.com/x/frontend/finger/spi')).b_3
          await session.cookies.set({ url: origin, name: 'buvid3', domain: '.bilibili.com', value: buvid, secure: true })
        }
        const data = await get(api + 'xlive/web-room/v1/index/getDanmuInfo?' + signed(roomid, account.wbi_img))
        const join = { uid: account.isLogin ? account.mid : 0, roomid, protover: 3, buvid, platform: 'web', type: 2, key: data.token }
        await socket(data.host_list[attempt++ % data.host_list.length], join, signal, receive, session.getUserAgent())
      } catch (err) {
        signal.throwIfAborted()
        emit('status', err.message + ' · 正在切换轮询')
        const seen = new Set()
        const rounds=retryRounds
        retryRounds=Math.min(30,retryRounds*2)
        for (let i=0; i<rounds; i++) {
          const rows = (await get(api + 'xlive/web-room/v1/dM/gethistory?roomid=' + roomid)).room
          for (const row of rows) {
            const key = JSON.stringify([row.uid,row.timeline,row.text])
            if (i && !seen.has(key)) emit('chat', { uid:String(row.uid || ''), name:row.nickname, face:row.face || '', text:row.text })
            seen.add(key)
          }
          if (!i) emit('status', '仅文字 · 礼物暂停 · '+(rounds*4)+' 秒后重连')
          await pause(4000, null, { signal })
        }
      }
    } catch (err) {
      if (signal.aborted) return
      emit('status', '8 秒后重试 · ' + err.message)
      await pause(8000, null, { signal }).catch(() => {})
    }
  }
}
module.exports = { nav, run }
