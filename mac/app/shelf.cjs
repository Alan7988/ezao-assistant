const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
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
 function identity(label){
   label=versionName(label)||label;
   if(/^(?:(?:ai-video-director\s*·\s*|Desktop-|创作-)?镜序(?:\s*·\s*(?:Shotwise|独立画布))?|Shotwise)$/i.test(label))return '镜序';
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
   const groups=new Map(),seen=new Set(),warnings=[];
   const roots=[...new Set([...defaults.filter(isDir),...settings.roots].map(p=>path.resolve(p)))];
   function add(label,file,dir,category,mode,icon,exists=true,linked=false,sourceOnly=false){
     if(!exists||!fs.existsSync(file)||!isDir(dir)||/\.(zip|dmg|pkg|7z|rar)$/i.test(file))return;
     if(platformName(label)||/^(?:ezao[-_. ](?:assistant|helper|publisher|web)|易造(?:发布)?助手)(?:[-_. ]|$)/i.test(label))return;
     const name=identity(label);
     if(/^(易造(?:发布)?助手|工作台发布助手|工作台上架检测器|EZaoPublisher)$/i.test(name))return;
     const key=name.toLowerCase();
     if(!groups.has(key))groups.set(key,{name,category,launchers:[],icon:'',key});
     const group=groups.get(key);
     if(group.launchers.some(l=>l.file===file))return;
     const full=fs.realpathSync(file);
     const id=createHash('sha256').update(JSON.stringify([key,mode,process.platform==='win32'?full.toLowerCase():full])).digest('hex');
     if(entries.has(id))return;
     const unsupported=process.platform==='darwin'?/\.(exe|cmd|bat|lnk)$/i.test(file):/\.(app|command)$/i.test(file);
     const archive=/\.(zip|dmg|pkg)$/i.test(file);
     const platform=sourceOnly?mode:mode==='网页版'?mode:/\.(app|command|sh)$/i.test(file)?'Mac':/\.(exe|lnk|bat|cmd|ps1)$/i.test(file)?'Windows':mode;
     const reveal=unsupported||sourceOnly;
     const entry={id,file,dir,mode:platform,exists,icon,unsupported,reveal,archive,linked,sourceOnly,filename:path.basename(file),privatePack:/(?:private|私人)/i.test(file)};
     entries.set(id,entry);
     group.launchers.push(entry);
   }
   function shortcut(file,category){
     try{
       const link=shell.readShortcutLink(file);
       const label=path.basename(file,'.lnk');
       const script=link.args?.match(/"([^"]+\.(?:ps1|vbs|cmd|cjs|mjs|js|py))"/i)?.[1];
       const arg=link.args?.match(/"([^"]+\.(?:html?|bat|ps1|vbs|cmd|cjs|mjs|js|py))"/i)?.[1];
       const src=arg||script||link.target;
       if(!fs.existsSync(link.target)||!fs.existsSync(src)||/\.(zip|dmg|pkg)$/i.test(src))return;
       if(path.basename(src).toLowerCase()==='start-check.cmd'&&path.basename(path.dirname(src)).toLowerCase()==='listing-check')return;
       if(!src||!path.isAbsolute(src)||src.startsWith('\\\\')||isDir(src))return;
       if(platformName(label)||/127\.0\.0\.1:19846(?:[/?#]|$)/.test(link.args||''))return;
       if(/\.html?$/i.test(src)&&marketPage(src))return;
       if(/^(start|launch)(\.|$)/i.test(path.basename(src))&&marketPage(path.join(path.dirname(src),'public','index.html')))return;
       const web=/网页|浏览器|Open-Director|Launch-Studio|\.html?$/i.test(label+' '+src);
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
     let desktopMain='';
     try{const pkg=core.read(path.join(dir,'package.json'));if(typeof pkg.main==='string'&&fs.existsSync(path.resolve(dir,pkg.main)))desktopMain=pkg.main}catch{}
     const candidates=files.filter(f=>f.isFile()&&/^(?:start|desktop|launch|install|启动[^\\/]*|index)\.(cmd|bat|command|html?|exe)$/i.test(f.name));
     if(typeof listing.entry==='string'&&listing.entry){
       const file=path.resolve(dir,listing.entry);
       if(file.startsWith(dir+path.sep)&&!candidates.some(f=>path.join(dir,f.name)===file))
         add(project,file,dir,category,/\.html?$/i.test(file)?'网页版':'项目入口','',fs.existsSync(file));
     }
     for(const f of candidates){
       if(/^index\./i.test(f.name)&&desktopMain&&!listing.entry)continue;
       if(/^(install|index)\./i.test(f.name)&&(listing.entry||candidates.some(x=>/^(start|desktop|launch|启动)/i.test(x.name))))continue;
       const file=path.join(dir,f.name);
       add(project,file,dir,category,/desktop|桌面/i.test(f.name)?'桌面版':/\.html?$|网页|浏览器/i.test(f.name)?'网页版':'打开','');
     }
     for(const f of files){
       const file=path.join(dir,f.name);
       if(process.platform==='win32'&&/\.lnk$/i.test(f.name))shortcut(file,category);
       if(!f.isDirectory())continue;
       if(/^(?:旧版|旧版本|历史版本|已归档|备份|归档)|^(?:old|archive[d]?|backups?|deprecated|legacy|__MACOSX)(?:$|[-_. ])|(?:备份|旧版)$/i.test(f.name))continue;
       if(/\.app$/i.test(f.name)){add(f.name.slice(0,-4),file,dir,category,'桌面版',file);continue}
       if(/^(?:mac(?:os)?|win(?:dows)?|web|releases?|packages?|发布包|安装包|下载)$/i.test(f.name)){walk(file,depth+1,category);continue}
       if(candidates.length||listing.entry||/^(\.|node_modules$|workspace$|local-cache$|venv$|dist$|data$|logs$)/i.test(f.name))continue;
       walk(file,depth+1,depth?category:f.name);
     }
   }
   const installed=path.join(home,'installed','index.json');
   if(fs.existsSync(installed))for(const item of core.read(installed)){
     add(item.name,item.file,item.dir,item.category,'打开','',fs.existsSync(item.file));
   }
   for(const dir of roots)walk(dir,0,'本地工作台');
   for(const src of settings.sources||[]){
     if(!isDir(src.dir)||!['Mac','Windows'].includes(src.platform))continue;
     try{
       if(!fs.readdirSync(src.dir).some(n=>/^(src|app|engine|resources|scripts|frontend|backend|\.git)$|\.(html?|[cm]?js|tsx?|jsx|py|cs|go|rs|vue|swift|java|svelte|php|rb|ps1|command|sh)$/i.test(n)))continue;
       const group=groups.get(identity(src.label).toLowerCase());
       add(src.label,src.dir,src.dir,group?.category||'本地工作台',src.platform,'',true,true,true);
     }catch{warnings.push('无法读取源码目录 '+src.dir)}
   }
   for(const group of groups.values()){
     group.launchers.sort((a,b)=>Number(a.reveal)-Number(b.reveal)||Number(b.exists)-Number(a.exists)||Number(a.mode==='网页版')-Number(b.mode==='网页版'));
     if(!group.launchers.some(entry=>entry.exists)){
       groups.delete(group.key);
       continue;
     }
     const icon=group.launchers.map(l=>l.icon).find(p=>p&&/\.ico$/i.test(p)&&path.isAbsolute(p)&&!p.startsWith('\\\\'));
     try{
       if(icon&&fs.statSync(icon).size<2097152)group.icon='data:image/x-icon;base64,'+fs.readFileSync(icon).toString('base64');
       else if(process.platform==='win32'){
         for(const entry of group.launchers){
           if(!entry.icon||!path.isAbsolute(entry.icon)||entry.icon.startsWith('\\\\')||!entry.icon.toLowerCase().endsWith('.exe'))continue;
           const stem=path.basename(entry.icon,'.exe');
           const candidates=[entry.dir,path.dirname(entry.icon),path.dirname(path.dirname(entry.icon))].map(dir=>path.join(dir,stem+'.ico'));
           if(path.basename(entry.dir).toLowerCase()==='desktop'){
             const parent=path.dirname(entry.dir);
             const icons=fs.readdirSync(parent).filter(n=>/\.ico$/i.test(n));
             const match=icons.find(n=>stem.toLowerCase().startsWith(path.basename(n,'.ico').toLowerCase()));if(match||icons.length===1)candidates.push(path.join(parent,match||icons[0]));
           }
           const local=candidates.find(file=>fs.existsSync(file)&&fs.statSync(file).size<2097152);
           group.icon=local?'data:image/x-icon;base64,'+fs.readFileSync(local).toString('base64'):(await app.getFileIcon(entry.icon,{size:'large'})).toDataURL();
           break;
         }
       }
       else if(process.platform==='darwin'&&group.launchers[0].file.endsWith('.app'))group.icon=(await app.getFileIcon(group.launchers[0].file,{size:'large'})).toDataURL();
     }catch{}
     group.hidden=settings.hidden.includes(group.key);
   }
   return {roots,warnings,groups:[...groups.values()].sort((a,b)=>a.category.localeCompare(b.category,'zh-CN'))};
 }
 async function handle(win,op,data){
   if(op==='shelfLinkMac'||op==='shelfLinkWindows'){
     const platform=op==='shelfLinkMac'?'Mac':'Windows';
     const result=await dialog.showOpenDialog(win,{title:'选择 '+platform+' 工作台源码目录',properties:['openDirectory']});
     settings.sources??=[];
     if(!result.canceled){
       const dir=result.filePaths[0];
       if(!settings.sources.some(x=>x.dir===dir&&x.label===data.id&&x.platform===platform))
         settings.sources.push({dir,label:data.id,platform});
     }
   }else if(op==='shelfUnlink'){
     const entry=entries.get(data.id);
     settings.sources=(settings.sources||[]).filter(x=>x.dir!==entry?.dir||identity(x.label)!==data.name||x.platform!==entry?.mode);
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
       if(entry.sourceOnly){const error=await shell.openPath(entry.dir);if(error)throw Error(error)}else shell.showItemInFolder(entry.file);return null;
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
 return {handle,entry:id=>entries.get(id),directory:id=>entries.get(id)?.dir};
}
module.exports=createShelf;
