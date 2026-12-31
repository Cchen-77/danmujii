const list=document.querySelector('main')
const bar=document.querySelector('aside')
const giftQueue=[]
let giftTimer
const palette=['#8BEAD8','#FFD399','#BEBFFF','#FFB6D2','#89D9FF']
let cfg, last, pending=[], preview=false, previewTimer
function loadIcon(container,source){
  if(!source)return
  try{
    const url=new URL(source,'https://live.bilibili.com')
    if(!/^https?:$/.test(url.protocol)||!url.hostname.endsWith('.hdslb.com')||url.port||url.username||url.password)return
    url.protocol='https:'
    const img=new Image()
    img.onload=()=>container.replaceChildren(img)
    img.src=url.href
  }catch{}
}
function giftCard(el,item,user,ids){
  el.classList.add('present')
  if(user.firstChild)el.append(user.firstChild)
  const info=document.createElement('div')
  info.className='info'
  if(ids.some(Boolean)){
    const sender=document.createElement('div')
    sender.className='sender'
    sender.textContent=ids.filter(Boolean).join(' · ')
    info.append(sender)
  }
  const line=document.createElement('span')
  const title=document.createElement('strong')
  title.textContent=item.gift
  line.append('送出 ',title)
  info.append(line)
  const art=document.createElement('div')
  art.className='art'
  art.textContent='🎁'
  loadIcon(art,item.icon)
  const count=document.createElement('em')
  count.textContent='×'+item.count
  if(item.count>=10000)count.style.fontSize='15px'
  el.append(info,art,count)
}
function populate(el,item){
  const name=String(item.name||'匿名')
  const hash=[...name].reduce((h,c)=>(31*h+c.codePointAt(0))>>>0,0)
  el.style.setProperty('--avatar',cfg.multicolor?palette[hash%palette.length]:'#d6e7f7')
  el.style.setProperty('--accent',cfg.multicolor?'var(--avatar)':cfg.name)
  el.replaceChildren()
  const user=document.createElement('div')
  user.className='user'
  if(cfg.avatar){
    const circle=document.createElement('i')
    circle.textContent=Array.from(name)[0]
    loadIcon(circle,item.face)
    user.append(circle)
  }
  const line=document.createElement('span')
  const ids=[cfg.names&&name,cfg.uid&&item.uid&&item.uid!=='0'&&'#'+item.uid]
  if(item.gift)return giftCard(el,item,user,ids)
  for(const id of ids.filter(Boolean)){
    const b=document.createElement('b')
    b.textContent=id
    user.append(b)
  }
  if(user.childElementCount)el.append(user)
  const bubble=document.createElement('div')
  bubble.className='bubble'
  const surface=document.createElement('div')
  surface.className='surface'
  line.append(document.createTextNode(String(item.text)))
  line.style.fontWeight=cfg.bold?'600':'400'
  bubble.append(surface,line)
  el.append(bubble)
}
function discard(el){
  clearTimeout(el.expiry)
  el.remove()
}
function resetGifts(){
  clearTimeout(giftTimer)
  giftQueue.length=0
  bar.replaceChildren()
  fireworks.stop()
  trim()
}
function nextGift(){
  bar.replaceChildren()
  if(giftQueue.length)showGift(giftQueue.shift())
  else trim()
}
function showGift(item){
  clearTimeout(giftTimer)
  const el=document.createElement('article')
  el.item=item
  populate(el,item)
  bar.replaceChildren(el)
  el.querySelector('em').animate([{scale:'.78'},{scale:'1.12'},{scale:'1'}],{duration:280})
  if(cfg.giftFX)fireworks.play(item.count,item.demo)
  trim()
  scheduleCheck()
  giftTimer=setTimeout(nextGift,giftQueue.length?2500:8000)
}
function enqueueGift(item){
  if(!cfg.gifts)return
  const active=bar.firstChild?.item
  if(!active||active.demo)return showGift(item)
  if(item.demo)return
  if(item.group && active.group===item.group){
    const el=bar.firstChild
    el.item=item
    populate(el,item)
    el.querySelector('em').animate([{scale:'.85'},{scale:'1.1'},{scale:'1'}],{duration:220})
    if(!giftQueue.length){
      clearTimeout(giftTimer)
      giftTimer=setTimeout(nextGift,8000)
    }
    return
  }
  const index=item.group?giftQueue.findIndex(g=>g.group===item.group):-1
  if(index>=0){giftQueue[index]=item;return}
  if(!giftQueue.length){
    clearTimeout(giftTimer)
    giftTimer=setTimeout(nextGift,2500)
  }
  if(giftQueue.length>=40)giftQueue.shift()
  giftQueue.push(item)
}
let checkFrame
function checkLayout(beforePreview=false){
  const first=list.firstElementChild
  const top=first?.getBoundingClientRect().top??0
  const scroll=Math.max(window.scrollY,document.body.scrollTop,list.scrollTop)
  desk.action('layout',[Number(beforePreview),top,scroll,innerHeight,list.childElementCount])
  if(!beforePreview && (top<0||scroll>0)){
    window.scrollTo(0,0)
    document.body.scrollTop=list.scrollTop=0
    first?.slide?.cancel()
    trim()
  }
}
function scheduleCheck(){
  if(checkFrame)return
  checkFrame=requestAnimationFrame(()=>{
    checkFrame=0
    checkLayout()
  })
}
function trim(){
  if(!list.firstChild)return
  const height=list.clientHeight
  const first=list.firstChild
  const line=first.querySelector('span')
  line.classList.remove('clamped')
  // An exceptionally long message can exceed the entire window on its own.
  if(first.getBoundingClientRect().height>height){
    const padding=first.offsetHeight-line.offsetHeight
    let lines=Math.max(1,Math.floor((height-padding)/parseFloat(getComputedStyle(line).lineHeight)))
    line.classList.add('clamped')
    line.style.webkitLineClamp=lines
    while(lines>1 && first.getBoundingClientRect().height>height)line.style.webkitLineClamp=--lines
  }
  let used=0, count=0
  for(const el of list.children){
    const bottom=used+el.getBoundingClientRect().height
    if(count && (bottom>height || (cfg.maxCount && count>=cfg.maxCount)))break
    used=bottom+cfg.gap
    count++
  }
  while(list.childElementCount>count)discard(list.lastChild)
}
function add(item){
  const el=document.createElement('article')
  el.item=item
  populate(el,item)
  list.prepend(el)
  trim()
  scheduleCheck()
  // Reserve the whole first row immediately. Move the remaining rows as a group
  // within the gap, even when messages arrive faster than the animation.
  const travel=Math.min(8,Math.max(0,cfg.gap-1))
  for(let node=el.nextElementSibling;node;node=node.nextElementSibling){
    node.slide?.cancel()
    if(travel)node.slide=node.animate([{transform:'translateY(-'+travel+'px)'},{transform:'translateY(0)'}],
      {duration:110,easing:'ease-out'})
  }
  el.expiry=setTimeout(()=>{
    if(el.isConnected)el.animate([{opacity:1},{opacity:0}],{duration:320,fill:'forwards'}).onfinish=()=>el.remove()
  },cfg.seconds*1000-320)
}
function clearChat(){
  clearInterval(previewTimer)
  while(list.firstChild)discard(list.firstChild)
  pending=[]
  preview=false
}
desk.on('state',state=>{
  cfg=state.cfg
  document.body.classList.toggle('edit',state.editing)
  const key=JSON.stringify(cfg)
  if(key===last)return
  last=key
  document.body.classList.toggle('bottom',cfg.giftBottom)
  if(!cfg.giftFX)fireworks.stop()
  if(!cfg.gifts)resetGifts()
  else if(bar.firstChild)populate(bar.firstChild,bar.firstChild.item)
  const css=document.body.style
  for(const prop of ['gap','radius','size','nameSize','diameter'])css.setProperty('--'+prop,cfg[prop]+'px')
  css.setProperty('--fill',cfg.fill)
  css.setProperty('--alpha',cfg.alpha/100)
  css.setProperty('--text',cfg.text)
  for(const el of list.children){
    el.slide?.cancel()
    populate(el,el.item)
  }
  trim()
})
function clear(){clearChat();resetGifts()}
desk.on('clear',clear)
desk.on('giftDemo',()=>{
  enqueueGift({name:'小满',uid:'1024',gift:'星光礼盒',count:10,group:'demo',demo:true})
})
desk.on('preview',animate=>{
  if(animate)checkLayout(true)
  clearChat()
  preview=true
  const examples=[
    {name:'小满',uid:'1024',text:'晚上好呀～'},
    {name:'海盐拿铁',uid:'2048',text:'刚才那波操作太帅了！'},
    {name:'星野',uid:'4096',text:'好听，再来一首 ♫'},
    {name:'青柠',uid:'5120',text:'刚进直播间就听到最喜欢的这首歌，今天运气真好！'},
    {name:'春日',uid:'6144',text:'前排打卡'},
    {name:'长风',uid:'7168',text:'来了来了！'},
    {name:'南瓜',uid:'8192',text:'哈哈哈哈'},
    {name:'小满',uid:'1024',text:'明天也来听～'}
  ]
  if(!animate){
    for(const item of examples)add(item)
    return
  }
  add(examples.shift())
  previewTimer=setInterval(()=>{
    add(examples.shift())
    if(!examples.length)clearInterval(previewTimer)
  },650)
})
desk.on('chat',item=>{
  if(item.gift)return enqueueGift(item)
  if(preview)clearChat()
  pending.push(item)
  if(pending.length>24)pending.shift()
})
setInterval(()=>{if(pending.length)add(pending.shift())},85)
window.onresize=()=>{trim();scheduleCheck()}
