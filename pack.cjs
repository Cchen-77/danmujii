const fs=require('node:fs')
const path=require('node:path')
async function pack(){
  if(process.platform!=='win32') throw Error('Use Windows to build this desktop package')
  const {rcedit}=await import('rcedit')
  const base=path.dirname(require('electron'))
  const dest=path.resolve('release',process.argv[2] || 'FuGuang')
  const target=path.join(dest,'resources','app')
  fs.mkdirSync(target,{recursive:true})
  fs.cpSync(base,dest,{recursive:true,filter:file=>!['default_app.asar','electron.exe'].includes(path.basename(file))})
  const exe=path.join(dest,'浮光弹幕姬.exe')
  fs.copyFileSync(path.join(base,'electron.exe'),exe)
  await rcedit(exe,{icon:'FuGuang.ico','version-string':{ProductName:'浮光弹幕姬',FileDescription:'浮光弹幕姬'},'product-version':'2.0.0','file-version':'2.0.0'})
  for(const name of ['app','package.json','FuGuang.ico','node_modules/ws']){
    fs.cpSync(name,path.join(target,name),{recursive:true})
  }
  console.log(exe)
}
pack().catch(e=>{console.error(e);process.exitCode=1})
