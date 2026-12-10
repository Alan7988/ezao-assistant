const softwareList=[
 ['GitHub CLI',/\bgithub\s*cli\b|^gh$/i,'https://cli.github.com/','gh'],
 ['Git',/\bgit\b/i,'https://git-scm.com/install/','git'],
 ['Codex CLI',/codex/i,'https://developers.openai.com/codex/cli/','codex'],
 ['Antigravity',/antigravity/i,'https://antigravity.google/download','agy'],
 ['Claude Code',/claude\s*code/i,'https://code.claude.com/docs/en/quickstart','claude'],
 ['ComfyUI',/comfy\s*ui/i,'https://www.comfy.org/download',''],
 ['Python',/python/i,'https://www.python.org/downloads/','python3|python|py'],
 ['Node.js',/node(?:\.js|js)\b|^node$/i,'https://nodejs.org/en/download','node'],
 ['FFmpeg',/ffmpeg/i,'https://ffmpeg.org/download.html','ffmpeg'],
 ['Tavily',/tavily/i,'https://app.tavily.com/','']
];
function softwareInfo(d={}){
 const name=String(d.name||'').trim().slice(0,100),setup=String(d.setup||'').slice(0,1200);
 const match=softwareList.find(x=>x[1].test(name));
 let url='';
 try{const u=new URL(match?.[2]||d.url);if(u.protocol==='https:'&&!u.username&&!u.password&&u.href.length<=2048)url=u.href}catch{}
 return {name:name||match?.[0]||'配套软件',setup,url,official:!!match,cmd:match?.[3]||'',host:url?new URL(url).hostname:''};
}
function softwareFor(item){
 const deps=Array.isArray(item.deps)?item.deps.filter(Boolean).map(softwareInfo):[];
 const hint=String(item.requirements||'');
 for(const [name,re,url] of softwareList){
  if((re.test(hint)||(name==='Git'&&(item.git||item.hasGit||item.localSource)))&&!deps.some(d=>d.url===url))deps.push(softwareInfo({name}));
 }
 return deps;
}
function softwareButton(d){
 const info=softwareInfo(d),btn=element('button',info.official?(/tavily/i.test(info.name)?'打开服务 ↗':'打开官网 ↗'):'打开 '+info.host+' ↗');
 btn.type='button';btn.hidden=!info.url;btn.title=info.url;
 btn.onclick=async()=>{try{await window.publish('openSoftware',{name:info.name,url:info.url})}catch(e){if(picker.open)text('ghStatus',e.message);else if($('softwareDialog').open)btn.textContent='打不开，请检查默认浏览器';else note(e.message)}};
 return btn;
}
function showSoftware(host,deps){
 host.replaceChildren();
 if(!deps.length){host.textContent='暂未填写';return}
 for(const d of deps){
  const row=element('div',''),status=element('small','正在检查…');
  row.className='softwareRow';row.append(element('strong',d.name),status,softwareButton(d));
  if(d.setup)row.append(element('small',d.setup));
  host.append(row);
  window.publish('checkSoftware',{name:d.name,url:d.url}).then(info=>{
   status.textContent=info.found===null?'请自行确认':info.found?'已找到命令':'未检测到命令';
  }).catch(()=>status.textContent='请自行确认');
 }
}
async function checkGitTools(){
 const host=$('gitTools');host.replaceChildren();
 const tools=await Promise.all(['Git','GitHub CLI'].map(name=>window.publish('checkSoftware',{name})));
 for(const d of tools.filter(d=>!d.found)){
  const row=element('div','');row.className='softwareRow missingTool';
  row.append(element('strong','未检测到 '+d.name),softwareButton(d));host.append(row);
 }
 if(host.children.length)host.append(element('small','安装后点「刷新」。仍未识别时，请完全退出并重新打开易造助手。'));
 $('ghLogin').disabled=!tools[1].found;
 return tools;
}
const $=id=>document.getElementById(id);
let state,tab='check',dirty=false,working=false,timer;
const text=(id,v)=>{$(id).textContent=v||''};
function note(s,ms=4500){
 clearTimeout(timer);text('notice',s);$('notice').hidden=!s;
 if(ms)timer=setTimeout(()=>$('notice').hidden=true,ms);
}
$('notice').onclick=()=>$('notice').hidden=true;
function element(tag,value){const el=document.createElement(tag);el.textContent=value;return el}
function dependency(d={}){
 const row=element('div','');row.className='dep';
 for(const [key,label] of [['name','软件名'],['url','官方下载网址'],['setup','安装、登录要求']]){
  const input=document.createElement('input');input.dataset.key=key;input.value=d[key]||'';input.placeholder=label;input.setAttribute('aria-label',label);row.append(input);
 }
 const remove=element('button','移除');remove.type='button';remove.onclick=()=>{row.remove();changed()};row.append(remove);
 const bar=element('div','');bar.className='softwareRow depLinks';row.append(bar);
 let revision=0;
 async function updateLink(){
  const seq=++revision;
  const dep=Object.fromEntries([...row.querySelectorAll('input')].map(i=>[i.dataset.key,i.value]));
  bar.replaceChildren();if(!dep.name&&!dep.url)return;
  const label=element('small','');bar.append(label,softwareButton(dep));
  const info=await window.publish('checkSoftware',dep).catch(()=>null);
  if(seq!==revision||!info)return;
  label.textContent=(info.found===null?'请自行确认':info.found?'已找到命令':'未检测到命令')+(info.official?' · 官方入口':info.url?' · 创作者链接':' · 请补充 HTTPS 地址');
 }
 row.addEventListener('input',updateLink);updateLink();$('deps').append(row);
}
function priceText(d){
 const labels=[['month','/月'],['year','/年'],['price',' 买断']].filter(([k])=>Number(d[k])>0).map(([k,t])=>'¥'+Number(d[k])+t);
 return labels.join(' · ')||(d.price!==''&&Number(d.price)===0?'免费':'待定价');
}
function accessFields(f){
 const a=f.elements.access.value,box=f.querySelector('.accessBox'),edit=f.elements.editable;
 const source=a==='open'||a==='paid';
 box.querySelector('.accessHelp').textContent=({
 open:'填写开源许可证名称，例如 MIT 或 Apache-2.0，并随作品提供许可证。通过 GitHub 送审时必须使用公开仓库，源码入口免费。仅公开代码不等于开源。',
 paid:'至少设置一种价格，并写明买家权限。GitHub 交付须用私有仓库。取得权益后显示入口，创作者还要单独授予仓库权限。到期不会自动撤销 GitHub 权限或删除已下载文件。',
 closed:'可以免费或收费。请只提交可运行的成品，移除不打算分发的源码和仓库地址。助手不会自动编译、加密或隐藏包内代码。'
 })[a]||'由你决定谁可以查看和修改源码。保存草稿时可以稍后选择。';
 box.querySelector('.editChoice').hidden=a!=='paid';
 edit.disabled=a!=='paid';
 if(a!=='paid')edit.checked=a==='open';
 box.querySelector('.termsLabel').hidden=!source;
 f.elements.terms.required=source;
 f.elements.source.closest('label').hidden=!source;
 if(source&&!f.elements.source.value)f.elements.source.value='.';
}
function values(){
 const f=$('form'),d=Object.fromEntries(new FormData(f));d.editable=f.elements.editable.checked;
 d.deps=[...document.querySelectorAll('.dep')].map(row=>Object.fromEntries([...row.querySelectorAll('input')].map(i=>[i.dataset.key,i.value.trim()])));
 return d;
}
function changed(e){dirty=true;$('package').hidden=true;if(e?.target?.name==='access')accessFields($('form'));refresh()}
$('form').oninput=changed;$('form').onsubmit=e=>e.preventDefault();
$('add').onclick=()=>{dependency();changed()};
function switchTab(next){
 tab=next;
 for(const key of ['check','details','delivery'])$(key).hidden=key!==tab;
 for(const b of document.querySelectorAll('nav button'))b.classList.toggle('active',b.dataset.tab===tab);
 if(tab==='delivery'){
  const d=(!dirty&&state.item.bundle?.form)||values();text('previewName',d.name||'未命名作品');text('price',priceText(d));
  text('by',[d.author,d.category,d.version,d.os].filter(Boolean).join(' · '));text('desc',d.summary||'请填写作品简介');
  text('guide',[d.guide,d.requirements].filter(Boolean).join('\n'));
 }
 refresh();document.querySelector('main').scrollTop=0;
}

