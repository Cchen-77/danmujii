const {run,nav}=require('./live.cjs')
const {setTimeout:wait}=require('node:timers/promises')
const fs=require('node:fs')
const assert=require('node:assert/strict')
module.exports=async({app,bili,panel,overlay,mode,icon,signIn,receiveEvent})=>{
  const logs=[]
  const log=v=>fs.writeFileSync('smoke.log',[...logs,String(v)].join('\n'))||logs.push(v)
  try{
    if(process.argv.includes('--gift-live')){
      const index=process.argv.indexOf('--gift-live')
      const stop=new AbortController()
      const timeout=setTimeout(()=>stop.abort(),60000)
      let messages=0,gifts=0,combos=0,v2=0,errors=0
      await run(bili,Number(process.argv[index+1]),stop.signal,(key,item)=>{
        if(key==='status')log(item)
        else if(key==='chat')messages++
        else if(key==='giftError')errors++
        else if(key==='gift'){
          gifts++
          if(item.v2)v2++
          if(item.group)combos++
          if(gifts>=10)stop.abort()
        }
      })
      clearTimeout(timeout)
      log(JSON.stringify({messages,gifts,combos,v2,errors}))
      app.quit()
      return
    }
    for(const w of [panel,overlay]) w.webContents.on('console-message',e=>{if(e.level==='error')log(e.message)})
    assert(!require('electron').nativeImage.createFromPath(icon).isEmpty())
    panel.showInactive()
    overlay.showInactive()
    await wait(1200)
    const js=s=>overlay.webContents.executeJavaScript(s)
    const ui=s=>panel.webContents.executeJavaScript(s)
    if(process.argv.includes('--top-check')){
      const toggle=()=>ui("document.querySelector('[data-key=forceTop]').click()")
      const saved=()=>JSON.parse(fs.readFileSync(require('node:path').join(app.getPath('userData'),'options.json'),'utf8')).forceTop
      let raises=0
      const move=overlay.moveTop.bind(overlay)
      overlay.moveTop=()=>{raises++;move()}
      panel.show();panel.focus()
      assert.equal(await ui("document.querySelector('[data-key=forceTop]').checked"),false)
      await toggle();await wait(1250)
      assert(saved() && overlay.isAlwaysOnTop() && raises>=2 && panel.isFocused())
      overlay.hide()
      const hidden=raises
      await wait(1150)
      assert.equal(raises,hidden)
      overlay.showInactive();await wait(1150)
      assert(raises>hidden && panel.isFocused())
      await toggle();await wait(350)
      const normal=raises
      await wait(1150)
      assert.equal(raises,normal)
      assert.equal(saved(),false,'forceTop preference after disabling')
      assert.equal(overlay.isAlwaysOnTop(),true,'normal overlay should remain topmost after disabling forceTop')
      log('force top: toggle, save, re-raise, focus, hide and disable OK')
      app.quit()
      return
    }
    if(process.argv.includes('--gift-check')){
      const click=async id=>ui("document.getElementById('"+id+"').click()")
      const toggle=async key=>ui(`document.querySelector('[data-key="${key}"]').click()`)
      await js("document.body.style.background='#25233e'")
      const {packet,decode,giftTracker}=require('./protocol.cjs')
      const track=giftTracker()
      const encoded='CCoSA0FCQ1IMCAESBuaYn+aYnxgF'
      decode(packet(5,JSON.stringify({cmd:'SEND_GIFT_V2',data:{pb:encoded}})),(kind,data)=>{
        assert.equal(kind,'gift')
        receiveEvent(kind,track(data))
      })
      await wait(350)
      assert(await js("bar.querySelector('.present strong').textContent==='星星' && bar.querySelector('em').textContent==='×5' && !document.querySelector('canvas').hidden"))
      assert(await ui("document.querySelector('#lastGift').textContent.includes('ABC 送出 星星 ×5')"))
      await click('clear')
      await wait(100)
      await click('giftDemo')
      await click('preview')
      await wait(880)
      assert.equal(await js("document.querySelector('.present em').textContent"),'×10')
      assert(await js("!document.querySelector('canvas').hidden"))
      fs.writeFileSync('release/gift-preview.png',(await overlay.webContents.capturePage()).toPNG())
      await wait(2000)
      assert(await js("document.querySelector('canvas').hidden"))
      await click('clear')
      await toggle('giftFX')
      await wait(150)
      const gift={gift:'小花花',group:'a',name:'星星',uid:'12'}
      overlay.webContents.send('chat',{...gift,count:1})
      await wait(200)
      overlay.webContents.send('chat',{...gift,count:12})
      await wait(250)
      assert(await js("bar.childElementCount===1 && bar.querySelector('em').textContent==='×12' && document.querySelector('canvas').hidden"))
      await ui("desk.action('set',{maxCount:1})")
      await wait(180)
      for(let i=0;i<80;i++)overlay.webContents.send('chat',{name:'测试',text:'消息 '+i})
      await wait(500)
      assert(await js("list.childElementCount===1 && bar.querySelector('em').textContent==='×12' && bar.getBoundingClientRect().top===0 && list.firstChild.getBoundingClientRect().top>=bar.getBoundingClientRect().bottom"))
      await toggle('giftBottom')
      await wait(240)
      assert(await js("bar.getBoundingClientRect().bottom===innerHeight && list.getBoundingClientRect().bottom<=bar.getBoundingClientRect().top"))
      overlay.webContents.send('chat',{...gift,group:'b',count:23})
      const deadline=Date.now()+6000
      while(Date.now()<deadline && !await js("bar.querySelector('em')?.textContent==='×23' && list.firstChild?.item.text==='消息 79'"))await wait(80)
      assert.equal(await js("bar.querySelector('em')?.textContent"),'×23','queued gift should rotate into view')
      assert.equal(await js('list.firstChild?.item.text'),'消息 79','latest queued message should reach the first row')
      await toggle('gifts')
      await wait(200)
      assert(await js('!bar.childElementCount && list.childElementCount===1 && list.clientHeight===innerHeight'))
      await toggle('gifts')
      await toggle('giftFX')
      overlay.setSize(220,110)
      await wait(200)
      await click('giftDemo')
      await wait(250)
      assert(await js("bar.firstChild.scrollWidth<=innerWidth && list.firstChild.getBoundingClientRect().bottom<=bar.getBoundingClientRect().top"))
      await click('clear')
      await wait(150)
      assert(await js("document.querySelector('canvas').hidden && !list.childElementCount && !bar.childElementCount"))
      fs.writeFileSync('gift-check.log','V2, fireworks, separate top/bottom bar, 80 chats, combo, rotation, toggles, 220x110, cleanup OK')
      app.quit()
      return
    }
    if(process.argv.includes('--edge-check')){
      const area=require('electron').screen.getPrimaryDisplay().workArea
      await ui("desk.action('set',{width:433,height:297,size:17,nameSize:10,diameter:36,gap:8,locked:true,seconds:3})")
      await wait(250)
      overlay.setPosition(area.x+1,area.y+3)
      await wait(200)
      panel.hide()
      const bounds=()=>({rect:overlay.getBounds(),content:overlay.getContentBounds(),area})
      log(JSON.stringify(bounds()))
      await js(`clear();window.stats={bad:0,minTop:Infinity,maxScroll:0,frames:0}
        window.measure=()=>{
          const row=list.firstElementChild
          if(row){
            const y=row.getBoundingClientRect().top
            stats.minTop=Math.min(stats.minTop,y)
            stats.maxScroll=Math.max(stats.maxScroll,scrollY,document.body.scrollTop,list.scrollTop)
            if(y<0||row.querySelector('.bubble').getBoundingClientRect().top<0)stats.bad++
            stats.frames++
          }
          window.raf=requestAnimationFrame(measure)
        };measure()`)
      for(let i=0;i<65;i++){
        overlay.webContents.send('chat',{name:'小满',uid:'123',text:i%6===4?'换行测试'.repeat(12):'顶部弹幕 '+i})
        await wait(90)
        if(i===25){overlay.hide();await wait(100);overlay.showInactive()}
        if(i===40){mode(true);await wait(120);mode(false)}
      }
      await wait(450)
      const result=await js('cancelAnimationFrame(raf);stats')
      log(JSON.stringify(result))
      log(JSON.stringify(bounds()))
      fs.writeFileSync('release/edge.png',(await overlay.webContents.capturePage()).toPNG())
      assert(result.frames>20 && !result.bad && !result.maxScroll)
      assert(overlay.getContentBounds().y>=area.y)
      // Force the two offsets independently, outside the normal workload above.
      overlay.setPosition(area.x+1,area.y-23)
      overlay.webContents.send('chat',{name:'定位检查',text:'检查首条是否完整'})
      await wait(450)
      assert(overlay.getContentBounds().y>=area.y)
      await js(`const row=list.firstElementChild
        row.slide=row.animate([{transform:'translateY(-24px)'},{transform:'translateY(-24px)'}],{duration:2000})
        scheduleCheck()`)
      await wait(250)
      assert.equal(await js('list.firstElementChild.getBoundingClientRect().top'),0)
      await wait(3200)
      assert.equal(await js('list.childElementCount'),0)
      await ui("document.querySelector('#preview').click()")
      await wait(300)
      const trace=fs.readFileSync(require('node:path').join(app.getPath('userData'),'overlay-layout.log'),'utf8')
      assert(trace.includes('before-clear')&&trace.includes('row-offset')&&trace.includes('preview'))
      assert(!trace.includes('定位检查'))
      log('native bounds, forced row offset and geometry-only diagnostics OK')
      app.quit()
      return
    }
    if(process.argv.includes('--first-row')){
      await js(`Object.assign(cfg,{size:17,nameSize:10,gap:8,diameter:36,maxCount:0})
        for(const key of ['size','nameSize','gap','diameter'])list.style.setProperty('--'+key,cfg[key]+'px')
        document.body.style.background='#75839a'
        clear()`)
      const result=await js(`(async()=>{
        let minTop=Infinity, bad=0, overlap=0, minOpacity=1
        for(let i=0;i<18;i++){
          add({name:'小满',text:i%4===2?'测试多行弹幕，检查头像和气泡顶部的显示效果。'.repeat(2):'第 '+(i+1)+' 条弹幕'})
          const start=performance.now()
          do{
            const first=list.firstChild
            const top=first.getBoundingClientRect().top
            minTop=Math.min(minTop,top)
            minOpacity=Math.min(minOpacity,+getComputedStyle(first).opacity)
            if(top<0 || first.getBoundingClientRect().bottom>innerHeight)bad++
            if(first.nextSibling && first.nextSibling.getBoundingClientRect().top<first.getBoundingClientRect().bottom-.5)overlap++
            await new Promise(requestAnimationFrame)
          }while(performance.now()-start<85)
        }
        return {minTop,minOpacity,bad,overlap}
      })()`)
      log(JSON.stringify(result))
      await wait(220)
      fs.writeFileSync('release/first-row.png',(await overlay.webContents.capturePage()).toPNG())
      assert.equal(result.bad,0)
      assert.equal(result.overlap,0)
      assert.equal(result.minOpacity,1)
      app.quit()
      return
    }
    await ui("document.querySelector('#preview').click()")
    await wait(300)
    const names=()=>js("Array.from(document.querySelectorAll('article'),el=>el.item.name)")
    assert.deepEqual(await names(),['小满'])
    await wait(1350)
    assert.deepEqual(await names(),['星野','海盐拿铁','小满'])
    assert(await js("list.firstChild.offsetTop===0 && list.lastChild.offsetTop>list.firstChild.offsetTop"))
    assert(await js(`Array.from(list.children).every(el=>{
      const avatar=el.querySelector('i').getBoundingClientRect()
      const label=el.querySelector('b').getBoundingClientRect()
      const bubble=el.querySelector('.surface')
      return label.top>=avatar.bottom && Math.abs(label.left+label.width/2-avatar.left-avatar.width/2)<1 &&
        bubble.getBoundingClientRect().left>avatar.right && getComputedStyle(bubble).backgroundColor==='rgb(255, 255, 255)' &&
        getComputedStyle(bubble,'::before').clipPath.startsWith('polygon')
    })`))
    log('avatar, ID alignment, dialog color and tail OK')
    if(process.argv.includes('--preview-image')){
      await js("document.body.style.background='#75839a'")
      await wait(120)
      fs.writeFileSync('release/preview.png',(await overlay.webContents.capturePage({x:0,y:0,width:340,height:205})).toPNG())
      await js("document.body.style.background=''")
    }
    const set=async(key,val)=>{
      await ui(`{const slider=document.querySelector('[data-key="${key}"]');slider.value=${val};slider.dispatchEvent(new Event('input'))}`)
      await wait(300)
    }
    await set('maxCount',2)
    assert.deepEqual(await names(),['小满','南瓜'])
    await set('height',110)
    assert.equal((await names()).length,1)
    await ui("document.querySelector('[data-key=uid]').click()")
    await set('diameter',64)
    await set('nameSize',40)
    assert(await js("list.firstChild.querySelectorAll('b').length===2 && list.firstChild.getBoundingClientRect().bottom<=innerHeight"))
    await ui("document.querySelector('[data-key=uid]').click()")
    await set('diameter',36)
    await set('nameSize',12)
    await set('height',210)
    await set('maxCount',0)
    assert.equal((await names()).length,3)
    await set('width',220)
    await set('height',260)
    assert(await js("list.lastChild.getBoundingClientRect().bottom<=innerHeight && list.children.length>=3"))
    await js("add({name:'这是特别特别长的昵称',text:'换行测试'.repeat(3)})")
    assert(await js("list.firstChild.querySelector('b').scrollWidth>list.firstChild.querySelector('b').clientWidth && list.firstChild.scrollWidth<=innerWidth"))
    await set('height',110)
    await set('size',46)
    await js("add({name:'星野',text:'超长消息'.repeat(40)})")
    await wait(240)
    assert(await js("list.children.length===1 && list.firstChild.getBoundingClientRect().bottom<=innerHeight && !!list.querySelector('.clamped')"))
    log('top-first order, manual limit, auto fit, wrapping and oversized message OK')
    assert.equal(await js("getComputedStyle(document.querySelector('article')).getPropertyValue('-webkit-app-region')"),'drag')
    mode(true)
    await wait(100)
    assert(await js("document.body.classList.contains('edit')"))
    assert(!overlay.isMinimizable())
    assert(!overlay.isMaximizable())
    let prevented=false
    overlay.emit('system-context-menu',{preventDefault(){prevented=true}},{x:10,y:10})
    assert(prevented)
    const position=overlay.getPosition()
    overlay.hide()
    mode(true)
    await wait(150)
    assert(overlay.isVisible())
    assert.deepEqual(overlay.getPosition(),position)
    overlay.setMinimizable(true)
    overlay.minimize()
    await wait(650)
    overlay.setMinimizable(false)
    assert(!overlay.isMinimized() && overlay.isVisible())
    assert.deepEqual(overlay.getPosition(),position)
    log('system menu suppressed, hidden and minimized overlay recovered in place')
    mode(false)
    await ui("document.querySelector('#clear').click()")
    await wait(200)
    assert.equal(await js("document.querySelectorAll('article').length"),0)
    log('UI, icon, drag regions, preview, clear OK')
    if(process.argv.includes('--layout-check'))return app.quit()
    if(process.argv.includes('--package-check')){
      const {dialog}=require('electron')
      let choice=2
      dialog.showMessageBox=async()=>({response:choice})
      panel.close()
      await wait(150)
      assert(panel.isVisible())
      choice=0
      panel.close()
      await wait(150)
      assert(!panel.isVisible()&&!panel.isDestroyed())
      log('cancel and tray OK')
      const win=signIn()
      assert.equal(win.webContents.session,bili)
      await Promise.race([require('node:events').once(win.webContents,'did-finish-load'),wait(16000)])
      log('login host '+new URL(win.webContents.getURL()).hostname+' title '+win.getTitle())
      app.quit()
      return
    }
    panel.hide()
    overlay.hide()
    await bili.cookies.set({url:'https://api.bilibili.com',name:'fuguang_test',value:'ok',secure:true,httpOnly:true,domain:'.bilibili.com'})
    let shared=false
    bili.webRequest.onBeforeSendHeaders({urls:['https://api.bilibili.com/x/web-interface/nav*']},(details,cb)=>{
      shared=Object.entries(details.requestHeaders).some(([k,v])=>k.toLowerCase()==='cookie'&&v.includes('fuguang_test=ok'))
      cb({requestHeaders:details.requestHeaders})
    })
    const user=await nav(bili)
    log('session cookie shared '+shared)
    log('nav '+user.isLogin)
    const signal=AbortSignal.timeout(35000)
    let count=0,faces=0,gifts=0
    await run(bili,3919205,signal,(key,item)=>{
      if(key==='status')log(item)
      else {
        if(key==='gift')gifts++
        else {count++;if(item.face)faces++}
        overlay.webContents.send('chat',item)
      }
    })
    log('messages '+count+' faces '+faces+' gift updates '+gifts+' rendered images '+await js("document.images.length"))
    app.quit()
  }catch(e){log(e.stack);app.exit(1)}
}
