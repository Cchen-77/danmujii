const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('desk',{
  action:(key,value)=>ipcRenderer.send('action',key,value),
  post:data=>ipcRenderer.invoke('post-chat',data),
  on:(key,fn)=>{if(['state','preview','clear','chat','compose','giftDemo','giftStatus'].includes(key))ipcRenderer.on(key,(_,data)=>fn(data))}
})