function renderPlatforms(s) {
 const options = $('targets');
 options.replaceChildren();
 const previous = s.item.bundle?.target;
 const preferred = previous || (s.targets.some(t=>t.id===s.nativeTarget && t.enabled) ? s.nativeTarget : null) || (/windows/i.test(s.item.form.os) ? 'win-x64' : 'original');
 for (const target of s.targets) {
   const label = element('label','');
   const input = document.createElement('input');
   input.type='checkbox';
   input.value=target.id;
   input.disabled=!target.enabled;
   input.checked=target.enabled && target.id===preferred;
   label.append(input,document.createTextNode(target.label+(target.enabled?'':s.compatibility.native && target.id.startsWith('mac-')?' · 用原配置':' · 需适配')));
   options.append(label);
 }
 for(const panel of document.querySelectorAll('.compatibility')){
   const report=s.compatibility;
   panel.replaceChildren(element('small','macOS 兼容性 · 静态初筛'),element('h3',report.title),element('p',report.summary));
   panel.classList.toggle('port-needed',!report.native&&!report.canWrap);
   const details=element('details','');
   details.open=!report.native&&!report.canWrap;
   const list=element('ul','');
   for(const task of report.tasks)list.append(element('li',task));
   details.append(element('summary','查看适配与测试清单'),list);
   panel.append(details);
   const copy=element('button','复制 Mac 适配任务给 AI');
   copy.dataset.op='macBrief';
   const add=element('button','导入单独制作的 Mac 版');
   add.dataset.op='import';
   panel.insertBefore(copy,details);panel.insertBefore(add,details);panel.append(element('small','导入独立文件夹。已有 .command、.sh、.dmg 或 .pkg 时，核对入口并选「按项目原配置」。本检查不执行程序，保存并复检后更新。'));
 }
 $('versions').replaceChildren(...s.packages.map(pkg=>{
   const button=element('button',(pkg.form?.os||s.item.form.os)+(pkg.target?'':' · 旧版')+(pkg.submitted?' · 已送审':''));
   button.dataset.op='choosePackage';
   button.dataset.id=pkg.sha;
   button.setAttribute('aria-pressed',String(pkg.zip===s.item.bundle?.zip));
   return button;
 }));
}
const infoLabels={name:'作品名称',author:'创作者',category:'分类',summary:'商品简介',version:'版本',os:'支持系统',entry:'启动文件',guide:'使用说明',requirements:'AI 与费用'};
function suggest(hints,initial){
 const form=$('form'),filled=[];
 form.querySelectorAll('.suggestion').forEach(e=>e.remove());
 for(const [key,{text:value,auto}] of Object.entries(hints)){
  const input=form.elements.namedItem(key);
  if(!input||!infoLabels[key]||input.value===value)continue;
  if((!initial&&!input.value.trim())||(initial&&auto&&!state.item.bundle)){
   input.value=value;filled.push(infoLabels[key]);continue;
  }
  const box=element('div','');box.className='suggestion';box.dataset.field=key;
  const use=element('button','采用建议');use.type='button';
  box.append(element('small',infoLabels[key]+'建议　'+value),use);
  (input.closest('.pair')||input.closest('label')).after(box);
  use.onclick=()=>{input.value=value;box.remove();changed()};
 }
 const gaps=Object.keys(infoLabels).filter(k=>!form.elements.namedItem(k).value.trim()).map(k=>infoLabels[k]);
 text('infoStatus',(filled.length?'已预填'+filled.join('、')+'，核对后保存。':'已保留现有内容。')+(gaps.length?'还需填写'+gaps.join('、')+'。':'')+' 定价和源码授权由你决定。');
 if(!initial&&filled.length)changed();
}
$('recognize').onclick=async()=>{
 const id=state.item.id;
 try{
  const hints=await window.publish('recognize',{});
  if(state.item?.id===id){suggest(hints,false);note('已重新读取项目，已有内容可逐项选择是否替换。')}
 }catch(e){note(e.message)}
};
function renderProjects(s){
 const rows=s.items.map(project=>{
  const row=element('div','');
  row.className='projectRow';
  const select=element('button',project.name);
  icon(select,'box');
  select.title=project.name;
  select.dataset.op='select';
  select.dataset.id=project.id;
  select.classList.toggle('active',project.id===s.item?.id);
  const remove=element('button','删除');
  remove.className='sidebarRemove';
  remove.dataset.op='sidebarRemove';
  remove.dataset.id=project.id;
  remove.title='从本机发布列表删除「'+project.name+'」';
  remove.setAttribute('aria-label',remove.title);
  row.append(select,remove);
  return row;
 });
 $('projects').replaceChildren(...rows);
}
function render(s){
 state=s;dirty=false;
 const item=s.item;
 $('removeDraft').hidden=!s.canRemove;$('removeDraft').dataset.id=item?.id||'';
 renderProjects(s);
 $('empty').hidden=!!item;$('project').hidden=!item;text('crumb',item?' /　'+item.form.name:'');if(!item)return;
 $('gitVersion').hidden=!item.gitSource;
 if(item.gitSource){text('gitCommit','GitHub · '+item.gitSource.repo.split('/').slice(-2).join('/')+' · '+item.gitSource.commit.slice(0,12));$('gitSubmit').hidden=!!item.gitSubmitted}
 renderPlatforms(s);const r=item.report,d=item.form;
 text('title',d.name);text('avatar',Array.from(d.name||'易')[0]);if(s.art){const img=new Image();img.alt='';img.onload=()=>{if(state===s)$('avatar').replaceChildren(img)};img.src=s.art}text('meta',[d.version,d.os,d.category].filter(Boolean).join('　·　'));text('path',item.dir);$('folder').title=item.dir;
 const review=r.findings.filter(x=>x.level==='核验').length;
 text('verdict',r.blockers?'有 '+r.blockers+' 类问题阻止打包':'未发现阻塞项');
 text('counts',r.files+' 个文件　·　'+review+' 类待人工核验');
 text('excludedLabel','导入时排除的内容　'+item.excluded.length+' 项');text('excluded',item.excluded.join('\n')||'没有命中排除规则');
 $('filter').value='';findings();$('manual').replaceChildren(...r.manual.map(v=>element('p',v)));
 for(const [k,v] of Object.entries({month:'',year:'',access:'',terms:'',...d})){
  const el=$('form').elements.namedItem(k);if(!el)continue;
  if(el.type==='checkbox')el.checked=v;else el.value=v;
 }
 suggest(s.hints||{},true);
 accessFields($('form'));$('deps').replaceChildren();d.deps.forEach(dependency);
 $('package').hidden=!item.bundle;
 if(item.bundle){
  const b=item.bundle;text('packageInfo',(b.submitted?'已提交本地审核':'候选包已生成')+' · '+b.files+' 个文件 · '+(b.size/1048576).toFixed(2)+' MB\n'+b.zip+'\nSHA-256  '+b.sha);
  $('send').hidden=!!b.submitted;
 }
 switchTab(tab);
}
async function execute(op,b={}){
 if(working)return;
 if(op==='build'){
  b.targets=[...document.querySelectorAll('#targets input:checked')].map(input=>input.value);
  if(!b.targets.length){note('请选择至少一个发行平台');return}
 }
 if(op==='select'&&b.id===state?.item?.id){showShelf(false);return}
 if(op==='gitSubmit'&&!$('form').elements.access.value){switchTab('details');$('form').elements.access.focus();note('请先选择谁能拿到源码。');return}
 if(op==='gitSubmit'&&dirty){note('请先保存作品资料再提交。');return}
 if(dirty&&['scan','select','import','gitImport'].includes(op)){
  if(!confirm('作品资料尚未保存。继续会重新读取副本并放弃表单改动。需要保留时请先保存。'))return;
 }
 working=true;document.querySelector('.layout').inert=true;
 note(({gitImport:'正在从 GitHub 拉取所选版本并检测…',build:'正在检查、打包并解压校验…',submit:'正在准备本地送审…',import:'请选择工作台，随后会生成副本并检查…'})[op]||'正在处理…',0);
 try{
  if(op.startsWith('shelf')){await libraryAction(op,b);return}
  const s=await window.publish(op,b);
  if(s.canceled){note('');return}
  if(op==='macBrief'){note('已复制。请用自己的编程 AI 打开项目，粘贴任务并另存 Mac 版。');return}
  if(op==='copy'){note('已复制检查说明。请打开自己的 AI，导入发行副本后粘贴。');return}if(['folder','zip','market'].includes(op)){note('');return}
  if(op==='removeDraft'||op==='sidebarRemove'){
   if(state.item?.id===s.item?.id){
    state.items=s.items;
    renderProjects(state);
   }else{
    const keepShelf=!$('shelf').hidden;
    tab='check';
    render(s);
    showShelf(keepShelf||!s.item);
   }
   note('已从本机发布列表删除，文件已保留。');
   return;
  }
  if(['gitImport','import','select','scan'].includes(op))tab='check';
  if(op==='save')tab=s.item.report.blockers?'check':'details';
  if(op==='build'||op==='choosePackage')tab='delivery';
  render(s);
  showShelf(false);
  if(op==='state'){await libraryAction('shelfScan',{});return}
  if(op==='build'||op==='choosePackage')$('package').scrollIntoView({block:'center'});
  note(({gitSubmit:'GitHub 版本已进入本地审核队列',scan:'已重新读取副本并完成检查',save:'已保存并复检',build:'发行包已生成',submit:s.item?.bundle?.submitted?'已进入本地审核队列':'已取消'})[op]||'');
 }catch(e){
  if(['build','save','submit'].includes(op)){
   const s=await window.publish('state');
   if(s.item){if(!dirty||JSON.stringify(s.item.form)===JSON.stringify(values()))render(s);else{state=s;refresh()}}
  }
  note(e.message.replace(/^Error invoking remote method 'publish': Error: /,''),12000);
 }finally{working=false;document.querySelector('.layout').inert=false}
}
document.onclick=e=>{
 const b=e.target.closest('button');if(!b||working)return;
 if(b.dataset.tab)return switchTab(b.dataset.tab);
 const op=b.dataset.op;if(!op)return;
 if(op==='gitImport'||op==='gitUpload'){picker.dataset.entry=b.dataset.id||'';picker.showModal();showMode(op==='gitUpload');return}
 execute(op,['save','build'].includes(op)?values():{id:b.dataset.id,name:b.dataset.name});
};
const icons={box:'M3 7l9-5 9 5v10l-9 5-9-5z M3 7l9 5 9-5M12 12v10M7 5l9 5',folder:'M2 6h8l2 3h10v11H2z',scan:'M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5M7 12l3 3 7-7',refresh:'M20 9a8 8 0 1 0 0 6M20 3v6h-6',edit:'M4 16L17 3l4 4-13 13-5 1zM14 6l4 4',copy:'M8 8h12v13H8zM4 16V3h12',plus:'M12 4v16M4 12h16',external:'M5 19L19 5M7 5h12v12',shield:'M12 2l9 4v6q-1 7-9 10-8-3-9-10V6zM8 12l3 3 5-6',spark:'M10 4q1 8 8 9-7 1-8 9-1-8-8-9 7-1 8-9M19 1v6m-3-3h6'};
function icon(el,key){el.insertAdjacentHTML('afterbegin','<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[key]+'"/></svg>')}
document.querySelectorAll('[data-i]').forEach(el=>icon(el,el.dataset.i));
function findings(){
 const i=state.item,r=i.report,host=$('findings');host.replaceChildren();
 for(const f of r.findings){
  if($('filter').value&&$('filter').value!==f.level)continue;
  const card=element('details',''),head=element('summary',f.title==='存在未覆盖的文件内容'?'这些内容需要人工检查':f.title),tag=element('span',f.level+' · '+f.count+' 项');
  tag.className=f.level==='阻塞'?'bad':'review';head.append(tag);card.append(head,element('p',f.action));card.open=f.level==='阻塞';
  if(f.evidence.length)card.append(element('pre',f.evidence.join('\n')));host.append(card);
 }
 if(!host.children.length)host.append(element('p','没有匹配的检查项。'));
}
$('filter').onchange=findings;
const fields={name:'作品名称',author:'创作者',category:'分类',summary:'商品简介',version:'版本',os:'支持系统',entry:'启动文件',guide:'使用说明',requirements:'AI 与费用说明'};
function refresh(){
 const i=state?.item;if(!i)return;
 const d=values(),r=i.report,b=dirty?null:i.bundle,blocked=!!r.blockers;
 const missing=Object.keys(fields).filter(k=>!d[k].trim());
 const price=priceText(d);
 if(price==='待定价')missing.push('price');
 for(const k of ['month','year','price'])if(!$('form').elements[k].validity.valid)missing.push(k);
 if(!d.access)missing.unshift('access');
 if(['open','paid'].includes(d.access)){
  if(!d.terms.trim())missing.push('terms');
  if(!d.source.trim())missing.push('source');
 }
 if(d.access==='paid'&&![d.month,d.year,d.price].some(v=>Number(v)>0))missing.push('price');
 $('gitSubmit').hidden=!!i.gitSubmitted||d.access==='closed';
 if(i.gitSource)text('gitCommit',d.access==='closed'?'闭源交付 · 请核对成品内容后通过发行包送审':'GitHub · '+i.gitSource.repo.split('/').slice(-2).join('/')+' · '+i.gitSource.commit.slice(0,12));
 const label=fields[missing[0]]||({access:'源码交付方式',terms:'许可证或授权条款'})[missing[0]]||(missing[0]==='source'?'源码位置':'定价');
 text('price',price);text('livePrice',price);text('liveName',d.name||'未命名作品');text('liveDesc',d.summary||'填写简介后在这里预览');text('liveMeta',[d.author,d.category,d.os,({open:'开源',paid:'付费源码',closed:'闭源'})[d.access]||'待选择源码授权'].filter(Boolean).join(' · '));
 showSoftware($('software'),softwareFor((!dirty&&i.bundle?.form)||d));
 $('live').hidden=tab!=='details';text('saved',dirty?'未保存':'');
 $('package').hidden=!b;
 const steps=[['检查副本',blocked?r.blockers+' 类阻塞':'未发现阻塞','check',!blocked],['作品资料',missing.length?'待完善 '+missing.length+' 项':dirty?'待保存':'必填项已填写','details',!missing.length&&!dirty],['生成发行包',b?'已生成 ZIP':'等待打包','delivery',!!b],['本地审核',b?.submitted?'已提交':b?'等待提交':'尚未提交','delivery',!!b?.submitted]];
 $('steps').replaceChildren(...steps.map(([name,status,target,done],idx)=>{const el=element('button',''),num=element('b',done?'✓':idx+1);num.className=done?'done':steps.findIndex(x=>!x[3])===idx?'current':'';el.dataset.tab=target;el.append(num,element('span',name),element('small',status));return el}));
 const next=$('next');let fn,hint;
 if(tab==='details'&&dirty&&!missing.length){next.textContent='保存并复检';fn=()=>execute('save',values());hint='保存会更新发行副本。资料改变后需要重新打包。'}
 else if(blocked){next.textContent='查看阻塞项';fn=()=>{switchTab('check');$('filter').value='阻塞';findings();$('findings').scrollIntoView()};hint='修复副本后，请重新检查。'}
 else if(missing.length){next.textContent='完善'+label+' →';fn=()=>{switchTab('details');$('form').elements.namedItem(missing[0]).focus()};hint='打包前请核对'+label+'。可在表单底部保存未完成的资料。'}
 else if(i.gitSource&&d.access!=='closed'&&!i.gitSubmitted&&!dirty&&tab==='details'){next.textContent='提交 GitHub 版本审核';fn=()=>execute('gitSubmit');hint='送审前会核对仓库可见性。也可在发行页单独制作成品包。'}
 else if(tab!=='delivery'){next.textContent=b?'查看发行包 →':'预览并打包 →';fn=()=>switchTab('delivery');hint='核对买家看到的资料和使用要求。'}
 else if(!b){next.textContent='打包所选版本';fn=()=>execute('build',values());hint='仅在本机生成 ZIP。'}
 else if(!b.submitted){next.textContent='送审 · '+(b.form?.os||d.os);fn=()=>execute('submit');hint='在发行文件中选择版本，测试后逐个送审。'}
 else{next.textContent='定位发行包';fn=()=>execute('zip');hint='已提交本地审核，可在创作者中心查看。'}
 next.onclick=fn;text('hint',hint);
}
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=false}});

