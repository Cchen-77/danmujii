const { app, BrowserWindow, session, ipcMain, Tray, Menu, dialog, screen, nativeImage } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const { nav, run } = require('./live.cjs')
const {globalShortcut}=require('electron')
const {postChat}=require('./send.cjs')
const { roomId } = require('./protocol.cjs')
const here = file => path.join(__dirname,file)
const icon = here('../FuGuang.ico')
const testing = process.argv.includes('--smoke')
if (testing) app.setPath('userData', fs.mkdtempSync(path.join(app.getPath('temp'),'fuguang-test-')))
if (!app.requestSingleInstanceLock()) app.quit()
app.setAppUserModelId('cn.fuguang.danmu')
const prefs = path.join(app.getPath('userData'),'options.json')
let cfg = { room:'', hotkey:'Ctrl+Shift+Space', width:430, height:400, maxCount:0, avatar:true, names:true, uid:false, locked:false, forceTop:false, login:true,
  gifts:true, giftFX:true, giftBottom:false, diameter:36, nameSize:12, size:19, seconds:12, alpha:100, radius:14, gap:10, fill:'#ffffff', name:'#ffffff', text:'#212532', multicolor:false, bold:false }
try {
  const saved=JSON.parse(fs.readFileSync(prefs,'utf8'))
  // Apply the new conversation style once, keeping room, position and visibility choices.
  if(!saved.dialogStyle){
    for(const k of ['nameSize','alpha','fill','name','text','multicolor','radius'])delete saved[k]
  }
  Object.assign(cfg,saved)
} catch {}
cfg.dialogStyle=true
let composer,activeRoom,registered='',generation=0,sending=false
let testSession
const recent=new Map()
const keys=['Ctrl+Alt+M','Ctrl+Alt+D','Ctrl+Shift+Space','Alt+Shift+D','F8','']
let hotkeyResult=''
function onComposeShortcut(){
  const result=openComposer()
  hotkeyResult=`${new Date().toLocaleTimeString('zh-CN',{hour12:false})} · ${result}`
  update()
}
function shortcut(value,fallback=false){
  if(!keys.includes(value))return
  if(registered)globalShortcut.unregister(registered)
  cfg.hotkey=value
  hotkeyResult=''
  registered=value&&globalShortcut.register(value,onComposeShortcut)?value:''
  if(fallback&&value&&!registered){
    for(const key of ['Ctrl+Shift+Space','Alt+Shift+D','Ctrl+Alt+D','Ctrl+Alt+M']){
      if(key!==value&&globalShortcut.register(key,onComposeShortcut)){
        registered=cfg.hotkey=key
        break
      }
    }
  }
  update();save()
}
function remember(item){
  const uid=String(item.uid)
  if(!/^[1-9]\d*$/.test(uid))return
  recent.delete(uid)
  recent.set(uid,{uid,name:item.name})
  if(recent.size>30)recent.delete(recent.keys().next().value)
}
function openComposer(){
  if(!activeRoom||!controller||!account.startsWith('已登录')){
    show()
    const reason=!controller?'请先连接直播间':!activeRoom?'正在解析房间，请稍后再试':'请先登录 B 站再发弹幕'
    send(panel,'compose',reason)
    return reason
  }
  const b=overlay.getBounds()
  const a=screen.getDisplayMatching(b).workArea
  const [w,h]=composer.getSize()
  composer.setPosition(Math.max(a.x,Math.min(b.x,a.x+a.width-w)),Math.max(a.y,Math.min(b.y+b.height+6,a.y+a.height-h)))
  send(composer,'compose',{room:activeRoom,token:generation,account,users:[...recent.values()].reverse()})
  if(composer.isMinimized())composer.restore()
  composer.show()
  composer.moveTop()
  composer.focus()
  return composer.isFocused()?'输入框已获得焦点':'已显示输入框，等待焦点'
}
ipcMain.handle('post-chat',async(event,data)=>{
  if(!composer||event.sender!==composer.webContents||!composer.isVisible()||!controller||!activeRoom||
      data?.token!==generation)return '直播间已切换，请重新打开输入框'
  if(sending)return '上一条正在发送'
  const target=recent.get(data.uid)
  if(data.uid&&!target)return '回复对象已更新，请重新打开输入框选择'
  sending=true
  try{return await postChat(testing?testSession:bili,activeRoom,data.text,target,controller.signal)}
  catch{return '发送过程被中断，请先核对直播间'}
  finally{sending=false}
})
let panel, overlay, tray, login, bili, controller, saving, promptOpen, quitting, editing=false, account='正在检查登录状态', status='未连接'
function save() {
  clearTimeout(saving)
  saving = setTimeout(flush,300)
}
function flush() {
  try { fs.writeFileSync(prefs,JSON.stringify(cfg)) } catch { status='无法保存设置'; update() }
}
function send(win, channel, data) {
  if (win && !win.isDestroyed()) win.webContents.send(channel,data)
}
function update() {
  const state = {cfg,editing,account,status,connected:!!controller,registered,hotkeyResult}
  send(panel,'state',state)
  send(overlay,'state',state)
}
function place() {
  const area = screen.getPrimaryDisplay().workArea
  const bounds = { width:cfg.width, height:cfg.height, x:cfg.x ?? area.x+area.width-cfg.width-24, y:cfg.y ?? area.y+area.height-cfg.height-48 }
  const a=screen.getDisplayMatching(bounds).workArea
  bounds.width=Math.min(bounds.width,a.width)
  bounds.height=Math.min(bounds.height,a.height)
  bounds.x=Math.max(a.x,Math.min(bounds.x,a.x+a.width-bounds.width))
  bounds.y=Math.max(a.y,Math.min(bounds.y,a.y+a.height-bounds.height))
  overlay.setBounds(bounds)
}
function show() { panel.show(); panel.restore(); panel.focus() }
const layoutLog=path.join(app.getPath('userData'),'overlay-layout.log')
function recordLayout(reason,details){
  // Only geometry and timestamps. Bound the file even if a display keeps changing.
  const line=JSON.stringify({time:new Date().toISOString(),reason,...details})+'\n'
  try{
    if(fs.existsSync(layoutLog)&&fs.statSync(layoutLog).size>65536)fs.writeFileSync(layoutLog,line)
    else fs.appendFileSync(layoutLog,line)
  }catch{}
}
function inspectOverlay(reason){
  if(quitting||overlay.isDestroyed()||overlay.isMinimized())return
  const content=overlay.getContentBounds()
  const display=screen.getDisplayMatching(content)
  const area=display.workArea
  const outside=content.y<area.y || content.x<area.x || content.y+content.height>area.y+area.height+2 ||
    content.x+content.width>area.x+area.width+2
  if(reason==='preview'||outside)recordLayout(reason,{content,area,scale:display.scaleFactor,outside})
  if(outside && !editing)place()
}
let topTimer
function raiseOverlay(){
  if(quitting || overlay.isDestroyed() || !overlay.isVisible() || overlay.isMinimized() || composer.isVisible())return
  overlay.moveTop()
}
function applyTopMode(){
  clearInterval(topTimer)
  const level=cfg.forceTop?'screen-saver':'pop-up-menu'
  overlay.setAlwaysOnTop(true,level)
  composer.setAlwaysOnTop(true,level)
  if(cfg.forceTop){
    raiseOverlay()
    topTimer=setInterval(raiseOverlay,1000)
  }
}
function restoreOverlay(){
  if(quitting || overlay.isDestroyed())return
  if(overlay.isMinimized())overlay.restore()
  place()
  if(!overlay.isVisible())overlay.showInactive()
}
function mode(value) {
  editing=value
  overlay.setIgnoreMouseEvents(!editing && cfg.locked)
  if(editing || overlay.isMinimized() || !overlay.isVisible())restoreOverlay()
  menu()
  update()
  save()
}
function menu() {
  tray.setContextMenu(Menu.buildFromTemplate([
    {label:'打开设置',click:show},
    {label:'发弹幕',click:openComposer},
    {label:editing?'完成定位':'调整位置',click:()=>mode(!editing)},
    {label:'找回透明框',click:()=>{
      const a=screen.getPrimaryDisplay().workArea
      cfg.x=a.x+Math.round((a.width-cfg.width)/2)
      cfg.y=a.y+Math.round((a.height-cfg.height)/2)
      mode(true)
    }},
    {label:'锁定并穿透鼠标',type:'checkbox',checked:cfg.locked,click:()=>{cfg.locked=!cfg.locked;mode(false)}},
    {label:'清屏',click:()=>send(overlay,'clear')},
    {type:'separator'}, {label:'退出浮光',click:()=>app.quit()}
  ]))
}
function hide() { login?.close(); mode(false); panel.hide() }
function disconnect() {
  send(panel,'giftStatus','')
  generation++
  activeRoom=null
  recent.clear()
  composer.hide()
  controller?.abort()
  controller=null
  status='未连接'
  send(overlay,'clear')
  update()
}
function connect(value) {
  let id
  try { id=roomId(value) } catch(e) { status=e.message;update();return }
  disconnect()
  cfg.room=String(id)
  save()
  const current=controller=new AbortController()
  run(bili,id,current.signal,(type,data)=>{
    if(current===controller)receiveEvent(type,data)
  },room=>{if(controller===current)activeRoom=room}).catch(()=>{ if(controller===current) {disconnect();status='连接中断';update()} })
}
function receiveEvent(type,data){
  if(type==='status'){status=data;update();return}
  if(type==='giftError'){send(panel,'giftStatus','收到新版礼物，但解析失败');return}
  if(type==='gift' && cfg.gifts){
    const time=new Date().toLocaleTimeString('zh-CN',{hour12:false})
    send(panel,'giftStatus',time+' · '+(cfg.names?data.name+' ':'')+'送出 '+data.gift+' ×'+data.count)
  }else if(type!=='chat')return
  remember(data)
  send(overlay,'chat',data)
}
function trusted(link) {
  try { const u=new URL(link);return u.protocol==='https:' && (u.hostname==='bilibili.com'||u.hostname.endsWith('.bilibili.com')) } catch {return false}
}
async function checkAccount(auto=false) {
  try {
    const user=await nav(bili)
    account=user.isLogin?'已登录 · '+user.uname:'游客模式'
    if (user.isLogin && login) {
      login.close()
      if (controller) connect(cfg.room)
    } else if (!user.isLogin && auto && cfg.login) signIn()
  } catch { account='登录状态未知'; if (auto && cfg.login) signIn() }
  update()
}
function signIn() {
  if (login) return login.focus()
  const win=login=new BrowserWindow({show:!testing,width:1020,height:760,autoHideMenuBar:true,icon,title:'哔哩哔哩登录',
    webPreferences:{ session:bili, sandbox:true,contextIsolation:true,nodeIntegration:false }})
  win.webContents.setWindowOpenHandler(({url})=>{
    if (trusted(url)) win.loadURL(url).catch(()=>{})
    return {action:'deny'}
  })
  for(const event of ['will-navigate','will-redirect']) win.webContents.on(event,(e,url)=>{if(!trusted(url)) e.preventDefault()})
  win.on('closed',()=>{login=null;checkAccount()})
  win.loadURL('https://passport.bilibili.com/login?gourl=https%3A%2F%2Fwww.bilibili.com%2F').catch(()=>{if(login===win){account='登录页加载失败';update()}})
  return win
}
function local(file, opts) {
  const win=new BrowserWindow({show:false,icon,autoHideMenuBar:true,...opts,
    webPreferences:{preload:here('bridge.cjs'),contextIsolation:true,sandbox:true,nodeIntegration:false,backgroundThrottling:false}})
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
  win.webContents.on('will-navigate',e=>e.preventDefault())
  win.webContents.on('did-finish-load',update)
  win.loadFile(here(file+'.html'))
  return win
}

