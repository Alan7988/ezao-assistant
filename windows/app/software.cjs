const softwareList=[
 ['GitHub CLI',/\bgithub\s*cli\b|^gh$/i,'https://cli.github.com/','gh'],
 ['Git',/\bgit\b/i,'https://git-scm.com/install/','git'],
 ['Codex CLI',/codex/i,'https://developers.openai.com/codex/cli/','codex'],
 ['Antigravity',/antigravity/i,'https://antigravity.google/download','agy'],
 ['Claude Code',/claude\s*code/i,'https://code.claude.com/docs/en/quickstart','claude'],
 ['ComfyUI',/comfy\s*ui/i,'https://www.comfy.org/download',''],
 ['Python',/python/i,'https://www.python.org/downloads/','python3|python|py'],
 ['Node.js',/node(?:\.js|js)\b|^node$/i,'https://nodejs.org/en/download','node'],
 ['FFmpeg',/ffmpeg/i,'https://ffmpeg.org/download.html','ffmpeg'],
 ['Tavily',/tavily/i,'https://app.tavily.com/','']
];
function softwareInfo(d={}){
 const name=String(d.name||'').trim().slice(0,100),setup=String(d.setup||'').slice(0,1200);
 const match=softwareList.find(x=>x[1].test(name));
 let url='';
 try{const u=new URL(match?.[2]||d.url);if(u.protocol==='https:'&&!u.username&&!u.password&&u.href.length<=2048)url=u.href}catch{}
 return {name:name||match?.[0]||'配套软件',setup,url,official:!!match,cmd:match?.[3]||'',host:url?new URL(url).hostname:''};
}
function softwareFor(item){
 const deps=Array.isArray(item.deps)?item.deps.filter(Boolean).map(softwareInfo):[];
 const hint=String(item.requirements||'');
 for(const [name,re,url] of softwareList){
  if((re.test(hint)||(name==='Git'&&(item.git||item.hasGit||item.localSource)))&&!deps.some(d=>d.url===url))deps.push(softwareInfo({name}));
 }
 return deps;
}
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
function environment(){
 const dirs=(process.env.PATH||'').split(path.delimiter);
 if(process.platform==='win32'){
  for(const base of [process.env.ProgramFiles,process.env.LOCALAPPDATA&&path.join(process.env.LOCALAPPDATA,'Programs')].filter(Boolean))dirs.push(path.join(base,'Git','cmd'),path.join(base,'GitHub CLI'));
 }else dirs.push('/opt/homebrew/bin','/usr/local/bin',path.join(os.homedir(),'.local/bin'));
 return {...process.env,PATH:[...new Set(dirs)].join(path.delimiter)};
}
function available(cmd){
 if(!cmd)return null;
 const suffix=process.platform==='win32'?['.exe','.cmd','.bat']:[''];
 return environment().PATH.split(path.delimiter).filter(path.isAbsolute).some(dir=>cmd.split('|').some(n=>suffix.some(ext=>{
  const file=path.join(dir,n+ext);
  if(/\\WindowsApps\\python3?\.exe$/i.test(file))return false;
  try{fs.accessSync(file,fs.constants.X_OK);return fs.statSync(file).isFile()}catch{return false}
 })));
}
function inspect(d){const info=softwareInfo(d);return {...info,found:available(info.cmd)}}
async function open(win,d){
 const {dialog,shell}=require('electron'),info=softwareInfo(d);
 if(!info.url)throw Error('没有有效的 HTTPS 下载地址。');
 if(!info.official){
  const answer=await dialog.showMessageBox(win,{type:'question',message:'打开创作者提供的链接？',detail:info.url,buttons:['取消','打开网页'],defaultId:0,cancelId:0});
  if(answer.response!==1)return;
 }
 await shell.openExternal(info.url);
}
async function beforeInstall(win,item){
 const {dialog}=require('electron');
 const deps=softwareFor(item).filter(d=>d.url&&available(d.cmd)!==true);
 if(!deps.length)return true;
 if(item.git){
  while(!available('git')){
   const {response}=await dialog.showMessageBox(win,{message:'从 GitHub 安装需要 Git',detail:'未检测到 Git。安装后重新检测，仍未识别时请重启易造助手。',buttons:['取消','打开 Git 官网','重新检测'],defaultId:1,cancelId:0});
   if(response===0)return false;
   if(response===1)await open(win,{name:'Git'});
  }
 }
 const optional=deps.filter(d=>available(d.cmd)!==true);
 if(!optional.length)return true;
 let page=0;
 for(;;){
  const slice=optional.slice(page,page+2);
  const buttons=['取消','继续安装',...slice.map(d=>'打开 '+d.name.slice(0,24))];
  if(optional.length>2)buttons.push('其他软件');
  const {response}=await dialog.showMessageBox(win,{type:'info',message:'需要补装配套软件吗？',detail:slice.map(d=>d.name+' · '+(available(d.cmd)===false?'未检测到命令':'请自行确认')+' · '+d.host+(d.setup?'\n'+d.setup:'')).join('\n')+'\n点击软件名打开浏览器。也可以继续安装工作台，稍后补齐依赖。',buttons,cancelId:0,defaultId:1});
  if(response===0)return false;
  if(response===1)return true;
  if(response-2===slice.length){page=page+2>=optional.length?0:page+2;continue}
  await open(win,slice[response-2]);
 }
}
module.exports={inspect,open,beforeInstall,environment,softwareInfo,softwareFor};