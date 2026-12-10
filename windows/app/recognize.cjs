// Read only public-facing project metadata, never execute an entry file.
const fs=require('fs'),path=require('path');
function read(dir,file){
 try{
  const p=path.join(dir,file),st=fs.lstatSync(p);
  if(st.isFile()&&st.size<=2*1024*1024)return fs.readFileSync(p,'utf8').replace(/^\uFEFF/,'');
 }catch{}
 return '';
}
function json(dir,file){try{return JSON.parse(read(dir,file))||{}}catch{return {}}}
function plain(v){
 if(typeof v!=='string')return '';
 return v.replace(/\[([^\]]+)\]\([^)]+\)/g,'$1').replace(/[*\x60]/g,'').split(/\r?\n/)
  .filter(l=>!/(?:[A-Z]:[\\/]|\/Users\/|\/home\/|sk-[\w-]{10,}|Bearer\s+\S+|(?:password|token|secret|api[_ -]?key|密钥|密码)\s*[:=：]\s*\S+|https?:\/\/\S*[?@])/i.test(l))
  .map(l=>l.trim().replace(/^[-•]\s*/, '')).filter(Boolean).join('\n');
}
function infer(item,history,root){
 const dir=item.dir,d=item.form,m=json(dir,'listing.json'),p=json(dir,'package.json');
 const doc=read(dir,'README.md')||read(dir,'README.txt')||read(dir,'使用说明.txt');
 const title=plain(doc.match(/^#\s+(.+)$/m)?.[1]).split(/\s+[·|—]\s+/)[0];
 const entry=plain(m.entry||d.entry||p.main);
 const id=[d.name,m.name,p.productName,title,path.parse(entry).name].filter(Boolean).join(' ');
 const catalog=json(path.join(path.dirname(root),'Zaohaole','data'),'catalog.json').items||[];
 const matches=[...history.filter(x=>x.id!==item.id).map(x=>x.form),...(Array.isArray(catalog)?catalog:[])].filter(x=>{
  const tokens=id.toLowerCase().split(/[\s·|/]+/);
  return [x.name,x.id,...String(x.name||'').split(/\s+/).filter(t=>t.length>=3&&!/^(mac|windows|studio|desktop|web|app|beta)$/i.test(t))].some(v=>typeof v==='string'&&v.length>=2&&!/^(bin|app|main|start|index|desktop|dist|test)$/i.test(v)&&tokens.includes(v.toLowerCase()));
 });
 const unique=k=>{const a=[...new Set(matches.map(x=>plain(x[k])).filter(Boolean))];return a.length===1?a[0]:''};
 const generic=v=>/^(bin|dist|app|desktop|package|public|src|build|main|index)$/i.test(v)||/^[a-z0-9]+(?:[-_][a-z0-9]+)+\s*·\s*[\u3400-\u9fff]/i.test(v);
 const name=plain(m.displayName||p.productName||(!generic(m.name)&&m.name)||unique('name')||title||p.name||d.name);
 const author=plain(plain(m.author?.name||m.author)||plain(m.creator?.name||m.creator)||plain(p.author?.name||p.author)||doc.match(/^(?:作者|创作者|author)\s*[:：]\s*(.+)$/im)?.[1]||unique('author')).replace(/\s*<[^>]+>.*$/,'');
 const context=[id,m.description,p.description,m.category,doc.slice(0,4000)].join(' ');
 const topics=[[/视频生成|分镜|视频制作|video.director|shotwise/i,'视频生成'],[/图文创作|图文排版|写真/,'图文创作'],[/磁盘清理|文件整理/,'系统工具'],[/图片生成|文生图|图像生成/,'图像生成'],[/音频处理|语音合成/,'音频处理'],[/数据分析|报表分析/,'数据分析'],[/文档处理|办公自动化/,'办公效率']];
 const category=plain(m.category||p.category||topics.find(([re])=>re.test(context))?.[1]||unique('category'));
 const steps=doc.match(/^#{1,4}\s*(?:第一次使用|快速开始|安装与使用|安装说明|使用说明|Getting Started|Quick Start)[^\n]*\n([\s\S]*?)(?=\n#|(?![\s\S]))/im)?.[1];
 const shortSteps=plain(steps||'').split('\n').filter(l=>/^\d+[.、)]/.test(l)).slice(0,5).join('\n');
 let guide=plain(m.guide||m.instructions||shortSteps);
 if(!guide&&entry)guide='完整解压后，从 '+entry+' 启动。';
 if(entry==='Start.command'&&fs.existsSync(path.join(dir,'Check.command'))&&guide.includes('Install.command')&&!guide.includes('Check.command'))guide=guide.replace('再运行 Start.command','运行 Check.command 检查环境，通过后再运行 Start.command');
 const deps=Array.isArray(m.dependencies)?m.dependencies:d.deps||[];
 const relevant=/登录|登陆|账户|账号|额度|计费|收费|付费|费用|订阅|凭据|密钥|API key|sign in|billing|credits/i;
 const notes=deps.filter(v=>v&&typeof v.setup==='string'&&relevant.test(v.setup)).map(v=>plain(v.setup)?[plain(v.name),plain(v.setup)].filter(Boolean).join(' · '):'').filter(Boolean);
 const lines=plain(doc.replace(/(?:~~~|\x60\x60\x60)[\s\S]*?(?:~~~|\x60\x60\x60)/g,'')).split('\n').filter(l=>l.length<240&&relevant.test(l)&&!/^#|^https?:|^停止/.test(l));
 const offline=lines.find(l=>/本地画布|无需登录|无需联网|离线使用/.test(l));
 const requirements=plain(m.requirements||m.aiRequirements)||[...new Set([offline,...notes,...(!notes.length?lines.slice(0,6):lines.filter(l=>/计费|收费|付费/.test(l)&&!notes.some(n=>/计费|收费|付费/.test(n))).slice(0,2))].filter(Boolean))].join('\n');
 const summary=plain(m.description||p.description||unique('summary')||doc.split(/\r?\n/).find(l=>/^[\p{L}]/u.test(l)&&l.length>12));
 const os=Array.isArray(m.platforms)?m.platforms.filter(v=>typeof v==='string').join(' / '):plain(m.os);
 const values={name,author,category,summary,version:plain(m.version||p.version),os,entry,guide,requirements};
 const hints={};
 for(const [key,value] of Object.entries(values)){
  const text=value.slice(0,({summary:160,entry:500,guide:1200,requirements:1500})[key]||50);
  if(!text)continue;
  const fallback=key==='name'&&generic(d.name)||key==='guide'&&d.guide==='完整解压后，从 '+d.entry+' 启动。'||key==='summary'&&/^面向 macOS/.test(d.summary);
  hints[key]={text,auto:!d[key]?.trim()||(!item.infoConfirmed&&fallback)};
 }
 return hints;
}
module.exports=infer;
