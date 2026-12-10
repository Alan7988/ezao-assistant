from pathlib import Path
def edit(file,*changes):
 p=Path(file)
 s=p.read_text(encoding='utf8')
 for old,new in changes:
  if isinstance(old,tuple):
   a=s.index(old[0]);old=s[a:s.index(old[1],a)]
  assert old in s,old
  s=s.replace(old,new)
 p.write_text(s,encoding='utf8',newline='\n')
edit('web/server.mjs',
 (('  const check = [','  }catch{fail'),r"""  try {
    const {stdout}=await promisify(execFile)('/usr/bin/unzip',['-Z1',tmp],{timeout:30000,maxBuffer:8388608});
    const paths=stdout.trimEnd().split('\n');
    if(!paths.some(p=>p&&!p.endsWith('/'))||paths.some(p=>
      p.startsWith('/')||p.includes(':')||p.includes('\\')||p.split('/').includes('..')
    ))throw Error('invalid path');
"""),
 ('function save(next)',"""Object.assign(seed[0],{
   os:'Windows / macOS 测试中',status:'preview',sha:'',
   guide:'一岚映像目前仅展示。Mac 测试版通过本地浏览器使用，仍待真机验证。',
   requirements:'使用自己的 Codex 和 Antigravity 账号。热点搜索需要 Tavily，本地精修另需兼容的 Python、ComfyUI 和模型。'
 });
function save(next)"""),
 ("()=>console.log('http://'+host)","()=>{console.log('易造市集已启动 http://'+host+'  使用期间保留此窗口。按 Control+C 停止。');if(process.platform==='darwin')execFile('/usr/bin/open',['http://'+host])}"))
edit('web/public/app.js',('ezao://open','#assistant-help'),("if(route==='studio')studio();","""if(route==='assistant-help')main.innerHTML=back+'<section class="panel"><h1>打开 Mac 发布助手</h1><p>解压易造发布助手，双击「启动易造发布助手.command」。保持市集运行，助手会把你确认提交的作品送到本机创作者中心。</p><div class="actions"><a class="button dark" href="#studio">查看创作者中心</a></div></section>';
 else if(route==='studio')studio();"""))
edit('web/public/index.html',('ezao://open','#assistant-help'),('title="打开易造发布助手">打开发布助手','title="查看启动方法">助手启动说明'))
edit('helper/app/main.cjs',('root=path.dirname(process.execPath)',"root=path.join(app.getPath('appData'),'EZao','Publisher')"),("win.setMenu(null);","app.setName('易造发布助手');"),("if(!app.requestSingleInstanceLock())","app.on('window-all-closed',()=>app.quit());\nif(!app.requestSingleInstanceLock())"),("if(win){win.restore()","if(win&&!win.isDestroyed()){win.restore()"),('const snapshot=()=>({','const snapshot=()=>({nativeTarget:process.arch==="arm64"?"mac-arm64":"mac-x64",'))
edit('helper/app/core.cjs',(("execFile('taskkill.exe'",'\n'),'child.kill();'))
edit('helper/app/tools/release.mjs',(("execFileSync('powershell.exe'","if(encode(inventory(unpack))"),"""if(plan.target?.startsWith('mac-'))fs.chmodSync(path.join(stage,'Start.command'),0o755);
execFileSync('/usr/bin/zip',['-q','-r','-X',tmp,'.'],{cwd:stage});
fs.mkdirSync(unpack);
execFileSync('/usr/bin/unzip',['-oq',tmp,'-d',unpack]);
"""),("spawn('explorer.exe'","spawn('/usr/bin/open'"))
edit('helper/app/publisher.cjs',("?'浏览器':'Windows x64'",r"?'浏览器':/\.exe$/i.test(entry)?'Windows x64':'macOS'"))
edit('helper/app/ui.js',("const preferred = previous ||","const preferred = previous || (s.targets.some(t=>t.id===s.nativeTarget && t.enabled) ? s.nativeTarget : null) ||"))
