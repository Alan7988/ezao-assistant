const fs=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {app,shell,dialog}=require('electron');
const core=require('./core.cjs');

function createShelf(home,root){
 const config=path.join(home,'shelf.json');
 const settings=fs.existsSync(config)?core.read(config):{roots:[],hidden:[]};
 const entries=new Map();
 const desktop=app.getPath('desktop');
 const defaults=[path.join(path.dirname(root),'工作台'),path.join(desktop,'我的工作台')];
 if(process.platform==='win32'){
   try{defaults.push(shell.readShortcutLink(path.join(desktop,'我的工作台.lnk')).target)}catch{}
 }
 const isDir=p=>{try{return fs.statSync(p).isDirectory()}catch{return false}};
 const normalize=name=>name.replace(/\s*(?:[·|_-]\s*)?(?:[（(]?(?:桌面版|网页版|浏览器版|Desktop|Web)[）)]?)$/i,'').trim();
 function versionName(label){
   return normalize(label).replace(/[\s·_-]+(?:mac(?:os)?|windows|win|apple[- ]silicon|intel|arm64|x64)(?:版|[\s._-].*)?$/i,'').replace(/[-_ ]v?\d+(?:\.\d+)+(?:[-.]\w+)*$/i,'').trim();
 }
 function packagePlatform(file){
   const n=path.basename(file);
   if(/\.(dmg|pkg)$/i.test(n)||/(?:^|[^a-z])(?:mac(?:os)?|apple[- ]silicon|darwin)(?![a-z])/i.test(n))return 'Mac';
   if(/(?:^|[^a-z])win(?:dows|32|64)?(?![a-z])/i.test(n))return 'Windows';
   return '';
 }
 function identity(label){
   label=versionName(label)||label;
   if(/^一岚映像(?:\s|$|（)/.test(label))return '一岚映像';
   if(/^镜序(?:\s|$|（)/.test(label))return '镜序';
   return normalize(label)||label;
 }
 // Platform destinations already have their own navigation outside the shelf.
 function platformName(label){
   const compact=normalize(label).replace(/[\s·|._—–-]/g,'');
   return /^(?:(?:易造|ezao){1,2}(?:(?:自动化)?工作台)?市集|工作台市集|(?:(?:易造|ezao){1,2})?创作者中心)$/i.test(compact);
 }
 function marketPage(file){
   let fd;
   try{
     if(!fs.lstatSync(file).isFile())return false;
     fd=fs.openSync(file,'r');
     const buf=Buffer.alloc(8192);
     const title=buf.toString('utf8',0,fs.readSync(fd,buf,0,buf.length,0)).match(/<title[^>]*>([^<]+)<\/title>/i)?.[1];
     return !!title&&/易造|ezao/i.test(title)&&platformName(title);
   }catch{return false}finally{if(fd!==undefined)fs.closeSync(fd)}
 }
 async function scan(){
   entries.clear();
   const pending=[],groups=new Map(),seen=new Set(),warnings=[];
   const roots=[...new Set([...defaults.filter(isDir),...settings.roots].map(p=>path.resolve(p)))];
   function add(label,file,dir,category,mode,icon,exists=true,linked=false){
     if(platformName(label)||/^(?:ezao[-_. ](?:assistant|helper|publisher|web)|易造(?:发布)?助手)(?:[-_. ]|$)/i.test(label))return;
     const name=identity(label);
     if(/^(易造(?:发布)?助手|工作台发布助手|工作台上架检测器|EZaoPublisher)$/i.test(name))return;
     const key=name.toLowerCase();
     if(!groups.has(key))groups.set(key,{name,category,launchers:[],icon:'',key});
     const group=groups.get(key);
     if(group.launchers.some(l=>l.file===file))return;
     const id=randomUUID();
     const unsupported=process.platform==='darwin'?/\.(exe|cmd|bat|lnk)$/i.test(file):/\.(app|command)$/i.test(file);
     const archive=/\.(zip|dmg|pkg)$/i.test(file);
     const platform=mode==='网页版'?mode:archive?mode:/\.(app|command|sh)$/i.test(file)?'Mac':/\.(exe|lnk|bat|cmd|ps1)$/i.test(file)?'Windows':mode;
     const reveal=unsupported||archive;
     const entry={id,file,dir,mode:platform,exists,icon,unsupported,reveal,archive,linked,filename:path.basename(file),privatePack:/(?:private|私人)/i.test(file)};
     entries.set(id,entry);
     group.launchers.push(entry);
   }
   function shortcut(file,category){
     try{
       const link=shell.readShortcutLink(file);
       const label=path.basename(file,'.lnk');
       const script=link.args?.match(/"([^"]+\.(?:ps1|vbs|cmd|cjs|mjs|js|py))"/i)?.[1];
       const src=script||link.target;
       if(path.basename(src).toLowerCase()==='start-check.cmd'&&path.basename(path.dirname(src)).toLowerCase()==='listing-check')return;
       if(!src||!path.isAbsolute(src)||src.startsWith('\\\\')||isDir(src))return;
       if(platformName(label)||/127\.0\.0\.1:19846(?:[/?#]|$)/.test(link.args||''))return;
       if(/\.html?$/i.test(src)&&marketPage(src))return;
       if(/^(start|launch)(\.|$)/i.test(path.basename(src))&&marketPage(path.join(path.dirname(src),'public','index.html')))return;
       const web=/网页|浏览器|Open-Director|Launch-Studio|[\\/]Start\.ps1|\.html?$/i.test(label+' '+src);
       const mode=web?'网页版':/桌面|\.exe$/i.test(label+' '+link.target)?'桌面版':'打开';
       add(label,file,path.dirname(src),category,mode,link.icon,fs.existsSync(src));
     }catch{warnings.push('无法读取 '+path.basename(file))}
   }
   function walk(dir,depth,category){
     if(seen.has(dir)||depth>4)return;
     if(seen.size>=600){if(!warnings.includes('扫描范围较大，请选择更具体的目录'))warnings.push('扫描范围较大，请选择更具体的目录');return}
     seen.add(dir);
     let files;
     try{files=fs.readdirSync(dir,{withFileTypes:true}).filter(f=>!f.isSymbolicLink())}
     catch{warnings.push('无法读取 '+dir);return}
     if(files.some(f=>f.name==='index.html')&&marketPage(path.join(dir,'index.html')))return;
     if(files.some(f=>f.name==='server.mjs')&&marketPage(path.join(dir,'public','index.html')))return;
     const manifest=path.join(dir,'listing.json');
     let listing={};
     try{if(fs.statSync(manifest).size<1048576)listing=core.read(manifest)||{}}catch{}
     const label=typeof listing.name==='string'&&listing.name.trim()?listing.name.trim():path.basename(dir);
     const project=/^(mac(os)?|win(dows)?|web)$/i.test(label)?path.basename(path.dirname(dir)):label;
     const candidates=files.filter(f=>f.isFile()&&/^(?:start|desktop|launch|install|启动[^\\/]*|index)\.(cmd|bat|command|html?|exe)$/i.test(f.name));
     if(typeof listing.entry==='string'&&listing.entry){
       const file=path.resolve(dir,listing.entry);
       if(file.startsWith(dir+path.sep)&&!candidates.some(f=>path.join(dir,f.name)===file))
         add(project,file,dir,category,/\.html?$/i.test(file)?'网页版':'项目入口','',fs.existsSync(file));
     }
     for(const f of candidates){
       const file=path.join(dir,f.name);
       add(project,file,dir,category,/desktop|桌面/i.test(f.name)?'桌面版':/\.html?$|网页|浏览器/i.test(f.name)?'网页版':'打开','');
     }
     for(const f of files){
       const file=path.join(dir,f.name);
       if(f.isFile()&&/\.(zip|dmg|pkg)$/i.test(f.name)){
         const parent=path.basename(dir);
         const nested=/^(mac(os)?|win(dows)?)$/i.test(parent);
         const platform=packagePlatform(file)||(nested?(/^mac/i.test(parent)?'Mac':'Windows'):'');
         if(platform)pending.push({file,label:nested?project:path.basename(f.name,path.extname(f.name)),category,platform});
       }
       if(process.platform==='win32'&&/\.lnk$/i.test(f.name))shortcut(file,category);
       if(!f.isDirectory())continue;
       if(/\.app$/i.test(f.name)){add(f.name.slice(0,-4),file,dir,category,'桌面版',file);continue}
       if(/^(?:mac(?:os)?|win(?:dows)?|web|releases?|packages?|发布包|安装包|下载)$/i.test(f.name)){walk(file,depth+1,category);continue}
       if(candidates.length||listing.entry||/^(\.|node_modules$|workspace$|local-cache$|venv$|dist$|data$|logs$)/i.test(f.name))continue;
       walk(file,depth+1,depth?category:f.name);
     }
   }
   for(const dir of roots)walk(dir,0,'本地工作台');
   const library=path.join(home,'library.json');
   try{
     if(fs.existsSync(library))for(const item of core.read(library).items||[]){
       for(const bundle of [...(item.bundles||[]),item.bundle]){
         if(bundle?.zip&&item.form?.name)pending.push({file:bundle.zip,label:item.form.name,category:'发布项目'});
       }
     }
   }catch{warnings.push('无法读取发布记录')}
   const assigned=new Set();
   for(const pkg of [...(settings.packages||[]),...pending]){
     const {file,label,category='本地工作台',linked=false}=pkg;
     const platform=pkg.platform||packagePlatform(file);
     if(!platform||!label||!path.isAbsolute(file)||!fs.existsSync(file))continue;
     const key=process.platform==='win32'?path.resolve(file).toLowerCase():path.resolve(file);
     if(assigned.has(key))continue;
     assigned.add(key);
     const group=groups.get(identity(label).toLowerCase());
     add(label,file,path.dirname(file),group?.category||category,platform,'',true,linked);
   }
   for(const group of groups.values()){
     group.launchers.sort((a,b)=>Number(a.reveal)-Number(b.reveal)||Number(b.exists)-Number(a.exists)||Number(a.mode==='网页版')-Number(b.mode==='网页版'));
     const icon=group.launchers.map(l=>l.icon).find(p=>p&&/\.ico$/i.test(p)&&path.isAbsolute(p)&&!p.startsWith('\\\\'));
     try{
       if(icon&&fs.statSync(icon).size<2097152)group.icon='data:image/x-icon;base64,'+fs.readFileSync(icon).toString('base64');
       else if(process.platform==='darwin'&&group.launchers[0].file.endsWith('.app'))group.icon=(await app.getFileIcon(group.launchers[0].file,{size:'large'})).toDataURL();
     }catch{}
     group.hidden=settings.hidden.includes(group.key);
   }
   return {roots,warnings,groups:[...groups.values()].sort((a,b)=>a.category.localeCompare(b.category,'zh-CN'))};
 }
 async function handle(win,op,data){
   if(op==='shelfLinkMac'||op==='shelfLinkWindows'){
     const platform=op==='shelfLinkMac'?'Mac':'Windows';
     const result=await dialog.showOpenDialog(win,{title:'关联 '+platform+' 版本包（仅在本机显示）',properties:['openFile','multiSelections'],filters:[{name:platform,extensions:platform==='Mac'?['zip','dmg','pkg']:['zip']}]});
     settings.packages??=[];
     if(!result.canceled)for(const file of result.filePaths){
       if(!settings.packages.some(p=>p.file===file&&p.label===data.id))settings.packages.push({file,label:data.id,platform,linked:true});
     }
   }else if(op==='shelfUnlink'){
     const entry=entries.get(data.id);
     settings.packages=(settings.packages||[]).filter(p=>p.file!==entry?.file||p.label!==data.name);
   }else if(op==='shelfAdd'){
     const result=await dialog.showOpenDialog(win,{title:'选择工作台或存放多个工作台的目录',properties:['openDirectory']});
     if(!result.canceled&&!settings.roots.includes(result.filePaths[0]))settings.roots.push(result.filePaths[0]);
   }else if(op==='shelfForget')settings.roots=settings.roots.filter(p=>p!==data.id);
   else if(op==='shelfHide')settings.hidden=[...new Set([...settings.hidden,data.id])];
   else if(op==='shelfRestore')settings.hidden=settings.hidden.filter(k=>k!==data.id);
   else if(op==='shelfLaunch'||op==='shelfFolder'){
     const entry=entries.get(data.id);
     if(!entry)throw Error('请重新扫描工作台。');
     if(op==='shelfLaunch'&&entry.reveal){
       if(!fs.existsSync(entry.file))throw Error('版本已移动，请重新扫描。');
       shell.showItemInFolder(entry.file);return null;
     }
     const file=op==='shelfFolder'?entry.dir:entry.file;
     if(!fs.existsSync(file))throw Error('入口已移动，请重新扫描。');
     const error=await shell.openPath(file);
     if(error)throw Error(error);
     return null;
   }
   if(op!=='shelfScan')core.write(config,settings);
   return {...await scan(),custom:settings.roots};
 }
 return {handle,directory:id=>entries.get(id)?.dir};
}
module.exports=createShelf;
