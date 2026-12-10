const fs=require('node:fs');
const path=require('node:path');
const {pipeline}=require('node:stream/promises');
const exec=require('node:util').promisify(require('node:child_process').execFile);
const core=require('./core.cjs');
async function run(program,args,cwd){
 const result=await exec(program,args,{cwd,windowsHide:true,timeout:240000,maxBuffer:32000000,env:{...require("./software.cjs").environment(),GIT_TERMINAL_PROMPT:'0'}});
 return result.stdout;
}
async function install(item,market,home){
 if(!/^[a-z0-9-]+$/.test(item.id))throw Error('无效的作品编号');
 const base=path.join(home,'installed');
 fs.mkdirSync(base,{recursive:true});
 const index=path.join(base,'index.json');
 const records=fs.existsSync(index)?core.read(index):[];
 const revision=item.git?.commit||item.sha;
 const previous=records.find(x=>x.id===item.id);
 if(previous?.revision===revision&&fs.existsSync(previous.file))return previous;
 const dir=fs.mkdtempSync(path.join(base,item.id+'-'));
 const files=path.join(dir,'app');
 fs.mkdirSync(files);
 const archive=path.join(dir,'payload');
 if(item.git){
  const {repo,commit}=item.git;
  if(!/^https:\/\/github\.com\/[\w-]+\/[\w.-]+$/.test(repo)||!/^[a-f0-9]{40}$/.test(commit))throw Error('仓库地址或版本无效');
  try{
   await run('git',['init','--bare','source'],dir);
   const git=args=>run('git',args,path.join(dir,'source'));
   await git(['fetch','--no-tags','--depth=1',repo,commit]);
   if((await git(['rev-parse','FETCH_HEAD'])).trim()!==commit)throw Error();
   await git(['archive','--format=tar','--output='+archive,commit]);
  }catch{throw Error('请检查 Git 安装、网络及当前 GitHub 账号的仓库访问权限。')}
 }else{
  if((process.platform==='win32'&&/^mac/i.test(item.os))||(process.platform==='darwin'&&/^win/i.test(item.os)))throw Error('请在作品支持的系统上安装。');
  const response=await fetch(market+'/download/'+item.id,{redirect:'error'});
  if(!response.ok)throw Error('请检查作品状态及订阅权限。');
  await pipeline(response.body,fs.createWriteStream(archive,{flags:'wx'}));
  if(core.fileHash(archive)!==revision)throw Error('版本校验失败，请刷新市集。');
 }
 const listing=await run('tar',['-tvf',archive],dir);
 if(listing.split(/\r?\n/).some(line=>line&&!/^[-d]/.test(line)))throw Error('发行内容包含链接或特殊文件。');
 const names=await run('tar',['-tf',archive],dir);
 if(names.split(/\r?\n/).some(n=>/^(\/|\\)|:|(^|[\\/])\.\.([\\/]|$)/.test(n)))throw Error('文件路径无效。');
 await run('tar',['-xf',archive,'-C',files],dir);
 fs.unlinkSync(archive);
 const manifest=path.join(files,'listing.json');
 const entry=fs.existsSync(manifest)?core.read(manifest).entry:'';
 const fallback=process.platform==='win32'?['Start.cmd','index.html']:['Start.command','index.html'];
 const file=path.resolve(files,entry||fallback.find(n=>fs.existsSync(path.join(files,n)))||'.');
 if(!file.startsWith(files+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())throw Error('缺少可用启动入口，请联系创作者检查项目清单。');
 const record={id:item.id,name:item.name,category:item.category,revision,file,dir:files};
 core.write(index,[record,...records.filter(x=>x.id!==item.id)]);
 return record;
}
function watch(win,market,home,dialog){
 let running=false;
 async function poll(){
  if(running||win.isDestroyed())return;
  running=true;
  try{
   const response=await fetch(market+'/api/install-pending',{signal:AbortSignal.timeout(1800)});
   if(!response.ok)return;
   const job=await response.json();
   if(!job.item)return;
   const post=(action,message)=>fetch(market+'/api/install-'+action,{method:'POST',headers:{origin:market,'x-market':job.token},body:JSON.stringify({key:job.key,message})});
   if(!(await post('claim')).ok)return;
   let message='已取消';
   try{
    const item=job.item;
    win.show();win.focus();
    const answer=await dialog.showMessageBox(win,{type:'question',message:'安装或更新「'+item.name+'」？',detail:[item.version,item.os,item.git?.repo,item.git?.commit,item.requirements,'请核对来源。新版单独保存，本地修改不会自动迁移。'].filter(Boolean).join('\n'),buttons:['取消','确认安装'],cancelId:0,defaultId:1});
    if(answer.response===1&&await require('./software.cjs').beforeInstall(win,item)){
     const record=await install(item,market,home);
     message='已安装，请在易造助手的「我的工作台」打开。';
     win.webContents.send('installed');
     await post('finish',message);
     await dialog.showMessageBox(win,{message,detail:record.dir});
     return;
    }
   }catch(e){message='安装失败 · '+e.message.slice(0,250);dialog.showErrorBox('易造助手',message)}
   await post('finish',message);
  }catch{}finally{running=false}
 }
 const timer=setInterval(poll,1800);
 win.once('closed',()=>clearInterval(timer));
 poll();
}
module.exports={install,watch};
