const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {spawn,execFile}=require('node:child_process');
const exec=require('node:util').promisify(execFile);
const read=p=>JSON.parse(fs.readFileSync(p,'utf8').replace(/^\uFEFF/,''));
function write(p,value){
 const tmp=p+'.'+crypto.randomUUID()+'.tmp';
 fs.writeFileSync(tmp,JSON.stringify(value,null,2));fs.renameSync(tmp,p);
}
const privateName=/^(?:\.git|\.ssh|\.codex|\.gemini|\.claude|\.env(?:\..*)?|\.keys\.local\.json|auth\.json|credentials\.json|cookies.*|daily-data|inbox|study-browser|user data|logs|sessions|__pycache__|profile\.txt|brief\.txt|samples\.txt|.*\.(?:pem|key|pfx|log|lnk))$/i;
function inventory(dir){
 const files=[],excluded=[];
 function walk(sub){
  for(const ent of fs.readdirSync(path.join(dir,sub),{withFileTypes:true})){
   const file=path.join(sub,ent.name);
   if(ent.isSymbolicLink())throw Error('请先移除目录链接 '+file);
   if(privateName.test(ent.name)){excluded.push(file);continue}
   if(ent.isDirectory())walk(file);
   else if(ent.isFile())files.push(file);
  }
 }
 walk('');return {files,excluded};
}
function versionCopy(source,base){
 const root=fs.realpathSync(source);
 const relative=path.relative(root,base);
 if(relative!=='..'&&!relative.startsWith('..'+path.sep)&&!path.isAbsolute(relative))throw Error('请选择具体项目子目录，避免复制整个工作区');
 const {files,excluded}=inventory(root);
 if(!files.length)throw Error('目录内没有可用文件');
 const dest=fs.mkdtempSync(path.join(base,'work-'));
 for(const f of files){
  const target=path.join(dest,f);fs.mkdirSync(path.dirname(target),{recursive:true});
  fs.copyFileSync(path.join(root,f),target,fs.constants.COPYFILE_EXCL);
 }
 return {dir:dest,excluded};
}
function run(exe,args,cwd,{input='',env=process.env,onChild=()=>{},timeout=1800000}={}){
 return new Promise((resolve,reject)=>{
  const child=spawn(exe,args,{cwd,env,windowsHide:true,shell:false,stdio:['pipe','pipe','pipe']});
  onChild(child);let out='',err='',expired=false;
  const timer=setTimeout(()=>{expired=true;terminate(child)},timeout);
  child.stdout.setEncoding('utf8');child.stderr.setEncoding('utf8');
  child.stdout.on('data',s=>out=(out+s).slice(-16000));
  child.stderr.on('data',s=>err=(err+s).slice(-4000));
  child.stdin.on('error',()=>{});child.stdin.end(input);
  child.on('error',e=>{clearTimeout(timer);reject(e)});
  child.on('close',code=>{clearTimeout(timer);if(expired)return reject(Error('任务超时，副本已保留'));
   if(code!==0)return reject(Error((err||out||'任务中止').slice(-1200)));
   resolve(out.trim());
  });
 });
}
function terminate(child){
 if(child?.pid&&child.exitCode===null)execFile('taskkill.exe',['/PID',String(child.pid),'/T','/F'],{windowsHide:true},()=>{});
}
function fileHash(file){
 const digest=crypto.createHash('sha256'),buffer=Buffer.allocUnsafe(1024*1024);
 const fd=fs.openSync(file,'r');
 try{let n;while((n=fs.readSync(fd,buffer,0,buffer.length,null))>0)digest.update(buffer.subarray(0,n))}
 finally{fs.closeSync(fd)}
 return digest.digest('hex');
}
function fingerprint(dir){
 const map=new Map();
 for(const f of inventory(dir).files)map.set(f,fileHash(path.join(dir,f)));
 return map;
}
async function sendDraft(zip,meta,market='http://127.0.0.1:19846',resume={}){
 const {token,billingVersion,accessVersion}=await (await fetch(market+'/api/catalog')).json();
 if(accessVersion!==1)throw Error('请更新并重启易造市集以支持源码授权。');
 if(!token)throw Error('请先打开本地易造市集');
 if(Object.keys(meta.plans||{}).length&&billingVersion!==1)throw Error('当前市集不支持新定价。请更新并重启易造市集后再送审。');
 async function post(endpoint,body){
  const r=await fetch(market+'/api/'+endpoint,{method:'POST',headers:{origin:market,'x-market':token},body,redirect:'error'});
  const value=await r.json();if(!r.ok)throw Error(value.error||'提交失败');return value;
 }
 const id=resume.id||(await post('create',JSON.stringify(meta))).id;
 resume.created?.(id);
 await post(id+'/upload',await fs.openAsBlob(zip));
 await post(id+'/submit','{}');
 return id;
}
async function sendGitDraft(meta,git,market,id){
 const {token,gitPublishing,accessVersion}=await (await fetch(market+'/api/catalog')).json();
 if(!token||gitPublishing!==1||accessVersion!==1)throw Error('请启动新版易造市集。');
 const r=await fetch(market+'/api/git-submit',{method:'POST',headers:{origin:market,'x-market':token},redirect:'error',body:JSON.stringify({...meta,git,requestId:id})});
 const value=await r.json();
 if(!r.ok)throw Error(value.error||'送审失败');
 return value.id;
}
module.exports={sendGitDraft,fileHash,read,write,inventory,versionCopy,run,fingerprint,sendDraft};