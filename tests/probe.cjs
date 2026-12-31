const {app,session}=require('electron')
const {postChat}=require('../app/send.cjs')
const fs=require('node:fs')
const http=require('node:http')
const assert=require('node:assert/strict')
app.setPath('userData',fs.mkdtempSync(require('node:path').join(app.getPath('temp'),'fg-post-')))
fs.writeFileSync('probe.log','')
const log=(...a)=>fs.appendFileSync('probe.log',a.join(' ')+'\n')
app.whenReady().then(async()=>{
 const s=session.fromPartition('diagnose')
 const received=[]
 const srv=http.createServer((req,res)=>{
   let data=''
   req.on('data',d=>data+=d)
   req.on('end',()=>{
     received.push({method:req.method,cookie:req.headers.cookie,body:new URLSearchParams(data)})
     res.setHeader('Content-Type','application/json')
     res.end('{"code":0}')
   })
 })
 await new Promise(resolve=>srv.listen(0,'127.0.0.1',resolve))
 const url='http://127.0.0.1:'+srv.address().port+'/msg/send'
 await s.cookies.set({url,name:'SESSDATA',value:'mock',httpOnly:true})
 await s.cookies.set({url,name:'bili_jct',value:'mockcsrf'})
 const loopback={cookies:{get:()=>s.cookies.get({url})},fetch:(_,opts)=>s.fetch(url,opts)}
 assert.equal(await postChat(loopback,1,'本地测试 & +',null,new AbortController().signal),'')
 assert.equal(received.length,1)
 assert.equal(received[0].method,'POST')
 assert.match(received[0].cookie,/SESSDATA=mock/)
 assert.equal(received[0].body.get('csrf'),'mockcsrf')
 assert.equal(received[0].body.get('msg'),'本地测试 & +')
 log('Electron POST, session cookie, CSRF and UTF-8 form OK')
 srv.close()
 app.quit()
}).catch(e=>{log(e.stack);app.exit(1)})
