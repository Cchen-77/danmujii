const $=id=>document.getElementById(id)
for(const [key,name,min,max,unit] of [
  ['width','框宽',220,1200],['height','框高',110,1200],['maxCount','显示上限',0,40,' 条'],
  ['diameter','头像大小',16,64],['nameSize','昵称字号',10,40],
  ['size','正文字号',10,46],['alpha','不透明度',0,100,'%'],['seconds','停留时间',3,90,' 秒'],['gap','气泡间距',0,32],['radius','圆角',0,40]
]){
  const row=document.createElement('label')
  row.className='range'
  row.innerHTML=name+'<input type="range" min="'+min+'" max="'+max+'" data-key="'+key+'"><output></output>'
  row.querySelector('output').dataset.unit=unit||' px'
  $(['width','height','maxCount'].includes(key)?'dimensions':'style').append(row)
}
const inputs=document.querySelectorAll('[data-key]')
for(const input of inputs)input.oninput=()=>{
  const key=input.dataset.key
  const change={[key]:input.type==='checkbox'?input.checked:input.type==='range'?+input.value:input.value}
  if(key==='name')change.multicolor=false
  desk.action('set',change)
}
for(const id of ['login','logout','edit','hide','preview','clear'])$(id).onclick=()=>desk.action(id)
$('connect').onclick=()=>desk.action('connect',$('room').value)
$('room').onkeydown=e=>{if(e.key==='Enter')$('connect').click()}
$('dark').onclick=()=>desk.action('set',{fill:'#151827',text:'#fafaff',name:'#91e8df',multicolor:true})
$('light').onclick=()=>desk.action('set',{fill:'#ffffff',text:'#212532',name:'#ffffff',multicolor:false,alpha:100})
$('compose').onclick=()=>desk.action('compose')
$('giftDemo').onclick=()=>desk.action('giftDemo')
$('hotkey').onchange=()=>desk.action('hotkey',$('hotkey').value)
function tip(value){$('tip').textContent=value;$('tip').hidden=!value}
desk.on('compose',tip)
desk.on('giftStatus',value=>{
  $('lastGift').hidden=!value
  $('lastGift').textContent=$('lastGift').title='最近礼物 · '+value
})
let first=true
desk.on('state',({cfg,account,connected,status,editing,registered})=>{
  $('hotkey').value=cfg.hotkey
  $('giftDemo').disabled=!cfg.gifts
  document.querySelector('[data-key=giftFX]').disabled=!cfg.gifts
  tip(cfg.hotkey&&!registered?'快捷键已被占用，请换一个组合':'')
  if(first||connected)$('room').value=cfg.room
  first=false
  $('room').disabled=connected
  $('connect').textContent=connected?'断开':'连接'
  $('status').textContent=$('status').title=status
  $('status').classList.toggle('live',status.startsWith('实时'))
  $('account').textContent=account
  $('login').hidden=account.startsWith('已登录')
  $('logout').hidden=!$('login').hidden
  $('edit').textContent=editing?'完成定位':'调整位置'
  for(const input of inputs){
    const val=cfg[input.dataset.key]
    if(input.type==='checkbox')input.checked=val
    else input.value=val
    if(input.type==='range')input.nextElementSibling.value=input.dataset.key==='maxCount'&&!val?'自动':val+input.nextElementSibling.dataset.unit
  }
})
