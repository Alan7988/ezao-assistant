const fs=require('fs'),path=require('path'),crypto=require('crypto');
const core=require('./core.cjs');
const hash=data=>crypto.createHash('sha256').update(data).digest('hex');
const clean=v=>typeof v==='string'?v.trim():'';
const safeJson=f=>{try{return core.read(f)}catch{return {}}};
const links={'Node.js':'https://nodejs.org/','Codex CLI':'https://developers.openai.com/codex/','Antigravity CLI':'https://antigravity.google/docs/','Claude Code':'https://code.claude.com/','ComfyUI':'https://www.comfy.org/','Python':'https://www.python.org/','FFmpeg':'https://ffmpeg.org/'};
const entryOrder=['Start.command','start.sh','start.cmd','launch-studio.vbs','start.bat','index.html','main.py','app.py','server.mjs','main.js'];
function detect(dir,original){
 const files=core.inventory(dir).files,top=files.filter(f=>!f.includes(path.sep));
 const manifest=safeJson(path.join(dir,'listing.json')),pkg=safeJson(path.join(dir,'package.json'));
 const entry=clean(manifest.entry)||top.find(f=>/\.exe$/i.test(f))||top.find(f=>/\.(command|dmg|pkg)$/i.test(f))||entryOrder.map(e=>top.find(f=>f.toLowerCase()===e)).find(Boolean)||clean(pkg.main);
 const yilan=entry==='Yilan.exe'&&files.includes(path.join('resources','app','studio','web.mjs'));
 const doc=top.find(f=>/^readme\.(md|txt)$/i.test(f));
 const lines=doc?fs.readFileSync(path.join(dir,doc),'utf8').split(/\r?\n/):[];
 const heading=lines.find(v=>/^# /.test(v))?.slice(2);
 const name=(clean(manifest.name)||clean(pkg.name)||heading||original).slice(0,50);
 const deps=Array.isArray(manifest.dependencies)?manifest.dependencies.filter(Boolean).map(d=>({name:clean(d.name),url:clean(d.url),setup:clean(d.setup)})):[];
 const add=n=>{if(!deps.some(d=>d.name.toLowerCase()===n.toLowerCase()))deps.push({name:n,url:links[n],setup:''})};
 if(!fs.existsSync(path.join(dir,'listing.json'))){
  if(top.some(f=>/\.py$/i.test(f)))add('Python');
  if(top.some(f=>/\.mjs$|^package\.json$/i.test(f)))add('Node.js');
 }
 const summary=yilan?'从热点选题到人像出图，集中完成图文策划、图片质检和配文。':clean(manifest.description)||clean(pkg.description)||lines.find(v=>/^[\p{L}]/u.test(v)&&v.length>12)||'';
 const guide=yilan?'完整解压到可写目录，双击 Yilan.exe。首次打开时填写创作方向，并按需添加参考素材。':entry?'完整解压后，从 '+entry+' 启动。':'';
 return {name,version:clean(manifest.version)||clean(pkg.version)||'0.1.0',os:manifest.platforms?.join?.(' / ')||(/\.(command|sh|dmg|pkg)$/i.test(entry)?'macOS':'')||(/\.html$/i.test(entry)?'浏览器':/\.exe$/i.test(entry)?'Windows x64':'macOS'),entry,deps,
 author:yilan?'YI-lan':clean(manifest.author)||clean(pkg.author)||clean(pkg.author?.name),category:yilan?'图文创作':'',summary:summary.slice(0,160),guide,
 requirements:yilan?'首次使用请打开 Antigravity 和 Codex 登录，确认命令行可用。热点搜索需要 Tavily。生成消耗个人账号额度。本地精修另需 Python、ComfyUI 和个人模型。':'',
 price:'',editable:yilan,source:yilan?'resources/app/studio':''};
}
const listing=d=>({name:d.name,version:d.version,entry:d.entry,platforms:[d.os],dependencies:d.deps});
function signature(item){
 return hash(JSON.stringify([item.form,[...core.fingerprint(item.dir)].sort()]));
}
async function scan(item,first=false){
 const {inspect}=await import('./tools/check.mjs');
 const f=path.join(item.dir,'listing.json');
 if(first&&!fs.existsSync(f)){
  const initial=await inspect(item.dir);
  for(const hit of initial.findings.filter(x=>x.title==='检测到未明确标注的依赖')){
   for(const line of hit.evidence){
    const name=line.split(' · ')[0];
    if(links[name]&&!item.form.deps.some(d=>d.name===name))item.form.deps.push({name,url:links[name],setup:''});
   }
  }
  core.write(f,listing(item.form));
 }else if(!first&&fs.existsSync(f)){
  const m=safeJson(f);
  if(Array.isArray(m.dependencies)&&Array.isArray(m.platforms)){
   const fresh=detect(item.dir,item.form.name);
   for(const k of ['name','version','entry','os','deps'])if(!item.infoConfirmed||k==='deps')item.form[k]=fresh[k];
  }
 }
 item.report=await inspect(item.dir);
 item.checked=signature(item);
 if(item.bundle?.signature!==item.checked)item.bundle=null;
 return item;
}
function update(item,data){
 item.infoConfirmed=true;
 const d={month:'',year:'',access:'',terms:'',...item.form};
 for(const key of Object.keys(d))if(typeof d[key]==='string'&&typeof data[key]==='string')d[key]=data[key].trim();
 d.editable=d.access==='open'||(d.access==='paid'&&!!data.editable);
 d.deps=data.deps.map(v=>({name:clean(v.name),url:clean(v.url),setup:clean(v.setup)}));
 if(JSON.stringify(d)===JSON.stringify(item.form))return;
 const f=path.join(item.dir,'listing.json');
 if(JSON.stringify(listing(d))!==JSON.stringify(listing(item.form))){
  const old=fs.existsSync(f)?core.read(f):{};
  core.write(f,{...old,...listing(d)});
 }
 item.form=d;item.bundle=null;item.checked='';
}
function brief(item){
 const findings=item.report.findings.map(f=>f.level+' · '+f.title+'\n'+f.action+'\n'+f.evidence.join('、')).join('\n\n');
 return '请在我已打开的易造发行副本中处理项目「'+item.form.name+'」。\n副本目录：'+item.dir+
 '\n只改这个目录。请先核实检查结果，修复确实存在的阻塞。保留主要功能，将本机路径改为可配置或相对路径，移除个人资料和凭据，给买家提供初始化方式。不要输出密钥，不要自行发布或进行付费调用。更新根目录 listing.json 的启动入口、系统和依赖。对二进制文件、模型和授权问题列出待人工确认项。完成后说明改动和测试结果，我会返回易造复检。\n\n'+(findings||'未发现规则命中，请检查跨电脑运行条件。');
}
function validate(d){
 for(const k of ['name','version','entry','os','author','category','summary','guide','requirements'])if(!clean(d[k]))throw Error('请补全作品资料、使用说明和费用信息。');
 const plans=pricing(d);
 if(!['open','paid','closed'].includes(d.access))throw Error('请选择源码交付方式。');
 if(d.access==='paid'&&!Object.keys(plans).length)throw Error('付费源码至少需要一种订阅或买断价格。');
 if(d.access!=='closed'&&!d.terms?.trim())throw Error('请填写许可证或授权条款。');
 if(d.access!=='closed'&&!d.source)throw Error('请填写源码在包内的位置。');
}
function pricing(d){
 const plans={};
 for(const [key,v] of [['month',d.month],['year',d.year],['once',d.price]]){
  if(v==null||v===''||Number(v)===0)continue;
  if(!/^\d{1,6}(\.\d{1,2})?$/.test(v)||Number(v)<=0)throw Error('价格请填写正数，最多两位小数。');
  plans[key]=Math.round(Number(v)*100);
 }
 if(!Object.keys(plans).length&&String(d.price)!=='0'&&String(d.price)!=='0.00'&&String(d.price)!=='0.0')throw Error('请设置至少一种价格，免费作品请在买断栏填 0。');
 return plans;
}
function product(d){
 validate(d);
 const price=Number(d.price).toFixed(2);
 return {name:d.name,version:d.version,os:d.os,author:d.author,category:d.category,summary:d.summary,requirements:d.requirements,
 guide:d.guide,deps:d.deps||[],plans:pricing(d),priceCents:Math.round(Number(price)*100),access:d.access,terms:d.access==='closed'?'':d.terms,editable:d.editable,source:d.access!=='closed'?d.source:''};
}

const targets = require('./targets.cjs');
function packages(item) {
 return (item.bundles || [item.bundle]).filter(b => b && b.signature === item.checked);
}
async function build(item,home,selected=['original']){
 const d=item.form;validate(d);
 await scan(item);
 if(item.report.blockers)throw Error('仍有阻塞，请查看检查结果。');
 if(d.access!=='closed'){
  const src=path.resolve(item.dir,d.source),rel=path.relative(item.dir,src);
  if(rel.startsWith('..')||path.isAbsolute(rel)||!fs.existsSync(src))throw Error('请检查包内源码位置。根目录可填 .');
 }
 const inventory=core.inventory(item.dir);

 const requested = [...new Set(selected)];
 if (!requested.length) throw Error('请至少选择一个发行平台。');
 const plans = requested.map(target => ({
   target,...targets.prepare(item,target,inventory.files)
 }));
 const ready = [];
 for (const plan of plans) ready.push(await buildOne(item,home,plan));
 item.bundles = [...ready,...packages(item).filter(old => !ready.some(b=>b.target===(old.target||'original')))];
 item.bundle = item.bundles[0];
}
async function buildOne(item,home,{target,form:d,files,templates}) {
 const inventory={files};
 const plan={target,id:'EZao',sources:{app:item.dir},listing:{...listing(d),author:d.author,category:d.category,description:d.summary,guide:d.guide,requirements:d.requirements},files:inventory.files.filter(f=>f.toLowerCase()!=='listing.json').map(file=>({source:'app',file})),templates};
 const help=[d.name+' '+d.version,d.summary,'适用系统：'+d.os,'启动入口：'+d.entry,d.guide,d.requirements,...d.deps.map(v=>v.name+' '+v.setup+' '+v.url)];
 help.push(d.access==='closed'?'仅提供应用使用权。':'源码授权 '+d.terms);
 if(d.editable)help.push('自定义修改：备份整个目录，用自己的 AI 打开副本。源码位置为 '+d.source+'。修改前请确认作品授权范围。');
 let name='易造使用指南.txt';
 while(inventory.files.some(f=>f.toLowerCase()===name.toLowerCase()))name='新'+name;
 plan.templates[name]=help.join('\r\n\r\n');
 const output=fs.mkdtempSync(path.join(home,'release-')),recipe=path.join(output,'project.release.json');
 core.write(recipe,plan);
 await core.run(process.execPath,[path.join(__dirname,'tools','release.mjs'),recipe],output,{env:{...process.env,ELECTRON_RUN_AS_NODE:'1',EZAO_BUILD_ROOT:output,LISTING_OPEN_RESULT:'0'}});
 const dir=path.join(output,fs.readdirSync(output).find(n=>n.startsWith('EZao-')));
 const result=core.read(path.join(dir,'verification.json'));
 if(!result.extraction||signature(item)!==item.checked)throw Error('制作期间文件发生变化，请重新打包。');
 const safe = value => value.replace(/[^a-zA-Z0-9._\u4e00-\u9fff-]/g,'_').slice(0,50);
 const zip=path.join(dir,safe(d.name)+'-'+safe(d.version)+'-'+target+'.zip');
 fs.renameSync(path.join(dir,'EZao-candidate.zip'),zip);
 fs.writeFileSync(path.join(dir,'SHA256.txt'),result.sha256+'  '+path.basename(zip)+'\n');
 return {target,form:d,zip,sha:result.sha256,signature:item.checked,files:result.files,size:fs.statSync(zip).size};
}
async function submit(item,market,save){
 const b=item.bundle;
 if(!b||b.submitted)throw Error('请先生成新的发行包。');
 if(signature(item)!==b.signature||core.fileHash(b.zip)!==b.sha)throw Error('文件已变更，请重新打包。');
 b.submitted=await core.sendDraft(b.zip,product(b.form||item.form),market,{id:b.draft,created:id=>{b.draft=id;save()}});
}
async function openProject(src,home){
 const copy=core.versionCopy(src,home);
 const item={id:crypto.randomUUID(),dir:copy.dir,excluded:copy.excluded,form:detect(copy.dir,path.basename(src))};
 return scan(item,true);
}
module.exports={pricing,product,packages,openProject,scan,update,brief,build,submit,signature};

