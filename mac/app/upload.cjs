const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const exec=require('node:util').promisify(require('node:child_process').execFile);
const core=require('./core.cjs');
const github=require('./github.cjs');

const omit=/^(?:\.git|\.github|\.ssh|\.codex|\.claude|\.gemini|\.env(?:\..*)?|\.npmrc|\.pypirc|\.netrc|\.aws|\.config|\.venv|venv|node_modules|__pycache__|\.cache|local-cache|workspace|logs?|sessions?|cookies.*|credentials.*|auth\.json|\.keys.*|.*(?:secret|password|private.key|access.token).*|daily-data|inbox|user[-_ ]data|\.npm-cache|\.gnupg|\.kube|\.docker|.*\.(?:pfx|p8|kdbx|ovpn|ppk)|id_(?:rsa|ed25519|ecdsa)|profile\.txt|brief\.txt|samples\.txt|.*\.(?:pem|key|pfx|p12|lnk|log|db|sqlite3?|zip|dmg|exe|dll|safetensors|gguf))$/i;
const secret=/(?:-----BEGIN [A-Z ]*PRIVATE KEY-----|(?:gh[pousr]_|github_pat_|sk-)[\w-]{18,}|AKIA[A-Z0-9]{16}|https?:\/\/[^/\s]+:[^/\s]+@|(?:token|authorization|uuid|proxy[_-]?password|api[_-]?key|access[_-]?token|password|client[_-]?secret)["']?\s*[:=]\s*["'][^"'\s]{12,}["'])/i;
const validName=name=>/^[a-z0-9_][a-z0-9._-]{0,89}$/i.test(name)&&!name.endsWith('.git');
function suggest(dir){
 const name=path.basename(dir).replace(/[^a-z0-9_-]+/gi,'-').replace(/^-+|-+$/g,'').slice(0,80);
 return validName(name)?name:'workbench-'+crypto.createHash('sha256').update(dir).digest('hex').slice(0,8);
}
async function git(dir,args,env){
 try{
  return (await exec('git',['-c','core.autocrlf=false','-c','credential.helper=','-c','credential.helper=!gh auth git-credential',...args],{cwd:dir,env,windowsHide:true,maxBuffer:16000000,timeout:240000})).stdout;
 }catch(e){throw Error(e.code==='ENOENT'?'请安装 Git 后重新打开助手。':'Git 操作失败。请检查网络、写入权限和远端版本，再重新预览。')}
}
function copyFiles(src,dest,excluded,root=src){
 for(const entry of fs.readdirSync(src,{withFileTypes:true})){
  const file=path.join(src,entry.name);
  const relative=path.relative(root,file);
  const target=path.join(dest,entry.name);
  const runtime=entry.isDirectory()&&/^runtime$/i.test(entry.name)&&['electron.exe','Electron.app','resources/default_app.asar'].some(n=>fs.existsSync(path.join(file,n)));
  if(runtime||/\.asar$/i.test(entry.name)||entry.isSymbolicLink()||omit.test(entry.name)||/[\r\n]/.test(entry.name)){
   excluded.push(relative);continue;
  }
  if(entry.isDirectory()){
   fs.mkdirSync(target);copyFiles(file,target,excluded,root);continue;
  }
  if(!entry.isFile()||fs.statSync(file).size>50*1024*1024){excluded.push(relative);continue}
  const bytes=fs.readFileSync(file);
  if(secret.test(bytes.toString('utf8'))){excluded.push(relative);continue}
  fs.copyFileSync(file,target);
 }
}
function create(home,shared){
 const config=path.join(home,'github-uploads.json');
 const bindings=shared||(fs.existsSync(config)?core.read(config):[]);
 let selected=null,preview=null;
 async function discard(){
  const old=preview;preview=null;
  if(old)await github.clearTemporaryRepo(old.tmp).catch(()=>{});
 }
 function select(dir){
  const candidate=fs.realpathSync(dir);
  const relative=path.relative(candidate,fs.realpathSync(home));
  const archive=fs.statSync(candidate).isFile()&&/\.zip$/i.test(candidate);
  if((!archive&&!fs.statSync(candidate).isDirectory())||(!path.isAbsolute(relative)&&relative!=='..'&&!relative.startsWith('..'+path.sep)))throw Error('请选择具体工作台目录。');
  selected=candidate;
  const binding=bindings.find(b=>b.dir===selected);
  const suggested=archive?suggest(selected.replace(/\.zip$/i,'')):suggest(selected);
  return {dir:selected,archive,name:binding?.name||suggested,login:binding?.login};
 }
 async function prepare({login,name}){
  await discard();
  if(!selected||!validName(name))throw Error('仓库名请使用英文、数字、短横线或下划线。');
  const dir=selected,repo=login+'/'+name;
  const binding=bindings.find(b=>b.dir===dir&&b.login===login&&b.name===name);
  const env=await github.auth(login);
  const user=JSON.parse(await github.gh(['api','user','--jq','{login,id}'],env));
  if(user.login.toLowerCase()!==login.toLowerCase())throw Error('请重新选择 GitHub 账号。');
  const tmp=fs.mkdtempSync(path.join(home,'upload-'));
  try{
   await git(tmp,['init','-b','main'],env);
   const excluded=[];
   const archive=fs.statSync(dir).isFile();
   const modes=archive?await require('./tools/source.cjs')(dir,tmp,excluded,omit,secret):new Set();
   if(!archive)copyFiles(dir,tmp,excluded);
   const url='https://github.com/'+repo+'.git';
   if(binding){
    await checkPrivate(repo,env,binding.repoId);
    if(binding.commit){
     await git(tmp,['fetch','--depth=1',url,'refs/heads/main'],env);
     const head=(await git(tmp,['rev-parse','FETCH_HEAD'],env)).trim();
     if(head!==binding.commit)throw Error('GitHub 已有其他更新，请先核对远端改动。');
     await git(tmp,['reset','--mixed',head],env);
    }
   }
   const ignored=(await git(tmp,['ls-files','--others','--ignored','--exclude-standard','--directory','-z'],env)).split('\0').filter(Boolean);
   excluded.push(...ignored);
   await git(tmp,['add','-A','--','.'],env);
   const ignoredTracked=(await git(tmp,['ls-files','-ci','--exclude-standard','-z'],env)).split('\0').filter(Boolean);
   if(ignoredTracked.length){
    await git(tmp,['--literal-pathspecs','rm','--cached','-f','--',...ignoredTracked],env);
    excluded.push(...ignoredTracked);
   }
   const files=(await git(tmp,['ls-files','-z'],env)).split('\0').filter(Boolean);
   if(archive&&!files.some(f=>/\.(?:[cm]?js|jsx|tsx?|py|cs|swift|html?|vue|rs|go|java|kt|rb|php|cpp|sh|command)$/i.test(f)))throw Error('包内没有找到可编辑代码，请选择源码包。');
   const executable=files.filter(f=>modes.has(f)||/\.(command|sh)$/i.test(f));
   for(let i=0;i<executable.length;i+=40)await git(tmp,['--literal-pathspecs','update-index','--chmod=+x','--',...executable.slice(i,i+40)],env);
   if(!files.length)throw Error('目录中没有可上传的源码。请检查项目根目录及忽略规则。');
   const changes=(await git(tmp,['-c','core.quotePath=false','diff','--cached','--name-status','--no-renames'],env)).trim();
   if(!changes)throw Error('当前目录与上次上传的版本一致。');
   preview={tmp,dir,login,name,repo,url,user,binding,key:crypto.randomUUID(),changes};
   const external=files.filter(f=>/\.[cm]?js$/i.test(f)&&fs.statSync(path.join(tmp,f)).size<2000000&&/(?:join|resolve)\(\s*__dirname\s*,\s*['"]\.\.['"]/.test(fs.readFileSync(path.join(tmp,f),'utf8'))&&!f.includes('/'));
   const warning=external.length?'检测到 '+external.slice(0,3).join('、')+' 可能引用上级目录。目录外文件不会上传，请核对依赖是否齐全。':'';
   return {key:preview.key,repo,files,excluded,changes,warning,update:!!binding};
  }catch(e){await github.clearTemporaryRepo(tmp).catch(()=>{});throw e}
 }
 async function checkPrivate(repo,env,id){
  const info=JSON.parse(await github.gh(['api','repos/'+repo,'--jq','{id,private,full_name}'],env));
  if(!info.private||info.id!==id||info.full_name.toLowerCase()!==repo.toLowerCase())throw Error('仓库身份或私有状态已变化，已停止上传。');
  return info;
 }
 async function push(key){
  const p=preview;
  if(!p||key!==p.key)throw Error('请重新预览上传内容。');
  const env=await github.auth(p.login);
  const email=p.user.id+'+'+p.login+'@users.noreply.github.com';
  await git(p.tmp,['-c','user.name='+p.login,'-c','user.email='+email,'commit','--no-gpg-sign','-m','Update workbench from EZao'],env);
  const commit=(await git(p.tmp,['rev-parse','HEAD'],env)).trim();
  let binding=p.binding;
  if(!binding){
   let created;
   try{created=JSON.parse(await github.gh(['api','--method','POST','user/repos','-f','name='+p.name,'-F','private=true','--jq','{id,private}'],env))}
   catch{throw Error('创建私有仓库失败。请检查同名仓库、网络及账号创建权限。已有仓库可以粘贴链接导入。')}
   if(!created.private)throw Error('未确认仓库为私有，已停止上传。');
   binding={dir:p.dir,login:p.login,name:p.name,repoId:created.id};
   bindings.unshift(binding);core.write(config,bindings);
  }
  await checkPrivate(p.repo,env,binding.repoId);
  await git(p.tmp,['push',p.url,'HEAD:refs/heads/main'],env);
  binding.commit=commit;core.write(config,bindings);
  const head=await git(p.tmp,['ls-remote',p.url,'refs/heads/main'],env);
  if(head.split(/\s+/)[0]!==commit)throw Error('远端提交尚未核对，请打开仓库确认。');
  await discard();
  return {repo:p.repo,commit,branch:'main',login:p.login};
 }
 return {fork(){const child=create(home,bindings);child.select(selected);return child},select,prepare,push,discard,bindings:()=>bindings.map(({dir,name,login})=>({dir,name,login}))};
}
module.exports=create;
