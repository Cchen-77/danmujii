const assert=require('node:assert/strict')
const {setTimeout:wait}=require('node:timers/promises')
const fs=require('node:fs')
module.exports=async({app,composer,panel,setup,shortcut,disconnect})=>{
  try{
    panel.show()
    const calls=[]
    const mock={cookies:{get:async()=>[{name:'SESSDATA',value:'mock'},{name:'bili_jct',value:'mock'}]},
      async fetch(url,opts){
        calls.push(new URLSearchParams(opts.body))
        await wait(90)
        return {ok:true,json:async()=>({code:calls.length===1?10031:0})}
      }}
    const js=script=>composer.webContents.executeJavaScript(script)
    const open=async()=>{
      await panel.webContents.executeJavaScript("document.getElementById('compose').click()")
      await wait(300)
      assert(composer.isVisible(),await js("document.querySelector('#room').textContent")+' / '+await panel.webContents.executeJavaScript("document.querySelector('#tip').textContent"))
    }
    await wait(900)
    setup(mock)
    const available=[]
    for(const key of ['Ctrl+Alt+M','Ctrl+Alt+D','Ctrl+Shift+Space','Alt+Shift+D','F8']){
      shortcut(key)
      if(require('electron').globalShortcut.isRegistered(key))available.push(key)
    }
    fs.writeFileSync('compose-check.log','Available '+available.join(', '))
    shortcut(available[0]||'')
    await open()
    assert(await js("document.activeElement===input"))
    await js("input.value='选词';input.dispatchEvent(new CompositionEvent('compositionstart'));document.querySelector('form').requestSubmit()")
    await wait(180)
    assert.equal(calls.length,0)
    await js("input.dispatchEvent(new CompositionEvent('compositionend'));target.value='73';input.value='早上好';document.querySelector('form').requestSubmit();document.querySelector('form').requestSubmit()")
    await wait(300)
    assert.equal(calls.length,1)
    assert.equal(calls[0].get('roomid'),'7734200')
    assert.equal(calls[0].get('reply_mid'),'73')
    assert.equal(await js('input.value'),'早上好')
    assert.match(await js("document.querySelector('#status').textContent"),/太快/)
    await js("window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))")
    await wait(100)
    assert(!composer.isVisible())
    await open()
    assert.equal(await js('input.value'),'早上好')
    await js("document.querySelector('form').requestSubmit()")
    await wait(650)
    assert(!composer.isVisible())
    assert.equal(calls.length,2)
    await open()
    await js("input.value='换房前草稿'")
    disconnect()
    setup(mock)
    await open()
    assert.equal(await js('input.value'),'')
    fs.appendFileSync('compose-check.log','\nfocus, IME, reply, rate limit, duplicate prevention, Esc, success and room change passed')
    assert(available.length>0)
    app.quit()
  }catch(error){fs.appendFileSync('compose-check.log','\n'+error.stack);app.exit(1)}
}
