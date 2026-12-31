const $=id=>document.getElementById(id)
const input=$('text'),target=$('target')
let token,busy=false,composing=false
const hint='Enter 发送 · Esc 收起 · 可选最近发言者进行回复'
function note(text,error=false){
  $('status').textContent=$('status').title=text
  $('status').classList.toggle('error',error)
}
function lock(value){
  busy=value
  input.readOnly=target.disabled=$('send').disabled=value
}
function count(){ $('count').textContent=Array.from(input.value).length+' 字' }
desk.on('compose',data=>{
  if(token!==data.token){input.value='';target.value='';lock(false)}
  token=data.token
  $('room').textContent='直播间 '+data.room+' · '+data.account
  const prev=target.value
  target.replaceChildren(new Option('发送到直播间',''))
  for(const user of data.users)target.add(new Option('@'+user.name+' · '+user.uid,user.uid))
  if(prev && !data.users.some(u=>u.uid===prev))target.add(new Option('原回复对象已过期，请重新选择',prev))
  if(prev)target.value=prev
  note(hint)
  count()
  input.focus()
})
function closeBox(){desk.action('dismiss')}
$('close').onclick=closeBox
input.oninput=count
input.addEventListener('compositionstart',()=>{composing=true})
input.addEventListener('compositionend',()=>{composing=false})
window.onkeydown=e=>{
  if(e.isComposing||composing||e.keyCode===229)return
  if(e.key==='Escape')closeBox()
  if(e.key==='Enter'&&e.repeat)e.preventDefault()
}
document.querySelector('form').onsubmit=async e=>{
  e.preventDefault()
  if(busy||composing||!input.value.trim())return
  lock(true)
  note('正在发送…')
  const here=token
  let error
  try{error=await desk.post({token,text:input.value,uid:target.value})}
  catch{error='输入框与主程序通信中断，请先核对直播间'}
  if(here!==token)return
  if(error){lock(false);note(error,true);input.focus();return}
  note('已发送')
  input.value=''
  target.value=''
  count()
  setTimeout(()=>{if(here===token){lock(false);closeBox()}},350)
}