let shelfData,showHidden=false;
function showShelf(visible){
 $('shelf').hidden=!visible;
 $('project').hidden=visible||!state?.item;
 $('empty').hidden=visible||!!state?.item;
 $('shelfHome').classList.toggle('chosen',visible);
 text('area',visible?'我的工作台':'发布工作区');
 text('crumb',visible?'':state?.item?' /　'+state.item.form.name:'');
 document.querySelector('main').scrollTop=0;
}
function githubMark(el){
 el.insertAdjacentHTML('afterbegin','<svg class="ghMark" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M12 .3a12 12 0 0 0-3.79 23.39c.6.11.82-.26.82-.58v-2.24c-3.34.73-4.04-1.42-4.04-1.42-.55-1.39-1.34-1.76-1.34-1.76-1.09-.75.08-.73.08-.73 1.21.09 1.85 1.24 1.85 1.24 1.07 1.84 2.81 1.31 3.5 1 .11-.78.42-1.31.76-1.61-2.66-.3-5.46-1.33-5.46-5.93 0-1.31.47-2.38 1.24-3.22-.12-.3-.54-1.52.12-3.18 0 0 1.01-.32 3.3 1.23a11.5 11.5 0 0 1 6 0c2.29-1.55 3.3-1.23 3.3-1.23.66 1.66.24 2.88.12 3.18.77.84 1.24 1.91 1.24 3.22 0 4.61-2.8 5.62-5.48 5.92.44.38.82 1.1.82 2.22v3.31c0 .32.22.7.83.58A12 12 0 0 0 12 .3Z"/></svg>');
}
document.querySelectorAll('[data-op=gitUpload],[data-op=gitImport],#githubDialog h2').forEach(githubMark);
function shelfButton(label,op,id){
 const button=element('button',label);
 button.dataset.op=op;button.dataset.id=id;
 return button;
}
function drawShelf(){
 const data=shelfData;
 if(!data)return;
 const query=$('shelfSearch').value.trim().toLowerCase();
 const visible=data.groups.filter(g=>!g.hidden);
 const hidden=data.groups.length-visible.length;
 text('shelfCount',visible.length+' 个工作台 · 按本机找到的版本显示');
 text('hiddenToggle',showHidden?'返回全部':'已移除（'+hidden+'）');
 $('hiddenToggle').hidden=!hidden&&!showHidden;
 const sources=$('sources');sources.replaceChildren();
 for(const dir of data.roots){
   const row=element('p',dir+' ');
   if(data.custom.includes(dir))row.append(shelfButton('停止扫描此目录','shelfForget',dir));
   sources.append(row);
 }
 for(const warning of data.warnings)sources.append(element('p',warning));
 const host=$('shelfCards');host.replaceChildren();
 for(const group of data.groups){
   if(group.hidden!==showHidden||!(group.name+group.category).toLowerCase().includes(query))continue;
   const card=element('section',''),head=element('div','');head.className='shelfHead';
   const badge=element('span',group.name.slice(0,1));
   badge.className='localBadge';
   if(group.icon){
     const img=new Image();
     img.alt='';
     img.onerror=()=>img.replaceWith(badge);
     img.src=group.icon;
     head.append(img);
   }else head.append(badge);
   const title=element('div','');title.append(element('h3',group.name),element('small',group.category));head.append(title);
   card.append(head);
   if(showHidden){card.append(shelfButton('恢复显示','shelfRestore',group.key));host.append(card);continue}
   const actions=element('div','');actions.className='launchers';
   const choices=element('div','');choices.className='versionChoices';choices.hidden=true;
   const modes=[...new Set(['Windows','Mac','网页版',...group.launchers.map(e=>e.mode)])];
   for(const mode of modes){
     const list=group.launchers.filter(e=>e.mode===mode&&e.exists);
     if(!list.length)continue;
     const first=list[0];
     if(list.length===1&&first.sourceOnly){
       const btn=shelfButton(mode+' 源码','gitUpload',first.id);btn.title='选择此版本上传 · '+first.dir;actions.append(btn);continue;
     }
     if(!first.reveal&&(mode!=='Mac'||list.length===1)){
       const button=shelfButton(mode,'shelfLaunch',first.id);
       button.title='启动 · '+first.file;
       if(!actions.children.length)button.className='dark';
       actions.append(button);continue;
     }
     const button=element('button',mode+' ▾');button.title='查看版本文件';
     button.setAttribute('aria-expanded','false');
     button.onclick=()=>{
       const close=!choices.hidden&&choices.dataset.mode===mode;
       for(const other of actions.querySelectorAll('[aria-expanded]'))other.setAttribute('aria-expanded','false');
       choices.hidden=close;choices.dataset.mode=mode;choices.replaceChildren();
       if(close)return;
       button.setAttribute('aria-expanded','true');
       choices.append(element('small',mode+' · 选择版本或上传源码'));
       for(const entry of list){
         const chip=mode!=='Mac'?'':/arm64|apple[- ]silicon/i.test(entry.filename)?'Apple 芯片':/x64|intel/i.test(entry.filename)?'Intel':/universal/i.test(entry.filename)?'通用':'';
         const tags=[entry.privatePack?'私人包，请勿外发':'',chip,/test|测试/i.test(entry.filename)?'测试版':''].filter(Boolean);
         const pick=shelfButton(tags.join(' · ')||entry.filename,'shelfLaunch',entry.id);
         pick.title=entry.file;choices.append(pick);if(entry.archive)choices.append(shelfButton('上传此版本','gitUpload',entry.id));
         if(tags.length)choices.append(element('small',entry.filename));
       }
     };
     actions.append(button);
   }
   if(!actions.children.length)actions.append(element('small','未找到可用入口，请检查工作台管理。'));
   const details=element('details','');details.append(element('summary','工作台管理'));

   for(const entry of group.launchers){
     details.append(element('p',entry.mode+(entry.privatePack?' · 私人包':'')+' · '+entry.file),shelfButton(entry.sourceOnly?'查看源码':entry.reveal?'定位文件':'启动','shelfLaunch',entry.id),shelfButton('打开目录','shelfFolder',entry.id));
     if(entry.archive)details.append(shelfButton('上传此版本到 GitHub','gitUpload',entry.id));
     if(!entry.archive)details.append(shelfButton('从此目录准备发布','import',entry.id),shelfButton('上传到 GitHub','gitUpload',entry.id));
     if(entry.linked){const unlink=shelfButton('取消关联','shelfUnlink',entry.id);unlink.dataset.name=group.name;details.append(unlink)}
   }
   details.append(shelfButton('关联 Mac 源码','shelfLinkMac',group.name),shelfButton('关联 Windows 源码','shelfLinkWindows',group.name));
   details.append(shelfButton('从列表移除，保留文件','shelfHide',group.key));
   const source=group.launchers.find(e=>e.exists&&!e.archive)||group.launchers.find(e=>e.exists);
   if(source)actions.append(shelfButton('上传到 GitHub','gitUpload',source.id));
   card.append(actions,choices,details);card.querySelectorAll('[data-op=gitUpload]').forEach(githubMark);host.append(card);
 }
 if(!host.children.length)host.append(element('p',showHidden?'没有已移除的工作台。':'没有匹配的工作台。可以添加存放项目或快捷方式的目录。'));
}
$('shelfSearch').oninput=drawShelf;
$('hiddenToggle').onclick=()=>{showHidden=!showHidden;drawShelf()};
async function libraryAction(op,b){
 const result=await window.publish(op,b);
 if(result){shelfData=result;drawShelf();showShelf(true)}
 note('');
}

