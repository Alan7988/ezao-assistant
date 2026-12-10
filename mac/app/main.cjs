const {app,BrowserWindow,ipcMain,dialog,shell,clipboard}=require('electron');
const fs=require('fs'),path=require('path'),{pathToFileURL}=require('url');
const core=require('./core.cjs'),pub=require('./publisher.cjs');
const root=path.join(app.getPath('appData'),'EZao','Publisher'),home=path.join(root,'workspace'),cache=path.join(root,'local-cache');
for(const dir of [home,cache])fs.mkdirSync(dir,{recursive:true});
for(const key of ['userData','sessionData','temp'])app.setPath(key,cache);
app.setAppLogsPath(path.join(cache,'logs'));
const db=path.join(home,'library.json'),market='http://127.0.0.1:19846';
const state=fs.existsSync(db)?core.read(db):{items:[],active:''};
// Restore the selected package reference after JSON deserialization.
for(const item of state.items){
 if(item.bundle && item.bundles) item.bundle=item.bundles.find(b=>b.zip===item.bundle.zip)||item.bundle;
}
const submitted=x=>!!(x.wasSubmitted||x.bundle?.submitted||x.bundles?.some(b=>b.submitted));
for(const x of state.items)if(submitted(x))x.wasSubmitted=true;
const save=()=>core.write(db,state);
const current=()=>state.items.find(x=>x.id===state.active);
const page=path.join(__dirname,'index.html');
let win,busy=false;
const shelf=require('./shelf.cjs')(home,root);
function artwork(item){
 if(!item)return '';
 for(const rel of ['icon.png','logo.png','assets/icon.png','resources/app/icon.png','resources/app/studio/yilan-mark.png']){
  try{
   const file=fs.realpathSync(path.join(item.dir,rel)),relative=path.relative(fs.realpathSync(item.dir),file);
   if(relative.startsWith('..')||path.isAbsolute(relative))continue;
   const st=fs.statSync(file);if(!st.isFile()||st.size>1048576)continue;
   const buf=fs.readFileSync(file);
   if(buf.length>24&&buf.subarray(0,8).toString('hex')==='89504e470d0a1a0a'&&Math.max(buf.readUInt32BE(16),buf.readUInt32BE(20))<=2048)return 'data:image/png;base64,'+buf.toString('base64');
  }catch{}
 }
 return '';
}
const targets=require('./targets.cjs');
const gitSource=require('./git-source.cjs');
const recognize=require('./recognize.cjs');
function hints(){
 if(!current())return {};
 try{return recognize(current(),state.items,root)}catch{return {}}
}
function snapshot(){
 const compatibility=current()?targets.assess(current()):null;
 return {hints:hints(),canRemove:!!current()&&!submitted(current()),compatibility,nativeTarget:process.arch==="arm64"?"mac-arm64":"mac-x64",targets:compatibility?.options||[],packages:current()?pub.packages(current()):[],art:artwork(current()),items:state.items.map(x=>({id:x.id,name:x.form.name})),item:current()};
}
const uploads=require('./upload.cjs')(home);
const batches=new Map();
async function handle(op,b={}){
 const github=require('./github.cjs');
 if(op==='checkSoftware')return require('./software.cjs').inspect(b);
 if(op==='openSoftware')return require('./software.cjs').open(win,b);
 if(op==='ghAccounts')return github.accounts();
 if(op==='ghRepos')return github.repos(b.login);
 if(op==='ghVersions')return github.versions(b.login,b.repo);
 if(op==='ghLogin')return github.login(shell);
 if(op==='ghStatus')return github.status();
 if(op==='state')return snapshot();
 if(op==='recognize')return hints();
 if(op.startsWith('shelf'))return shelf.handle(win,op,b);
 if(busy)throw Error('正在处理，请稍候。');
 busy=true;
 try{
  const item=current();
  if(op==='uploadBindings')return uploads.bindings();
  if(op==='uploadDiscard'){
   const sessions=[uploads,...batches.values()];batches.clear();
   return Promise.all(sessions.map(x=>x.discard()));
  }
  if(op==='batchPreview'){
   const session=uploads.fork(),review=await session.prepare(b);
   batches.set(review.key,session);return review;
  }
  if(op==='batchPush'){
   const session=batches.get(b.key);
   if(!session)throw Error('请重新检查所选工作台。');
   batches.delete(b.key);
   try{return await session.push(b.key)}finally{await session.discard()}
  }
  if(op==='uploadPreview')return uploads.prepare(b);
  if(op==='uploadPush')return uploads.push(b.key);
  if(op==='uploadSelect'){
   if(b.chooseZip){
    const r=await dialog.showOpenDialog(win,{title:'选择含源码的工作台 ZIP',properties:['openFile'],filters:[{name:'ZIP',extensions:['zip']}]});
    return r.canceled?null:uploads.select(r.filePaths[0]);
   }
   if(b.fromShelf){
    const entry=shelf.entry(b.id);
    if(entry?.archive){
     if(!/\.zip$/i.test(entry.file))throw Error('DMG 和 PKG 是安装器，请另选含源码的 ZIP 或项目目录。');
     return uploads.select(entry.file);
    }
    if(entry&&/\.app$/i.test(entry.file))throw Error('请选择这个 Mac 应用对应的源码目录或 ZIP。');
    let dir=shelf.directory(b.id);
    if(!dir)throw Error('工作台列表已变化，请重新选择。');
    dir=fs.realpathSync(dir);
    const parent=path.dirname(dir);
    const has=(base,n)=>fs.existsSync(path.join(base,n));
    if(/^(desktop|bin|dist|build)$/i.test(path.basename(dir))&&
       ['src','package.json','pyproject.toml','listing.json','Cargo.toml'].some(n=>has(parent,n)))dir=parent;
    const os=require('node:os');
    if([path.parse(dir).root,os.homedir(),...['desktop','documents','downloads','appData','userData'].map(k=>app.getPath(k))].some(x=>!path.relative(dir,x))||
       !fs.readdirSync(dir).some(n=>/^(src|app|engine|resources|scripts|frontend|backend|\.git)$|\.(html?|[cm]?js|tsx?|jsx|py|cs|go|rs|vue|swift|java|svelte|php|rb|ps1)$/i.test(n)))
      throw Error('无法确定源码位置，请用「另选源码目录」指定项目文件夹。');
    const result=uploads.select(dir);
    if(!result.login&&/^(app|src|bin|desktop|dist|build|resources)$/i.test(result.name)){
     const project=path.basename(path.dirname(dir));
     result.name=/^[a-z0-9_][a-z0-9_-]{0,70}$/i.test(project)?project+'-workbench':'workbench-'+require('node:crypto').createHash('sha256').update(dir).digest('hex').slice(0,8);
    }
    if(entry?.sourceOnly&&!result.login){
     let slug='';
     try{const pkg=core.read(path.join(dir,'package.json'));slug=pkg.name||''}catch{}
     if(!/^[a-z0-9_-]{2,70}$/i.test(slug))slug=/^(Native|app|src)$/i.test(path.basename(dir))?path.basename(path.dirname(path.dirname(dir))):result.name;
     if(/^[a-z0-9_-]{2,70}$/i.test(slug))result.name=slug.replace(/-(mac|windows)$/i,'')+'-'+entry.mode.toLowerCase();
    }
    return result;
   }
   if(Number.isInteger(b.index)){
    const binding=uploads.bindings()[b.index];
    if(!binding)throw Error('请重新选择工作台。');
    return uploads.select(binding.dir);
   }
   const r=await dialog.showOpenDialog(win,{title:'选择要上传的工作台源码目录',defaultPath:shelf.directory(b.id),properties:['openDirectory']});
   return r.canceled?null:uploads.select(r.filePaths[0]);
  }
  if(op==='gitImport'&&b.remote){
   const next=await github.load(b,home,pub.openProject);
   state.items.unshift(next);
   state.active=next.id;
  }else if(op==='gitImport'){
   const suggested=shelf.directory(b.id);
   const r=await dialog.showOpenDialog(win,{title:'选择已有 GitHub 仓库的本地目录',defaultPath:suggested,properties:['openDirectory']});
   if(r.canceled)return {canceled:true};
   const next=await gitSource.snapshot(r.filePaths[0],home,pub.openProject,async source=>{
    const result=await dialog.showMessageBox(win,{type:'question',message:'检测此 GitHub 版本？',detail:source.repo+'\n'+source.branch+' · '+source.commit,buttons:['取消','检测此版本'],cancelId:0,defaultId:1});
    return result.response===1;
   });
   if(!next)return {canceled:true};
   state.items.unshift(next);state.active=next.id;
  }else if(op==='import'){
   let src=shelf.directory(b.id);
   if(src){
    const choice=await dialog.showMessageBox(win,{type:'question',message:'从这个目录准备发布？',detail:src+'\n请确认包含完整项目。助手只创建副本并检测，不会自动送审。',buttons:['用此目录','换一个目录','取消'],cancelId:2,defaultId:0});
    if(choice.response===2)return {canceled:true};
    if(choice.response===1)src=null;
   }
   if(!src){
    const r=await dialog.showOpenDialog(win,{title:'选择完整项目目录',defaultPath:shelf.directory(b.id),properties:['openDirectory']});
    if(r.canceled)return {canceled:true};
    src=r.filePaths[0];
   }
   const next=await pub.openProject(src,home);state.items.unshift(next);state.active=next.id;
  }else if(op==='removeDraft'||op==='sidebarRemove'){
   const target=state.items.find(project=>project.id===b.id);
   if(!target)throw Error('该发布项目已移除。');
   const sent=submitted(target)||!!target.gitSubmitted;
   if(op==='removeDraft'&&(target!==item||sent))throw Error('请选择当前未送审的发布项目。');
   const details=['仅从本机发布列表移除。工作台、发行副本、安装包和 GitHub 仓库均保留。'];
   if(sent)details.push('市集上的作品、订阅和审核记录仍然保留。');
   if(target===item)details.push('该项目尚未保存的表单修改会丢失。');
   const result=await dialog.showMessageBox(win,{
    type:'warning',message:'从侧边栏删除「'+target.form.name+'」？',
    detail:details.join('\n'),buttons:['取消','从列表删除'],defaultId:0,cancelId:0
   });
   if(result.response!==1)return {canceled:true};
   (state.removedProjects??=[]).push(target);
   state.items=state.items.filter(project=>project.id!==target.id);
   if(state.active===target.id)state.active=state.items[0]?.id||'';
  }else if(op==='select'){
   if(state.items.some(x=>x.id===b.id))state.active=b.id;
  }else if(op==='market')await shell.openExternal(market+'/#studio');
  else if(!item)throw Error('请先选择工作台。');
  else if(op==='folder'){const e=await shell.openPath(item.dir);if(e)throw Error(e)}
  else if(op==='choosePackage'){
   const selected=pub.packages(item).find(pkg=>pkg.sha===b.id);
   if(!selected)throw Error('请重新检查发行包。');
   item.bundle=selected;
  }
  else if(op==='zip')shell.showItemInFolder(item.bundle.zip);
  else if(op==='macBrief')clipboard.writeText(targets.macBrief(item));
  else if(op==='copy')clipboard.writeText(pub.brief(item));
  else if(op==='scan')await pub.scan(item);
  else if(op==='save'){pub.update(item,b);await pub.scan(item)}
  else if(op==='build'){pub.update(item,b);await pub.build(item,home,b.targets)}
  else if(op==='gitSubmit'){
   if(!item.gitSource||item.gitSubmitted)throw Error('请先选择未送审的 GitHub 版本。');
   if(item.excluded.length)throw Error('提交中包含被排除的文件。请核对仓库、推送清理后的版本并重新导入。');
   if(!item.gitChecked||item.gitChecked.fingerprint!==gitSource.fingerprint(item.dir))throw Error('检测副本的文件有改动。请把修复提交到仓库并重新导入。');
   if(item.gitChecked.blockers||item.report.blockers)throw Error('请在 Git 仓库修复阻塞项，推送新提交后重新导入。');
   const meta=pub.product(item.form);
   if(meta.access==='closed')throw Error('闭源作品请提交检查过的成品包，不能直接交付源码仓库。');
   if(meta.access==='open'&&Object.keys(meta.plans).length)throw Error('公开仓库的源码入口免费。收费成品可单独打包送审。');
   meta.visibility=await github.verifyAccess(item.gitSource.repo,meta.access,item.gitLogin);
   const r=await dialog.showMessageBox(win,{type:'question',message:'将此 GitHub 版本提交本地审核？',detail:(meta.access==='paid'?'买家取得本机权益后可见仓库入口。你仍需在 GitHub 邀请买家并管理到期权限。':'上架后所有人可见仓库链接。请确认仓库包含所声明的开源许可证。')+'\n'+meta.terms+'\n'+item.gitSource.repo,buttons:['取消','提交审核'],cancelId:0,defaultId:0});
   if(r.response!==1)return {canceled:true};
   item.gitSubmitted=await core.sendGitDraft(meta,item.gitSource,market,item.id);
   item.wasSubmitted=true;
  }
  else if(op==='submit'){
   const r=await dialog.showMessageBox(win,{type:'question',message:'将作品送到本机易造的待审核列表？',detail:(item.form.access==='closed'?'闭源交付前请确认发行包不含需要保密的源码。选择闭源不会移除文件。\n':'')+item.form.name+' · '+(item.bundle?.form?.os||item.form.os)+'  ·  '+(Object.entries(pub.pricing(item.bundle?.form||item.form)).map(([k,c])=>({month:'月付',year:'年付',once:'买断'})[k]+' ¥'+c/100).join(' / ')||'免费')+'\n请确认已检查包内资料、运行情况和分发授权。只有本地管理员审核后才会在本地市集展示。',buttons:['取消','确认送审'],cancelId:0,defaultId:0});
   if(r.response===1){await pub.submit(item,market,save);item.wasSubmitted=true}
  }
  return snapshot();
 }finally{busy=false;save()}
}
app.on('window-all-closed',()=>app.quit());
if(!app.requestSingleInstanceLock())app.quit();
else{
 app.on('second-instance',()=>{if(win&&!win.isDestroyed()){win.restore();win.show();win.focus()}});
 app.whenReady().then(async()=>{
  win=new BrowserWindow({width:1210,height:875,minWidth:870,minHeight:640,icon:path.join(__dirname,'EZao.ico'),show:false,webPreferences:{preload:path.join(__dirname,'preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false}});
  app.setName('易造助手');
  win.webContents.on('will-prevent-unload',e=>{
   const choice=dialog.showMessageBoxSync(win,{type:'warning',message:'作品资料还没有保存，确定放弃修改？',buttons:['继续编辑','放弃修改'],defaultId:0,cancelId:0});
   if(choice===1)e.preventDefault();
  });
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  win.webContents.on('will-navigate',e=>e.preventDefault());
  win.on('close',e=>{if(busy)e.preventDefault()});
  ipcMain.handle('publish',(e,op,b)=>{
   if(e.sender!==win.webContents||e.senderFrame.url!==pathToFileURL(page).href)throw Error('来源无效');
   return handle(op,b);
  });
  await win.loadFile(page);win.show();require('./install.cjs').watch(win,market,home,dialog);
 }).catch(e=>{dialog.showErrorBox('易造助手',e.message);app.exit(1)});
}

