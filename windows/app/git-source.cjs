const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {fingerprint:files}=require('./core.cjs');
const {execFile}=require('node:child_process');
const exec=require('node:util').promisify(execFile);
const options={windowsHide:true,timeout:30000,maxBuffer:8*1024*1024,
 env:{...require("./software.cjs").environment(),GIT_TERMINAL_PROMPT:'0',GCM_INTERACTIVE:'never'}};
async function git(dir,...args){
 return (await exec('git',['-C',dir,...args],options)).stdout.trim();
}
function github(raw){
 const match=raw.match(/^(?:https:\/\/github\.com\/|git@github\.com:)([a-z\d-]+)\/([\w.-]+)$/i);
 if(!match)return '';
 const repo=match[2].replace(/\.git$/i,'');
 return repo&&repo!=='.'&&repo!=='..'?'https://github.com/'+match[1]+'/'+repo:'';
}
function fingerprint(dir){
 const entries=[...files(dir)].filter(([name])=>name!=='listing.json');
 return createHash('sha256').update(JSON.stringify(entries.sort())).digest('hex');
}
async function snapshot(dir,home,openProject,confirm){
 let repo,commit,branch,origin;
 try{
  dir=await git(dir,'rev-parse','--show-toplevel');
  origin=await git(dir,'remote','get-url','origin');
  repo=github(origin);
  commit=await git(dir,'rev-parse','HEAD');
  branch=await git(dir,'symbolic-ref','HEAD');
 }catch{throw Error('请选择装有 Git 且已绑定 GitHub 的本地分支目录。')}
 if(!repo||!/^[a-f0-9]{40}$/.test(commit))throw Error('请选择标准的 GitHub HTTPS 或 SSH 仓库。');
 const dirty=await git(dir,'status','--porcelain');
 if(dirty)throw Error('这个仓库有未提交的文件。请先检查改动，提交并推送后重试。');
 let remote;
 try{remote=await git(dir,'ls-remote','--exit-code',origin,branch)}
 catch{throw Error('无法核对远端分支。请检查 GitHub 登录、仓库权限和分支是否已推送。')}
 if(remote.split(/\s+/)[0]!==commit)throw Error('本地提交与 GitHub 分支不一致，请先同步后重试。');
 const source={repo,commit,branch:branch.replace(/^refs\/heads\//,'')};
 if(!await confirm(source))return null;
 return exportCommit(dir,home,openProject,source);
}
async function exportCommit(dir,home,openProject,source){
 const {repo,commit}=source;
 const tmp=fs.mkdtempSync(path.join(home,'git-import-'));
 try{
  const exportDir=path.join(tmp,path.basename(repo)),archive=path.join(tmp,'source.tar');
  fs.mkdirSync(exportDir);
  const tree=await git(dir,'ls-tree','-r',commit);
  if(/^(120000|160000) /m.test(tree))throw Error('当前版本包含链接或子模块，请先整理为完整项目。');
  await git(dir,'archive','--format=tar','--output='+archive,commit);
  await exec('tar',['-xf',archive,'-C',exportDir],options);
  const item=await openProject(exportDir,home);
  item.gitSource=source;
  item.gitChecked={fingerprint:fingerprint(item.dir),blockers:item.report.blockers};
  return item;
 }finally{fs.rmSync(tmp,{recursive:true,force:true})}
}
module.exports={snapshot,fingerprint,exportCommit};
