import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

import {fileURLToPath} from 'node:url';
import {execFileSync,spawn} from 'node:child_process';
import {inspect} from './check.mjs';

const here=path.dirname(fileURLToPath(import.meta.url));
const read=p=>fs.readFileSync(p,'utf8').replace(/^\uFEFF/,'');
const json=p=>JSON.parse(read(p));
const save=(p,data)=>{fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,data,{flag:'wx'})};
const encode=x=>JSON.stringify(x,null,2);
import core from '../core.cjs';
const digest=core.fileHash;
function local(root,rel,source=false){
  if(typeof rel!=='string'||!rel||rel.split(/[\\/]/).some(s=>!s||s==='.'||s==='..'||s.includes(':')||/[ .]$/.test(s)))throw Error('无效路径 '+rel);
  const p=path.join(root,rel);
  if(source){
    let cur=root;
    for(const seg of rel.split(/[\\/]/)){
      cur=path.join(cur,seg);
      if(fs.lstatSync(cur).isSymbolicLink())throw Error('拒绝外部链接 '+rel);
    }
    if(!fs.statSync(p).isFile())throw Error('仅接受文件 '+rel);
  }
  return p;
}
const profilePath=path.resolve(process.argv[2]||path.join(here,'yilan.release.json'));
const plan=json(profilePath);
const base=path.dirname(profilePath);
const roots=Object.fromEntries(Object.entries(plan.sources).map(([k,v])=>[k,fs.realpathSync(path.resolve(base,v.replace('{HOME}',os.homedir())))]));
if(!/^[a-zA-Z0-9._-]+$/.test(plan.id)||plan.id.startsWith('.'))throw Error('无效项目名');
const out=process.env.EZAO_BUILD_ROOT || path.join(here,'builds');
fs.mkdirSync(out,{recursive:true});
const run=fs.mkdtempSync(path.join(out,plan.id+'-'));
const stage=path.join(run,'package');
console.log('构建目录 '+run);
const put=(p,v)=>save(local(stage,p),v);
for(const item of plan.files){
  const original=local(roots[item.source],item.file,true);
  let data=fs.readFileSync(original);
  for(const [from,to] of item.replace||[]){
    const str=data.toString('utf8');
    if(!from||str.split(from).length!==2)throw Error('源码已变化，请复核替换规则 '+item.file);
    data=Buffer.from(str.replace(from,()=>to));
  }
  put(item.to||item.file,data);
}
for(const [name,value] of Object.entries(plan.templates||{}))put(name,typeof value==='string'?value:encode(value));
put('listing.json',encode(plan.listing));
const result=await inspect(stage);
save(path.join(run,'inspection.json'),encode(result));
for(const f of result.findings)console.log(f.level,f.title,f.evidence.slice(0,3));
if(result.blockers)throw Error('存在阻塞，已停止打包。请查看 inspection.json');
const inventory=dir=>fs.readdirSync(dir,{recursive:true,withFileTypes:true}).filter(e=>e.isFile()).map(e=>path.relative(dir,path.join(e.parentPath,e.name))).sort();
const files=inventory(stage);
const hashes=Object.fromEntries(files.map(p=>[p,digest(path.join(stage,p))]));
save(path.join(run,'files.json'),encode(hashes));
const tmp=path.join(run,'pending.zip');
const unpack=path.join(run,'异地解压 test');
execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',
  'Add-Type -AssemblyName System.IO.Compression.FileSystem\n[IO.Compression.ZipFile]::CreateFromDirectory($env:PACK_SRC,$env:PACK_ZIP)\n[IO.Compression.ZipFile]::ExtractToDirectory($env:PACK_ZIP,$env:PACK_TEST)'],
  {env:{...process.env,PACK_SRC:stage,PACK_ZIP:tmp,PACK_TEST:unpack},windowsHide:true});
if(/\.(command|sh)$/i.test(plan.listing.entry)) {
  const {default:targets}=await import('../targets.cjs');
  targets.markLauncher(tmp,plan.listing.entry);
}
if(encode(inventory(unpack))!==encode(files)||files.some(p=>digest(path.join(unpack,p))!==hashes[p]))throw Error('解压校验失败');
let smoke='尚未验证实际启动';
if(process.argv.includes('--test-yilan')){
  if(profilePath.toLowerCase()!==path.join(here,'yilan.release.json').toLowerCase())throw Error('此测试仅适用于内置一岚映像配置');
  execFileSync(path.join(unpack,'Yilan.exe'),['--release-smoke'],{cwd:unpack,timeout:90000,windowsHide:true,stdio:'ignore'});
  smoke=json(path.join(unpack,'smoke.json'));
  if(!smoke.window||!smoke.live)throw Error('正式模式启动验证失败');
}
const archive=path.join(run,plan.id+'-candidate.zip');
const hash=digest(tmp);
save(path.join(run,'verification.json'),encode({time:new Date().toISOString(),files:files.length,sha256:hash,extraction:true,smoke,status:'候选包，等待独立电脑、真实账号、许可及安全复核'}));
save(path.join(run,'SHA256.txt'),hash+'  '+path.basename(archive)+'\n');
fs.renameSync(tmp,archive);
console.log(archive,smoke);

if(process.env.LISTING_OPEN_RESULT==='1') spawn('explorer.exe',[run],{detached:true,stdio:'ignore'}).unref();