window.onInstalled(async()=>{
 if(!$('shelf').hidden&&!working)await libraryAction('shelfScan',{});
 else note('工作台已安装，进入「我的工作台」即可查看。');
});
const picker=$('githubDialog');
let requestNumber=0;
function choices(id,rows){
 const select=$(id);
 select.replaceChildren(...rows.map(row=>{
  const option=element('option',row.label);
  option.value=row.value;
  if(row.default)option.selected=true;
  if(row.branch)option.dataset.branch=row.branch;
  return option;
 }));
 select.disabled=!rows.length;
}
async function refreshGithub(level){
 const request=++requestNumber;
 const login=$('ghAccount').value,repo=$('ghRepo').value;
 $('ghImport').disabled=true;
 choices('ghVersion',[]);
 if(level!=='versions')choices('ghRepo',[]);
 text('ghStatus','正在读取 GitHub…');
 try{
  if(level==='accounts'){
   const accounts=await window.publish('ghAccounts',{});
   if(request!==requestNumber)return;
   text('ghLogin',accounts.length?'切换 GitHub 账号':'登录 GitHub');
  choices('ghAccount',accounts.map(a=>({label:a.login,value:a.login,default:a.login===login})));
   if(!accounts.length){text('ghStatus',$('gitTools').children.length?'请先补齐上方工具，再刷新。':'请点击「登录 GitHub」完成账号授权。');return}
   return refreshGithub('repos');
  }
  if(level==='repos'){
   const repos=await window.publish('ghRepos',{login});
   if(request!==requestNumber)return;
   choices('ghRepo',repos.map(r=>({label:r.name+(r.private?' · 私有':' · 公开'),value:r.name,branch:r.branch,default:r.name===repo})));
   if(!repos.length){text('ghStatus','此账号暂无可读取的仓库。');return}
   return refreshGithub('versions');
  }
  const versions=await window.publish('ghVersions',{login,repo});
  if(request!==requestNumber)return;
  const preferred=$('ghRepo').selectedOptions[0]?.dataset.branch;
  choices('ghVersion',versions.map(v=>({label:v.type+' · '+v.name+' · '+v.commit.slice(0,10),value:v.commit,branch:v.name,default:v.type==='分支'&&v.name===preferred})));
  $('ghImport').disabled=!versions.length;
  text('ghStatus',versions.length?'助手会取回所选提交，创建本机副本并检测。':'仓库暂无可导入的版本。');
 }catch(e){if(request===requestNumber)text('ghStatus',e.message)}
}
$('ghAccount').onchange=()=>refreshGithub('repos');
$('ghRepo').onchange=()=>refreshGithub('versions');
$('ghRefresh').onclick=()=>refreshGithub('accounts');
$('ghClose').onclick=()=>picker.close();
$('ghLogin').onclick=async()=>{
 $('ghLogin').disabled=true;
 try{
  let status=await window.publish('ghLogin',{});
  while(picker.open){
   text('ghStatus',[status.message,status.code].filter(Boolean).join('  '));
   if(!status.pending)break;
   await new Promise(resolve=>setTimeout(resolve,1200));
   status=await window.publish('ghStatus',{});
  }
  if(status.success&&picker.open)showMode(!$('uploadPanel').hidden);
 }catch(e){text('ghStatus',e.message)}
 finally{$('ghLogin').disabled=false}
};
$('ghImport').onclick=()=>{
 const data={remote:true,login:$('ghAccount').value,repo:$('ghRepo').value,commit:$('ghVersion').value,branch:$('ghVersion').selectedOptions[0]?.dataset.branch};
 picker.close();
 execute('gitImport',data);
};
let uploadKey='',uploadDir='',uploaded=null,uploadBusy=false;
function resetUpload(){
 uploadKey='';
 $('uploadReview').hidden=true;
 $('uploadPush').disabled=true;
 $('uploadDone').hidden=true;
}
async function uploadAction(fn){
 if(uploadBusy)return;
 uploadBusy=true;
 $('githubDialog').inert=true;
 try{await fn()}catch(e){text('ghStatus',e.message)}
 finally{uploadBusy=false;$('githubDialog').inert=false}
}
function showMode(upload){
 checkGitTools().catch(e=>text('ghStatus',e.message));
 setMulti(false);
 ++requestNumber;
 $('remotePanel').hidden=upload;
 $('uploadPanel').hidden=!upload;
 $('uploadMode').classList.toggle('dark',upload);
 $('remoteMode').classList.toggle('dark',!upload);
 resetUpload();
 text('ghStatus','');
 if(!upload)refreshGithub('accounts');
 else uploadAction(async()=>{
  clearSource();
  shelfData=await window.publish('shelfScan',{});drawShelf();
  const rows=shelfData.groups.filter(g=>!g.hidden).flatMap(g=>{
   const list=g.launchers.filter(e=>e.exists&&!e.archive).filter((e,i,all)=>all.findIndex(x=>x.mode===e.mode&&x.dir===e.dir)===i);
   return list.map(e=>({label:g.name+' · '+e.mode+(e.sourceOnly?' 源码':'')+(e.archive||list.filter(x=>x.mode===e.mode).length>1?' · '+e.filename:''),group:g,entry:e,value:e.id,default:e.id===picker.dataset.entry}));
  });
  choices('uploadShelf',[{label:rows.length?'选择要上传的工作台':'暂无可选工作台，请另选源码目录',value:''},...rows]);
  drawSourceTiles(rows);
  const accounts=await window.publish('ghAccounts',{});
  text('ghLogin',accounts.length?'切换 GitHub 账号':'登录 GitHub');
  choices('ghAccount',accounts.map(a=>({label:a.login,value:a.login})));
  const bound=(await window.publish('uploadBindings',{})).map((b,index)=>({...b,index})).filter(b=>!/[.]zip$/i.test(b.dir));
  choices('uploadBound',[{label:'选择已关联的工作台',value:''},...bound.map((b,i)=>({label:b.login+'/'+b.name,value:String(b.index)}))]);
  $('uploadBound').hidden=!bound.length;
  if($('uploadShelf').value)await selectSource(null,true);
  if(!accounts.length)text('ghStatus',$('gitTools').children.length?'请先补齐上方工具，再刷新。':'请点击「登录 GitHub」完成账号授权。');
 });
}
$('uploadMode').onclick=()=>showMode(true);
$('remoteMode').onclick=()=>showMode(false);
$('ghAccount').onchange=()=>{if($('uploadPanel').hidden)refreshGithub('repos');else if(multi)invalidateBatch();else if(uploadDir)uploadAction(previewSource);else resetUpload()};
$('ghRefresh').onclick=()=>showMode(!$('uploadPanel').hidden);
$('ghLinkGo').onclick=async()=>{
 const raw=$('ghLink').value.trim().replace(/\/$/,'').replace(/\.git$/i,'');
 const match=raw.match(/^(?:https:\/\/github\.com\/|git@github\.com:)?([a-z0-9-]+\/[\w.-]+)$/i);
 if(!match){text('ghStatus','请粘贴 GitHub 仓库首页链接，或输入 账号/仓库名。');return}
 const repo=match[1];
 choices('ghRepo',[{label:repo,value:repo}]);
 await refreshGithub('versions');
};
function markSource(){
 for(const tile of $('sourceTiles').querySelectorAll('button'))tile.setAttribute('aria-pressed',String(multi?queue.has(tile.value):tile.value===$('uploadShelf').value));
 for(const box of $('sourceTiles').children)box.classList.toggle('selected',!!box.querySelector('[aria-pressed=true]'));
}
function drawSourceTiles(rows){
 const host=$('sourceTiles');
 host.replaceChildren();
 if(!rows.length)host.textContent='没有可选工作台，请另选源码目录。';
 for(const group of new Set(rows.map(r=>r.group))){
  const box=element('div',''),head=element('div',''),buttons=element('div',''),fallback=element('span',group.name.slice(0,1));
  box.className='sourceGroup';head.className='sourceHead';buttons.className='sourceVersions';
  box.setAttribute('role','group');box.setAttribute('aria-label',group.name);
  fallback.className='tileFallback';fallback.setAttribute('aria-hidden','true');
  if(group.icon){
   const img=new Image();img.alt='';img.onerror=()=>img.replaceWith(fallback);img.src=group.icon;head.append(img);
  }else head.append(fallback);
  head.append(element('strong',group.name));box.append(head,buttons);host.append(box);
  for(const {entry,label} of rows.filter(r=>r.group===group)){
   const tile=element('button',label.slice(group.name.length+3));
   tile.type='button';tile.value=entry.id;tile.title=entry.dir;
   tile.setAttribute('aria-label',label);buttons.append(tile);
   tile.onclick=()=>{if(multi)return uploadAction(()=>toggleItem(tile.value));$('uploadShelf').value=entry.id;$('uploadShelf').dispatchEvent(new Event('change'))};
  }
  head.onclick=()=>buttons.firstElementChild?.click();
 }
 markSource();
 if(picker.dataset.entry)host.querySelector('button[aria-pressed=true]')?.scrollIntoView({block:'nearest'});
}
function clearSource(){
 resetUpload();uploadDir='';text('uploadPath','');$('uploadName').value='';text('ghStatus','');
}
async function selectSource(index,fromShelf,chooseZip=false){
 const id=picker.dataset.entry;
 if(fromShelf&&!id){clearSource();return}
 if(fromShelf||Number.isInteger(index))clearSource();
 const result=await window.publish('uploadSelect',{index,id,fromShelf,chooseZip});
 if(!result)return;
 clearSource();
 if(!fromShelf){$('uploadShelf').value='';markSource();picker.dataset.entry=''}
 if(!Number.isInteger(index))$('uploadBound').value='';
 uploadDir=result.dir;
 text('uploadPath',(result.archive?'提取 ZIP 源码 · ':'上传目录 · ')+uploadDir);
 $('uploadName').value=result.name;
 if(result.login&&Array.from($('ghAccount').options).some(o=>o.value===result.login))$('ghAccount').value=result.login;
 await previewSource();
}
$('uploadShelf').onchange=()=>{
 markSource();
 picker.dataset.entry=$('uploadShelf').value;$('uploadBound').value='';
 uploadAction(()=>selectSource(null,true));
};
$('uploadBound').onchange=()=>{if($('uploadBound').value!=='')uploadAction(()=>selectSource(Number($('uploadBound').value),false))};