ipcMain.on('action',async (event,key,value)=>{
  if(event.sender===overlay?.webContents && key==='layout'){
    if(!Array.isArray(value)||value.length!==5||!value.every(Number.isFinite))return
    const [preview,top,scroll,height,rows]=value
    if(preview || top<0 || scroll>0)recordLayout(preview?'before-clear':'row-offset',{top,scroll,height,rows})
    if(!preview)inspectOverlay('message')
    overlay.webContents.invalidate()
    return
  }
  if(event.sender===composer?.webContents && key==='dismiss'){composer.hide();return}
  if (event.sender!==panel.webContents) return
  switch(key) {
    case 'compose':openComposer();break
    case 'giftDemo':restoreOverlay();send(overlay,'giftDemo');break
    case 'hotkey':shortcut(value);break
    case 'connect': controller?disconnect():connect(value);break
    case 'preview':
      if(controller){send(panel,'preview',cfg);break}
      inspectOverlay('preview')
      send(overlay,'preview',true)
      restoreOverlay()
      break
    case 'clear':send(overlay,'clear');break
    case 'edit':mode(!editing);break
    case 'hide':hide();break
    case 'login':signIn();break
    case 'logout':
      login?.close()
      disconnect()
      await bili.clearStorageData()
      await checkAccount()
      break
    case 'set':
      for(const [k,v] of Object.entries(value)){
        if (!Object.hasOwn(cfg,k)||['room','hotkey','x','y'].includes(k)||typeof cfg[k]!==typeof v) continue
        if(typeof v==='string'&&!/^#[a-f0-9]{6}$/i.test(v)) continue
        if(typeof v==='number'&&(!Number.isInteger(v)||v<0||v>1600)) continue
        cfg[k]=v
      }
      if('width' in value||'height' in value) place()
      if('locked' in value) mode(false)
      if('forceTop' in value) applyTopMode()
      if('gifts' in value || 'names' in value)send(panel,'giftStatus','')
      update();save()
      if(!controller && !('locked' in value || 'forceTop' in value || 'login' in value || 'gifts' in value || 'giftFX' in value || 'giftBottom' in value)) send(overlay,'preview')
  }
})
app.on('second-instance',()=>{if(panel) show()})
app.on('will-quit',()=>globalShortcut.unregisterAll())
app.on('before-quit',()=>{quitting=true;clearInterval(topTimer);controller?.abort();clearTimeout(saving);flush()})
app.whenReady().then(async ()=>{
  bili=session.fromPartition('persist:bilibili')
  bili.setUserAgent(bili.getUserAgent().replace(/ (Electron|fuguang-danmu|浮光弹幕姬)\/[^ ]+/g,''))
  bili.setPermissionRequestHandler((_,__,cb)=>cb(false))
  bili.setPermissionCheckHandler(()=>false)
  bili.on('will-download',e=>e.preventDefault())
  bili.cookies.on('changed',(_,cookie,__,removed)=>{ if(cookie.name==='SESSDATA'&&!removed&&login) setTimeout(()=>checkAccount(),500) })
  panel=local('panel',{width:Math.min(680,screen.getPrimaryDisplay().workArea.width),height:Math.min(690,screen.getPrimaryDisplay().workArea.height),minWidth:462,minHeight:490,backgroundColor:'#f3f5f6'})
  overlay=local('overlay',{transparent:true,frame:false,alwaysOnTop:true,skipTaskbar:true,resizable:false,minimizable:false,maximizable:false,hasShadow:false,focusable:false,backgroundColor:'#00000000'})
  // Windows treats CSS drag regions as a title bar, including its system menu.
  overlay.on('system-context-menu',event=>event.preventDefault())
  overlay.on('minimize',()=>setImmediate(restoreOverlay))
  screen.on('display-metrics-changed',()=>inspectOverlay('display-change'))
  screen.on('display-removed',()=>inspectOverlay('display-removed'))
  composer=local('compose',{width:462,height:136,frame:false,resizable:false,alwaysOnTop:true,skipTaskbar:true})
  composer.on('close',e=>{if(!quitting){e.preventDefault();composer.hide()}})
  applyTopMode()
  if(!testing)shortcut(cfg.hotkey,true)
  place()
  overlay.on('move',()=>{
    if(overlay.isMinimized())return
    const [x,y]=overlay.getPosition()
    if(x===-32000 && y===-32000)return
    cfg.x=x;cfg.y=y;save()
  })
  overlay.on('moved',()=>{
    if(overlay.isMinimized())return
    const b=overlay.getBounds()
    const a=screen.getDisplayMatching(b).workArea
    if(b.y<a.y || b.y+b.height>a.y+a.height || b.x<a.x || b.x+b.width>a.x+a.width)place()
  })
  overlay.on('close',e=>{if(!quitting)e.preventDefault()})
  panel.on('close',async e=>{
    if(quitting)return
    e.preventDefault()
    if(promptOpen)return
    promptOpen=true
    const {response}=await dialog.showMessageBox(panel,{type:'question',title:'关闭浮光',message:'是否收起到系统托盘？',
      detail:'收起后继续接收弹幕。双击托盘图标可恢复设置。',buttons:['收起到托盘','退出程序','取消'],cancelId:2,defaultId:0,noLink:true})
    promptOpen=false
    if(response===0)hide()
    if(response===1)app.quit()
  })
  tray=new Tray(nativeImage.createFromPath(icon))
  tray.setToolTip('浮光弹幕姬 · 双击打开设置')
  tray.on('double-click',show)
  mode(false)
  if(testing&&process.argv.includes('--studio-check'))return require('./studio-check.cjs')({app,panel,overlay,composer})
  if(testing&&process.argv.includes('--compose-check')){
    return require('./compose-check.cjs')({app,composer,panel,overlay,shortcut,onComposeShortcut,disconnect,setup(mock){
      testSession=mock
      controller=new AbortController()
      activeRoom=7734200
      account='已登录 · 测试'
      remember({uid:'73',name:'小满'})
      update()
    }})
  }
  if(testing) return require('./smoke.cjs')({app,bili,panel,overlay,mode,icon,signIn,receiveEvent})
  panel.show()
  overlay.showInactive()
  checkAccount(true)
})
