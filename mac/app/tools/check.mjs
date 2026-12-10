import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const toolDir = path.dirname(fileURLToPath(import.meta.url));
const manifestName = 'listing.json';
const maxTextBytes = 2 * 1024 * 1024;
const textExtension = /\.(?:js|mjs|cjs|jsx|ts|tsx|command|py|sh|bat|cmd|ps1|vbs|html|css|json|ya?ml|ini|toml|txt|md|conf|xml|log|jsonl)$/i;
const archives = /\.(?:zip|7z|rar|tgz|gz|msi|asar|pkg|dmg)$/i;
const executables = /\.(?:exe|dll|node|sys|so|dylib|lnk)$/i;
const scripts = /\.(?:js|mjs|cjs|ts|command|py|ps1|bat|cmd|vbs|sh)$/i;
const secretName = /^(?:\.env(?:\..+)?|.*(?:keys?\.local|credentials|oauth_creds|auth|cookies|secrets?)\.(?:json|txt|ini)|id_(?:rsa|ed25519)|.+\.(?:key|pem|p12|pfx))$/i;
const templateName = /(?:^|[._-])(?:sample|example|template)(?:$|[._-])/i;
const privateFolder = /^(?:\.git|\.ssh|\.codex|\.gemini|daily-data|inbox|real-shoots|previous-batches|study-browser|user data|browser-profile|sessions|logs)$/i;
const thirdParty = /^(?:node_modules|\.npm-cache|\.electron-cache|\.venv|venv|__pycache__)$/i;
const hardPath = /\b[A-Z]:[\\/]{1,2}(?:Users[\\/]+(?!Public\b|Default\b)|ChatGPTWork[\\/]|ProgramData[\\/])|\/(?:Users|home)\/[^/\s]+\/|(?:homedir|USERPROFILE).{0,100}['"]Downloads['"]/i;
const secretValue = /-----BEGIN (?:[A-Z ]+ )?PRIVATE KEY-----|\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{20,}|\bAIza[A-Za-z0-9_-]{35}\b|["']?(?:api[_ -]?key|access[_ -]?token|client[_ -]?secret|password)["']?\s*[:=]\s*["'](?!example|placeholder|YOUR_|REPLACE|changeme)[A-Za-z0-9_+/=-]{20,}["']/i;
const requirements = [
  ['Node.js', /\bnode(?:\.exe|\.js)\b/i],
  ['Codex CLI', /\bcodex(?:\.exe|\s+CLI)\b/i],
  ['Antigravity CLI', /\b(?:agy(?:\.exe)?|antigravity\s+CLI)\b/i],
  ['Claude Code', /\bclaude(?:\.exe|\s+code)\b/i],
  ['ComfyUI', /\bcomfyui\b/i],
  ['Python', /\bpython(?:\.exe|3)\b/i],
  ['FFmpeg', /\bffmpeg(?:\.exe)?\b/i],
];

export async function inspect(root) {
  const groups = new Map();
  const inferred = new Map();
  let files = 0;
  function add(level, title, action, evidence = '') {
    const key = level + '|' + title;
    if (!groups.has(key)) groups.set(key, { level, title, action, count: 0, evidence: [] });
    const item = groups.get(key);
    item.count++;
    if (evidence && item.evidence.length < 12 && !item.evidence.includes(evidence)) item.evidence.push(evidence);
  }
  function gap(evidence) {
    add('核验', '存在未覆盖的文件内容', '检查这些内容及其分发许可。发布前另行扫描实际交付的完整包。', evidence);
  }
  let manifest;
  try {
    const candidate = path.join(root, manifestName);
    const stat = await fs.promises.lstat(candidate);
    if (!stat.isFile() || stat.size > maxTextBytes) throw new Error('Invalid manifest file');
    manifest = JSON.parse((await fs.promises.readFile(candidate, 'utf8')).replace(/^\uFEFF/, ''));
    if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) throw new Error('Invalid manifest data');
  } catch {
    add('阻塞', '交付清单缺失或无效', '在交付目录根部添加 listing.json。可参考检测器的 listing.example.json。');
  }
  const title = typeof manifest?.name === 'string' ? manifest.name.trim() : '';
  const entry = typeof manifest?.entry === 'string' ? manifest.entry.trim() : '';
  if (manifest && (!title || typeof manifest.version !== 'string' || !manifest.version.trim() ||
      !Array.isArray(manifest.platforms) || !manifest.platforms.some(item => typeof item === 'string' && item.trim()))) {
    add('阻塞', '交付清单的信息不完整', '填写产品名称、版本和已支持的操作系统。');
  }
  if (manifest) {
    const parts = entry.split(/[\\/]/);
    let valid = !!entry && !path.isAbsolute(entry) && !path.win32.isAbsolute(entry) && !entry.includes(':') &&
      parts.every(part => part && part !== '..' && part !== '.');
    let current = root;
    for (const part of valid ? parts : []) {
      current = path.join(current, part);
      const stat = await fs.promises.lstat(current).catch(() => null);
      if (!stat || stat.isSymbolicLink()) { valid = false; break; }
      if (current === path.join(root, ...parts) && !stat.isFile()) valid = false;
    }
    if (!valid) add('阻塞', '找不到包内的启动入口', '把实际启动文件放进交付目录，并填写其相对路径。');
    for (const item of Array.isArray(manifest.dependencies) ? manifest.dependencies : []) {
      let link;
      try { link = new URL(item?.url); } catch {}
      if (!item || typeof item.name !== 'string' || !item.name.trim() || typeof item.setup !== 'string' ||
          !item.setup.trim() || !link || link.protocol !== 'https:' || link.username || link.password) {
        add('阻塞', '依赖说明不完整', '为每个外部依赖填写名称、HTTPS 官方来源和版本、登录或安装要求。');
      }
    }
    if (!Array.isArray(manifest.dependencies)) {
      add('阻塞', '未声明外部依赖', '填写 dependencies 数组。没有外部依赖时填空数组。');
    }
  }
  async function walk(dir) {
    let items;
    try { items = await fs.promises.readdir(dir, { withFileTypes: true }); }
    catch { gap(path.relative(root, dir) || '.'); return; }
    for (const item of items) {
      const target = path.join(dir, item.name);
      const rel = path.relative(root, target).split(path.sep).join('/');
      if (item.isSymbolicLink()) {
        add('阻塞', '包含符号链接或目录联接', '将需要的内容纳入交付包，移除外部链接后重测。', rel);
        continue;
      }
      if (item.isDirectory()) {
        if (privateFolder.test(item.name)) {
          add('阻塞', '疑似包含创作者数据或本机运行记录', '生成干净的发行包。历史记录、浏览器资料和私人素材请留在创作者环境。', rel + '/');
        }
        if (thirdParty.test(item.name)) { gap(rel + '/'); continue; }
        await walk(target);
        continue;
      }
      if (!item.isFile()) { gap(rel); continue; }
      files++;
      if (secretName.test(item.name) && !templateName.test(item.name)) {
        add('阻塞', '包含疑似凭据文件', '从交付包移除此类文件，改用买家自己的登录或配置。若真实凭据曾公开，应轮换。', rel);
      }
      if (/\.(?:log|jsonl)$/i.test(item.name) || /^(?:profile|taste-memory|usage-ledger|inbox-meta)\.(?:txt|json)$/i.test(item.name)) {
        add('核验', '疑似包含历史日志或创作者配置', '确认是否为可公开的通用模板。个人资料和日志通常无需随包分发。', rel);
      }
      if (archives.test(item.name) || executables.test(item.name)) { gap(rel); continue; }
      if (!textExtension.test(item.name)) continue;
      try {
        if ((await fs.promises.stat(target)).size > maxTextBytes) { gap(rel); continue; }
        const content = await fs.promises.readFile(target, 'utf8');
        if (content.includes('\0')) { gap(rel); continue; }
        let number = 0;
        for (const line of content.split(/\r?\n/)) {
          const at = rel + ':' + ++number;
          if (secretValue.test(line)) add('阻塞', '疑似硬编码密钥', '在本地核对对应行。报告仅记录位置。', at);
          if (hardPath.test(line)) add(scripts.test(item.name) ? '阻塞' : '核验', '疑似引用本机目录',
            '检查是否是启动必经路径。改为包内相对路径、自动检测或由买家选择。', at);
        }
        if (scripts.test(item.name) && !/(?:^|\/)tests?\//i.test(rel)) {
          for (const [name, pattern] of requirements) {
            if (pattern.test(content) && !inferred.has(name)) inferred.set(name, rel);
          }
        }
      } catch { gap(rel); }
    }
  }
  await walk(root);
  const declared = new Set((Array.isArray(manifest?.dependencies) ? manifest.dependencies : [])
    .map(item => typeof item?.name === 'string' ? item.name.trim().toLowerCase() : ''));
  for (const [name, evidence] of inferred) {
    if (!declared.has(name.toLowerCase())) add('核验', '检测到未明确标注的依赖',
      '确认该依赖是否需买家安装、登录、达到指定版本或另付费，然后写入交付清单。', name + ' · ' + evidence);
  }
  const findings = [...groups.values()].sort((a, b) => (a.level === b.level ? 0 : a.level === '阻塞' ? -1 : 1));
  const blockers = findings.filter(item => item.level === '阻塞').length;
  return { product: title || path.basename(root), files, blockers, findings,
    verdict: blockers ? '暂不建议上架' : '静态预检无阻塞，待发布验证',
    manual: ['在一台干净的目标电脑上安装、启动，并用测试账号完成一项核心任务。',
      '确认买家需要的登录权限、会员额度、额外费用和硬件要求，并核对第三方商业使用及分发许可。',
      '核验实际交付包的二进制、第三方组件和素材。确认权限范围、数据流向与初始化体验。'] };
}

function writeMarkdown(result) {
  const safe = value => String(value).replace(/[\u0000-\u001f<>]/g, ' ').replace(/[\x60\[\]]/g, '');
  const lines = ['# ' + safe(result.product) + ' · 上架预检', '', '**' + result.verdict + '**', '',
    '已枚举 ' + result.files + ' 个文件，发现 ' + result.blockers + ' 类阻塞。', '',
    '报告基于静态规则，可能出现误报或漏报。检测不会启动或修改工作台。', '', '## 检测结果', ''];
  for (const item of result.findings) {
    lines.push('### ' + item.level + ' · ' + item.title, '', item.action, '');
    if (item.evidence.length) lines.push(...item.evidence.map(value => '- ' + safe(value)), '');
    if (item.count > item.evidence.length && item.evidence.length) lines.push('命中 ' + item.count + ' 处，此处仅列部分。', '');
  }
  lines.push('## 发布验证', '', ...result.manual.map(value => '- [ ] ' + value), '');
  return lines.join('\n');
}

async function main() {
  if (!process.argv[2]) throw new Error('请提供解压后的交付目录。');
  const root = await fs.promises.realpath(path.resolve(process.argv[2]));
  if (!(await fs.promises.stat(root)).isDirectory()) throw new Error('请先解压交付包，再选择目录。');
  const reportRoot = path.join(toolDir, 'reports');
  await fs.promises.mkdir(reportRoot, { recursive: true });
  const result = await inspect(root);
  const report = await fs.promises.mkdtemp(path.join(reportRoot, new Date().toISOString().slice(0, 10) + '-'));
  await fs.promises.writeFile(path.join(report, 'report.md'), writeMarkdown(result));
  await fs.promises.writeFile(path.join(report, 'report.json'), JSON.stringify(result, null, 2));
  console.log(result.verdict);
  console.log(path.join(report, 'report.md'));
  process.exitCode = result.blockers ? 2 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}