$('uploadChoose').onclick=()=>uploadAction(()=>selectSource(null,false));
$('uploadName').oninput=resetUpload;
$('uploadPreview').onclick=()=>uploadAction(previewSource);
async function previewSource(){
 resetUpload();
 if(!uploadDir)throw Error('请先选择本地工作台。');
 const login=$('ghAccount').value;
 if(!login)throw Error('请先登录 GitHub。');
 text('ghStatus','正在检查文件和忽略规则…');
 const p=await window.publish('uploadPreview',{login,name:$('uploadName').value.trim()});
 uploadKey=p.key;
 text('uploadTarget',(p.update?'更新私有仓库 ':'新建私有仓库 ')+p.repo+' · main');
 text('uploadChanges',(p.warning?p.warning+'\n\n':'')+p.changes);
 text('uploadFiles',p.files.join('\n'));
 text('uploadExcluded',p.excluded.join('\n')||'无');
 text('uploadCount','全部上传文件（'+p.files.length+'）');
 text('excludedCount','已跳过（'+p.excluded.length+'）');
 text('uploadPush',p.update?'确认同步到 GitHub':'创建私有仓库并上传');
 $('uploadReview').hidden=false;
 $('uploadPush').disabled=false;
 text('ghStatus',p.warning||(/\.zip$/i.test(uploadDir)?'仅上传筛选后的源码。请核对跳过的文件，缺少运行依赖时需另行补齐。':'请核对文件，尤其是账号配置、私人素材和标记为 D 的删除项。'));
}
$('uploadPush').onclick=()=>uploadAction(async()=>{
 text('ghStatus','正在上传并核对远端提交…');
 $('uploadPush').disabled=true;
 uploaded=await window.publish('uploadPush',{key:uploadKey});
 $('uploadReview').hidden=true;
 $('uploadDone').hidden=false;
 text('uploadUrl','https://github.com/'+uploaded.repo);
 text('ghStatus','已上传到私有仓库 · '+uploaded.commit.slice(0,10));
});
$('copyRepo').onclick=async()=>{
 await navigator.clipboard.writeText($('uploadUrl').textContent);
 text('ghStatus','仓库链接已复制');
};
$('publishUpload').onclick=()=>{
 picker.close();
 execute('gitImport',{...uploaded,remote:true});
};
picker.addEventListener('cancel',e=>{if(uploadBusy)e.preventDefault()});
picker.addEventListener('close',()=>{++requestNumber;window.publish('uploadDiscard',{}).catch(()=>{})});

