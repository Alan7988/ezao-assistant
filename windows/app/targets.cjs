const path = require('node:path');
const fs = require('node:fs');

const labels = {
  'win-x64': 'Windows x64',
  'mac-arm64': 'macOS · Apple 芯片',
  'mac-x64': 'macOS · Intel',
  original: '按项目原配置'
};

const macEntry = /\.(command|sh|pkg|dmg)$/i;
const winEntry = /\.(exe|cmd|bat|vbs|ps1|msi)$/i;

function assess(item) {
  let files;
  try {
    files = require('./core.cjs').inventory(item.dir).files.map(f => f.replaceAll('\\','/'));
  } catch {
    return {options:[],title:'无法读取发行副本',summary:'请检查目录或重新导入。',tasks:[]};
  }
  const entry = item.form.entry.replaceAll('\\','/');
  const yilan = entry === 'Yilan.exe' && files.includes('resources/app/studio/web.mjs');
  const native = macEntry.test(entry);
  const portable = /\.(html?|py|mjs|cjs|js)$/i.test(entry);
  const tasks = [];
  const relevant = yilan ? files.filter(f=>f.startsWith('resources/app/studio/')) : files;
  const binaries = relevant.filter(f=>/\.(exe|dll|node|dylib|so|msi|sys|pyd)$/i.test(f));
  const scripts = relevant.filter(f=>/\.(cmd|bat|vbs|ps1)$/i.test(f));
  const evidence = list => list.slice(0,3).join('、')+(list.length>3?' 等 '+list.length+' 项':'');
  if (winEntry.test(entry) && !yilan)
    tasks.push('启动入口 '+entry+' 依赖 Windows。请从源码准备独立的 Mac 启动方式，并更新安装说明。');
  if (binaries.length)
    tasks.push('核对二进制组件（'+evidence(binaries)+'），为目标芯片重新编译或替换，移除无关文件。');
  if (scripts.length)
    tasks.push('检查 Windows 脚本（'+evidence(scripts)+'），将必要的启动、停止与路径配置移植到 macOS。');
  const rules = [
    [/WebView2|WinForms|System\.Windows\.Forms/i,'桌面窗口依赖需核对。可改用本地浏览器或支持 Mac 的桌面框架。'],
    [/CryptProtectData|ProtectedData|win32crypt|DPAPI/i,'检查 Windows 凭据加密，改用 macOS 钥匙串等安全存储，让用户重新授权。'],
    [/winreg|HKEY_|taskkill(?:\.exe)?|powershell\.exe|explorer\.exe|LOCALAPPDATA/i,'检查系统调用、目录和进程管理，确认每处都有可用的 Mac 分支。'],
    [/CUDA_VISIBLE_DEVICES|torch\.cuda|nvidia-smi/i,'检查显卡与模型依赖，确认 Apple 芯片、CPU 或云端替代方案。']
  ];
  let budget = 8*1024*1024;
  for (const file of relevant) {
    if (!/\.(js|mjs|cjs|py|ps1|cmd|bat|cs|ts)$/i.test(file) || /(^|\/)node_modules\//i.test(file)) continue;
    const absolute=path.join(item.dir,file);
    try {
      const size=fs.statSync(absolute).size;
      if(size>budget || size>1024*1024)continue;
      budget-=size;
      const content=fs.readFileSync(absolute,'utf8');
      for(const rule of rules)if(!rule[2] && rule[0].test(content))rule[2]=file;
    } catch { /* Reported separately by the full project check. */ }
  }
  for(const [,message,file] of rules)if(file)tasks.push(file+'　'+message);
  const canWrap = (yilan || portable) && !binaries.length && files.includes(entry);
  let title,summary;
  if(native){
    title='已识别独立 Mac 入口';
    summary='选择「按项目原配置」，核对支持系统、芯片和启动说明后单独打包。请在目标 Mac 测试安装及核心功能。';
  } else if(canWrap){
    title='可生成 Mac 测试包，兼容性待验证';
    summary=yilan?'将使用本地网页版，需 Node.js 22 或更高版本。桌面专属功能需另行适配。':'助手可生成启动脚本。请确认项目依赖、系统调用和使用说明都适用于 Mac。';
  } else {
    title='需要单独制作 Mac 版';
    summary='可以先只发布当前系统的版本。若要支持 Mac，请另建项目副本完成适配，再单独导入、测试和送审。';
    if(!winEntry.test(entry))tasks.unshift('当前入口 '+entry+' 或其依赖无法自动转换。请提供可在 Mac 运行的入口及依赖。');
  }
  tasks.push('分别核对 Apple 芯片和 Intel 的支持情况，测试首次启动、登录、文件读写及核心任务。公开分发前检查签名与公证。');
  const windows=!native && !/^(mac|linux)/i.test(item.form.os);
  const options=Object.entries(labels).map(([id,label])=>({
    id,label,enabled:id==='original'||(id==='win-x64'?windows:canWrap)
  }));
  return {options,title,summary,tasks,native,canWrap};
}

function choices(item){return assess(item).options}

function macBrief(item) {
  const report=assess(item);
  return [
    '请为「'+item.form.name+'」单独制作 macOS 版本。原发行副本位于 '+item.dir,
    '先报告可复用部分、需要重写的功能和缺少的源码。另建同级 Mac 项目目录，在新目录操作，保留原版和用户数据。',
    report.title,report.summary,...report.tasks,
    '以上来自静态抽查，请核实每一项。缺少源码时说明需要作者提供什么。不要复制私人数据、密钥或登录状态。',
    '提供 Mac 启动入口、依赖清单、功能差异和安装说明。更新 listing.json 的 entry、platforms、dependencies。',
    '如交付原生应用，请在 Mac 上完成构建，将 DMG 或 PKG 放入独立发行目录。列出已测与未测项目，不自行付费、上传或发布。'
  ].join('\n');
}


function prepare(item, target, inventory) {
  if (!choices(item).some(t => t.id === target && t.enabled))
    throw Error('缺少该平台可用的入口或依赖，请先适配项目。');
  const form = structuredClone(item.form);
  if(target==='original' && /mac|苹果/i.test(form.os) && winEntry.test(form.entry))
    throw Error('当前入口是 Windows 专用程序。请移除原配置中的 Mac 声明，另行制作 Mac 版。');
  const templates = {};
  let files = inventory;
  if (target !== 'original') form.os = labels[target];
  if (!target.startsWith('mac-')) return {form,files,templates};

  const arch = target === 'mac-arm64' ? 'arm64' : 'x64';
  let entry = form.entry.replaceAll('\\','/');
  const yilan = entry === 'Yilan.exe';
  if (yilan) {
    entry = 'resources/app/studio/web.mjs';
    files = files.filter(f => f.replaceAll('\\','/').startsWith('resources/app/studio/') ||
      /^LICENSE/i.test(f));
    if (files.some(f => /\.(exe|dll|node|so|dylib)$/i.test(f)))
      throw Error('工作台内含需单独适配的二进制组件。');
    form.requirements += '\nMac 测试版使用本地浏览器。抖音收藏工具依赖 Windows，本地精修需另配兼容环境。';
  }
  if (!files.some(f => f.replaceAll('\\','/') === entry)) throw Error('缺少启动文件 '+entry);
  if (form.editable) form.source = form.source.replaceAll('\\','/');
  if (form.editable && form.source !== '.' && !files.some(f => {
    const name = f.replaceAll('\\','/');
    const source = form.source.replace(/^\.\//,'').replace(/\/$/,'');
    return name === source || name.startsWith(source+'/');
  })) throw Error('Mac 包中缺少声明的源码位置。');
  const html = /\.html?$/i.test(entry);
  const python = /\.py$/i.test(entry);
  const runtime = html ? 'open' : python ? 'python3' : 'node';
  const setup = html ? '使用系统浏览器。' : python ? '请先安装 Python 3 和项目所需依赖。' :
    '请安装与芯片匹配的 Node.js 22 或更高版本（'+arch+'），并准备项目依赖。';
  if (!html) {
    const name = python ? 'Python' : 'Node.js';
    form.deps = form.deps.filter(d => d.name.toLowerCase() !== name.toLowerCase());
    form.deps.push({name,url:python?'https://www.python.org/':'https://nodejs.org/',setup});
  }
  form.entry = 'Start.command';
  if (files.some(f => f.toLowerCase() === 'start.command')) throw Error('已有 Start.command，请先改名。');
  const quoted = "'./"+entry.replaceAll("'","'\\''")+"'";
  templates[form.entry] = [
    '#!/bin/zsh','set -eu','cd "$(dirname "$0")"',
    'export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"',
    'echo "EZao macOS '+arch+' · 测试版"',
    'command -v '+runtime+' >/dev/null || { echo "缺少 '+runtime+'，请阅读易造使用指南"; exit 1; }',
    ...(runtime === 'node' ? [
      "node -e 'if(Number(process.versions.node.split(\".\")[0])<22)process.exit(1)' || { echo '需要 Node.js 22 或更高版本'; exit 1; }",
      'if [[ "$(node -p process.arch)" != "'+arch+'" ]]; then echo "当前 Node.js 架构与发行包不同，请核对依赖"; fi'
    ] : []),
    'exec '+runtime+' '+quoted+(yilan?' --open':''),''
  ].join('\n');
  form.guide = setup+'\n完整解压后双击 Start.command。也可在解压目录的终端运行 zsh Start.command。'+
    (yilan?'浏览器将打开本地工作台。使用期间保留终端，按 Control+C 停止。':'原项目说明\n'+form.guide)+
    '\n此版本尚待目标 Mac 实机验证。';
  form.requirements = setup+'\n'+form.requirements;
  return {form,files,templates};
}

// Windows ZIP writers omit Unix executable permissions. Only mark our launcher.
function markLauncher(zip,entry='Start.command') {
  const fd = fs.openSync(zip,'r+');
  try {
    const read = (position,length) => {
      const buf = Buffer.alloc(length);
      if (fs.readSync(fd,buf,0,length,position)!==length) throw Error('ZIP 目录不完整');
      return buf;
    };
    const end = read(fs.fstatSync(fd).size-22,22);
    if (end.readUInt32LE(0)!==0x06054b50) throw Error('无法读取 ZIP 目录');
    let pos = end.readUInt32LE(16);
    for (let i=0;i<end.readUInt16LE(10);i++) {
      const header = read(pos,46);
      if (header.readUInt32LE(0)!==0x02014b50) throw Error('ZIP 目录异常');
      const length = header.readUInt16LE(28);
      const name = read(pos+46,length).toString();
      if (name.replaceAll('\\','/')===entry.replaceAll('\\','/')) {
        header[5]=3;
        header.writeUInt32LE(0o100755 * 65536,38);
        fs.writeSync(fd,header,0,46,pos);
        return;
      }
      pos += 46+length+header.readUInt16LE(30)+header.readUInt16LE(32);
    }
    throw Error('找不到 Mac 启动脚本');
  } finally {fs.closeSync(fd)}
}
module.exports={assess,macBrief,choices,prepare,markLauncher,labels};