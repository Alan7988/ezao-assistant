const fs=require('node:fs');
const path=require('node:path');
const {spawn,execFile}=require('node:child_process');
const exec=require('node:util').promisify(execFile);
const source=require('./git-source.cjs');
const env={...require("./software.cjs").environment(),GH_HOST:'github.com',GH_PROMPT_DISABLED:'1',GIT_TERMINAL_PROMPT:'0'};
if(process.platform==='darwin')env.PATH+=':/opt/homebrew/bin:/usr/local/bin';
if(process.platform==='win32')env.PATH+=';C:\\Program Files\\GitHub CLI;C:\\Program Files\\Git\\cmd';
const options={env,windowsHide:true,timeout:90000,maxBuffer:16000000};
async function gh(args,environment=env){
 try{return (await exec('gh',args,{...options,env:environment})).stdout.trim()}
 catch(e){throw Error(e.code==='ENOENT'?'请先安装 GitHub CLI，再重新打开助手。':'GitHub 请求失败，请检查账号授权、网络或仓库权限。')}
}
async function auth(login){
 if(!/^[a-z0-9-]+$/i.test(login))throw Error('请选择 GitHub 账号');
 const token=await gh(['auth','token','-h','github.com','-u',login]);
 return {...env,GH_TOKEN:token};
}
async function accounts(){
 try{
  const data=await gh(['auth','status','--json','hosts','--jq','[.hosts["github.com"][] | {login,active}]']);
  return JSON.parse(data).sort((a,b)=>Number(b.active)-Number(a.active));
 }catch(e){if(e.message.includes('CLI'))throw e;return []}
}
function valid(repo){
 if(!/^[a-z0-9-]+\/[\w.-]+$/i.test(repo)||/\/\.{1,2}$/.test(repo))throw Error('仓库名称无效');
 return repo;
}
async function api(login,url,filter){
 const out=await gh(['api','--paginate',url,'--jq',filter],await auth(login));
 return out?out.split(/\r?\n/).map(row=>JSON.parse(row)):[];
}
async function repos(login){
 return api(login,'user/repos?per_page=100&sort=pushed','.[] | {name:.full_name,private,branch:.default_branch}');
}
async function versions(login,repo){
 const prefix='repos/'+valid(repo)+'/';
 const [branches,tags]=await Promise.all(['branches','tags'].map(type=>api(login,prefix+type+'?per_page=100','.[] | {name,commit:.commit.sha}')));
 return [...branches.map(v=>({...v,type:'分支'})),...tags.map(v=>({...v,type:'标签'}))];
}
async function clearTemporaryRepo(tmp){
 if(process.platform==='win32'){
  const writable=dir=>{
   for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
    const file=path.join(dir,entry.name);
    if(entry.isDirectory())writable(file);
    else if(entry.isFile())fs.chmodSync(file,0o600);
   }
  };
  writable(tmp);
 }
 await fs.promises.rm(tmp,{recursive:true,force:true,maxRetries:3,retryDelay:150});
}
async function load(data,home,openProject){
 const repo='https://github.com/'+valid(data.repo);
 const {commit,branch}=data;
 if(!/^[a-f0-9]{40}$/.test(commit)||!branch)throw Error('请重新选择版本');
 const refs=await versions(data.login,data.repo);
 if(!refs.some(v=>v.commit===commit&&v.name===branch))throw Error('远端版本已变化，请刷新后重新选择。');
 const tmp=fs.mkdtempSync(path.join(home,'github-'));
 try{
  const environment=await auth(data.login);
  try{
   await exec('git',['init','--bare',tmp],options);
   await exec('git',['-C',tmp,'-c','credential.helper=','-c','credential.helper=!gh auth git-credential','fetch','--depth=1','--no-tags',repo,commit],{...options,env:environment,timeout:240000});
  }catch{throw Error('拉取失败，请检查 Git 安装、网络和所选账号的读取权限。')}
  const item=await source.exportCommit(tmp,home,openProject,{repo,commit,branch});
   item.gitLogin=data.login;return item;
 }finally{
  try{await clearTemporaryRepo(tmp)}
  catch{console.warn('临时仓库清理失败',path.basename(tmp))}
 }
}
let loginState={};
function login(shell){
 if(loginState.pending)return loginState;
 loginState={pending:true,message:'正在请求 GitHub 授权…'};
 const child=spawn('gh',['auth','login','--hostname','github.com','--git-protocol','https','--web','--skip-ssh-key'],{env:{...env,GH_PROMPT_DISABLED:'',GH_BROWSER:process.platform==='win32'?'explorer.exe':'open'},windowsHide:true,timeout:600000});
 let output='';
 const read=chunk=>{
  output=(output+chunk).slice(-3000);
  const code=output.match(/\b[A-Z0-9]{4}-[A-Z0-9]{4}\b/);
  if(code&&!loginState.code){
   loginState.code=code[0];loginState.message='请在 GitHub 页面输入此设备码并授权';
   shell.openExternal('https://github.com/login/device').catch(()=>{});
  }
 };
 child.stdout.on('data',read);child.stderr.on('data',read);
 child.stdin.on('error',()=>{});child.stdin.end('\n');
 child.on('error',()=>{loginState={message:'请安装 GitHub CLI 后重试。'}});
 child.on('close',code=>{loginState={success:code===0,message:code===0?'已登录':'登录未完成。可在终端运行 gh auth login 后刷新。'}});
 return loginState;
}
async function verifyAccess(url,access,login){
 const repo=valid(url.replace(/^https:\/\/github\.com\//,''));
 const accountsList=login?[{login}]:await accounts();
 for(const account of accountsList){
  let info;
  try{info=JSON.parse(await gh(['api','repos/'+repo,'--jq','{full_name,visibility,permissions}'],await auth(account.login)))}catch{continue}
  if(info.full_name.toLowerCase()!==repo.toLowerCase())continue;
  if(access==='paid'&&info.visibility!=='private')throw Error('付费源码必须使用私有仓库。请核对仓库权限，或改用成品包交付。');
  if(access==='open'&&info.visibility!=='public')throw Error('开源入口需要公开仓库。助手不会自动公开你的代码。');
  if(access==='paid'&&!info.permissions?.admin)throw Error('请使用能管理私有仓库访问权限的账号送审。');
  return info.visibility;
 }
 throw Error('无法确认仓库权限，请登录对应 GitHub 账号后重试。');
}
module.exports={verifyAccess,auth,gh,clearTemporaryRepo,accounts,repos,versions,load,login,status:()=>loginState};