let multi=false;
const queue=new Map();
function invalidateBatch(){
 $('batchPush').hidden=true;
 for(const item of queue.values()){item.key=null;item.report.textContent=item.done||''}
 text('ghStatus','');
}
function setMulti(on){
 multi=on;queue.clear();$('batchList').replaceChildren();invalidateBatch();
 $('singlePanel').hidden=on;$('batchPanel').hidden=!on;
 text('batchToggle',on?'返回单个上传':'批量上传');
 $('batchToggle').setAttribute('aria-pressed',String(on));
 markSource();batchCount();
}
function batchCount(){
 text('batchPreview','检查所选工作台（'+queue.size+'）');
 $('batchPreview').disabled=!queue.size;
}
$('batchToggle').onclick=()=>uploadAction(async()=>{
 const id=$('uploadShelf').value;
 await window.publish('uploadDiscard',{});
 clearSource();setMulti(!multi);
 if(multi&&id)await toggleItem(id);
 else if(!multi&&id){picker.dataset.entry=id;await selectSource(null,true)}
});
async function toggleItem(id){
 invalidateBatch();
 if(queue.has(id)){queue.get(id).row.remove();queue.delete(id)}
 else{
  const result=await window.publish('uploadSelect',{fromShelf:true,id});
  if([...queue.values()].some(x=>x.dir===result.dir))throw Error('这个源码目录已选中。');
  const row=element('div',''),input=element('input',''),report=element('div','');
  row.className='batchRow';
  const title=Array.from($('uploadShelf').options).find(o=>o.value===id).text;
  input.value=result.name;input.maxLength=90;input.oninput=invalidateBatch;
  const label=element('label','私有仓库名称');label.append(input);
  row.append(element('strong',title),element('p',result.dir),label,report);
  $('batchList').append(row);
  queue.set(id,{row,input,report,dir:result.dir,title});
 }
 markSource();batchCount();
}
$('batchPreview').onclick=()=>uploadAction(async()=>{
 invalidateBatch();await window.publish('uploadDiscard',{});
 const login=$('ghAccount').value;
 if(!login)throw Error('请先登录 GitHub。');
 const names=[...queue.values()].map(x=>x.input.value.trim().toLowerCase());
 if(new Set(names).size!==names.length)throw Error('每个工作台需要不同的仓库名，请修改重名项。');
 let ready=0;
 for(const [id,x] of queue){
  if(x.done)continue;
  text('ghStatus','正在检查 '+x.title);
  try{
   const source=await window.publish('uploadSelect',{fromShelf:true,id});
   if(source.dir!==x.dir)throw Error('目录已变化，请重新选择。');
   const p=await window.publish('batchPreview',{login,name:x.input.value.trim()});
   const details=element('details','');
   details.append(element('summary','查看变更和文件清单（'+p.files.length+' 个文件）'),element('pre',p.changes+'\n\n'+p.files.join('\n')+'\n\n已跳过\n'+p.excluded.join('\n')));
   x.report.append(element('strong',(p.update?'同步 ':'新建 ')+p.repo),details);
   if(p.warning)x.report.prepend(element('p',p.warning));
   x.key=p.key;ready++;
  }catch(e){x.report.textContent=e.message}
 }
 $('batchPush').hidden=!ready;
 text('batchPush','确认上传 '+ready+' 个工作台');
 text('ghStatus',ready+' 个可上传。请逐项核对文件，未通过检查的项目会跳过。');
});
$('batchPush').onclick=()=>uploadAction(async()=>{
 $('batchPush').hidden=true;
 let ok=0,failed=0;
 for(const x of queue.values()){
  if(!x.key)continue;
  text('ghStatus','正在上传 '+x.title);
  try{
   const p=await window.publish('batchPush',{key:x.key});
   x.done='已上传 · https://github.com/'+p.repo;
   x.input.disabled=true;x.report.textContent=x.done;ok++;
  }catch(e){x.report.textContent='未确认成功，请核对仓库后重试。'+e.message;failed++}
  x.key=null;
 }
 text('ghStatus','本次成功 '+ok+' 个，未确认成功 '+failed+' 个。未通过预检的项目已跳过。');
});

function refreshSoftware(){
 showSoftware($('softwareList'),softwareList.map(([name])=>({name})));
}
$('softwareHome').onclick=()=>{refreshSoftware();$('softwareDialog').showModal()};
$('softwareRefresh').onclick=refreshSoftware;
$('softwareClose').onclick=()=>$('softwareDialog').close();
execute('state');

