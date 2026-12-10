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
const recognize=require('./recognize.cjs');
function hints(){
 if(!current())return {};
 try{return recognize(current(),state.items,root)}catch{return {}}
}
function snapshot(){
 const compatibility=current()?targets.assess(current()):null;
 return {hints:hints(),canRemove:!!current()&&!submitted(current()),compatibility,nativeTarget:process.arch==="arm64"?"mac-arm64":"mac-x64",targets:compatibility?.options||[],packages:current()?pub.packages(current()):[],art:artwork(current()),items:state.items.map(x=>({id:x.id,name:x.form.name})),item:current()};
}
async function handle(op,b={}){
 if(op==='state')return snapshot();
 if(op==='recognize')return hints();
 if(op.startsWith('shelf'))return shelf.handle(win,op,b);
 if(busy)throw Error('正在处理，请稍候。');
 busy=true;
 try{
  const item=current();
  if(op==='import'){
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
  }else if(op==='removeDraft'){
   if(!item||item.id!==b.id||submitted(item))throw Error('只能删除当前未送审的发布项目。');
   const r=await dialog.showMessageBox(win,{type:'warning',message:'删除发布项目「'+item.form.name+'」？',detail:'从发布列表移除。未保存的修改将丢失。原工作台、发行副本和安装包都保留。',buttons:['取消','删除发布项目'],defaultId:0,cancelId:0});
   if(r.response!==1)return {canceled:true};
   (state.removedProjects??=[]).push(item);
   state.items=state.items.filter(x=>x.id!==item.id);state.active=state.items[0]?.id||'';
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
  else if(op==='submit'){
   const r=await dialog.showMessageBox(win,{type:'question',message:'将作品送到本机易造的待审核列表？',detail:item.form.name+' · '+(item.bundle?.form?.os||item.form.os)+'  ·  '+(Object.entries(pub.pricing(item.bundle?.form||item.form)).map(([k,c])=>({month:'月付',year:'年付',once:'买断'})[k]+' ¥'+c/100).join(' / ')||'免费')+'\n请确认已检查包内资料、运行情况和分发授权。只有本地管理员审核后才会在本地市集展示。',buttons:['取消','确认送审'],cancelId:0,defaultId:0});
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
  await win.loadFile(page);win.show();
 }).catch(e=>{dialog.showErrorBox('易造助手',e.message);app.exit(1)});
}

