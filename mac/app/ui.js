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
 const remove=element('button','移除');remove.type='button';remove.onclick=()=>{row.remove();changed()};row.append(remove);$('deps').append(row);
}
function priceText(d){
 const labels=[['month','/月'],['year','/年'],['price',' 买断']].filter(([k])=>Number(d[k])>0).map(([k,t])=>'¥'+Number(d[k])+t);
 return labels.join(' · ')||(d.price!==''&&Number(d.price)===0?'免费':'待定价');
}
function values(){
 const f=$('form'),d=Object.fromEntries(new FormData(f));d.editable=f.elements.editable.checked;
 d.deps=[...document.querySelectorAll('.dep')].map(row=>Object.fromEntries([...row.querySelectorAll('input')].map(i=>[i.dataset.key,i.value.trim()])));
 return d;
}
function changed(){dirty=true;$('package').hidden=true;$('sourceLabel').hidden=!$('form').elements.editable.checked;refresh()}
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
function render(s){
 state=s;dirty=false;
 const item=s.item;
 $('removeDraft').hidden=!s.canRemove;$('removeDraft').dataset.id=item?.id||'';
 $('projects').replaceChildren(...s.items.map(x=>{const b=element('button',x.name);icon(b,'box');b.dataset.op='select';b.dataset.id=x.id;b.classList.toggle('active',x.id===item?.id);return b}));
 $('empty').hidden=!!item;$('project').hidden=!item;text('crumb',item?' /　'+item.form.name:'');if(!item)return;
 renderPlatforms(s);const r=item.report,d=item.form;
 text('title',d.name);text('avatar',Array.from(d.name||'易')[0]);if(s.art){const img=new Image();img.alt='';img.onload=()=>{if(state===s)$('avatar').replaceChildren(img)};img.src=s.art}text('meta',[d.version,d.os,d.category].filter(Boolean).join('　·　'));text('path',item.dir);$('folder').title=item.dir;
 const review=r.findings.filter(x=>x.level==='核验').length;
 text('verdict',r.blockers?'有 '+r.blockers+' 类问题阻止打包':'未发现阻塞项');
 text('counts',r.files+' 个文件　·　'+review+' 类待人工核验');
 text('excludedLabel','导入时排除的内容　'+item.excluded.length+' 项');text('excluded',item.excluded.join('\n')||'没有命中排除规则');
 $('filter').value='';findings();$('manual').replaceChildren(...r.manual.map(v=>element('p',v)));
 for(const [k,v] of Object.entries({month:'',year:'',...d})){
  const el=$('form').elements.namedItem(k);if(!el)continue;
  if(el.type==='checkbox')el.checked=v;else el.value=v;
 }
 suggest(s.hints||{},true);
 $('sourceLabel').hidden=!d.editable;$('deps').replaceChildren();d.deps.forEach(dependency);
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
 if(dirty&&['scan','select','import'].includes(op)){
  if(!confirm('作品资料尚未保存。继续会重新读取副本并放弃表单改动。需要保留时请先保存。'))return;
 }
 working=true;document.querySelector('.layout').inert=true;
 note(({build:'正在检查、打包并解压校验…',submit:'正在准备本地送审…',import:'请选择工作台，随后会生成副本并检查…'})[op]||'正在处理…',0);
 try{
  if(op.startsWith('shelf')){await libraryAction(op,b);return}
  const s=await window.publish(op,b);
  if(s.canceled){note('');return}
  if(op==='macBrief'){note('已复制。请用自己的编程 AI 打开项目，粘贴任务并另存 Mac 版。');return}
  if(op==='copy'){note('已复制检查说明。请打开自己的 AI，导入发行副本后粘贴。');return}if(['folder','zip','market'].includes(op)){note('');return}
  if(op==='removeDraft'){tab='check';render(s);showShelf(!s.item);note('已从发布列表删除，原工作台和文件已保留。');return}
  if(['import','select','scan'].includes(op))tab='check';
  if(op==='save')tab=s.item.report.blockers?'check':'details';
  if(op==='build'||op==='choosePackage')tab='delivery';
  render(s);
  showShelf(false);
  if(op==='state'){await libraryAction('shelfScan',{});return}
  if(op==='build'||op==='choosePackage')$('package').scrollIntoView({block:'center'});
  note(({scan:'已重新读取副本并完成检查',save:'已保存并复检',build:'发行包已生成',submit:s.item?.bundle?.submitted?'已进入本地审核队列':'已取消'})[op]||'');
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
 if(d.editable&&!d.source.trim())missing.push('source');
 const label=fields[missing[0]]||(missing[0]==='source'?'源码位置':'定价');
 text('price',price);text('livePrice',price);text('liveName',d.name||'未命名作品');text('liveDesc',d.summary||'填写简介后在这里预览');text('liveMeta',[d.author,d.category,d.os].filter(Boolean).join(' · '));
 text('software',((!dirty&&i.bundle?.form)||d).deps.map(x=>[x.name,x.setup,x.url].filter(Boolean).join('　')).join('\n')||'暂未填写');
 $('live').hidden=tab!=='details';text('saved',dirty?'未保存':'');
 $('package').hidden=!b;
 const steps=[['检查副本',blocked?r.blockers+' 类阻塞':'未发现阻塞','check',!blocked],['作品资料',missing.length?'待完善 '+missing.length+' 项':dirty?'待保存':'必填项已填写','details',!missing.length&&!dirty],['生成发行包',b?'已生成 ZIP':'等待打包','delivery',!!b],['本地审核',b?.submitted?'已提交':b?'等待提交':'尚未提交','delivery',!!b?.submitted]];
 $('steps').replaceChildren(...steps.map(([name,status,target,done],idx)=>{const el=element('button',''),num=element('b',done?'✓':idx+1);num.className=done?'done':steps.findIndex(x=>!x[3])===idx?'current':'';el.dataset.tab=target;el.append(num,element('span',name),element('small',status));return el}));
 const next=$('next');let fn,hint;
 if(tab==='details'&&dirty&&!missing.length){next.textContent='保存并复检';fn=()=>execute('save',values());hint='保存会更新发行副本。资料改变后需要重新打包。'}
 else if(blocked){next.textContent='查看阻塞项';fn=()=>{switchTab('check');$('filter').value='阻塞';findings();$('findings').scrollIntoView()};hint='修复副本后，请重新检查。'}
 else if(missing.length){next.textContent='完善'+label+' →';fn=()=>{switchTab('details');$('form').elements.namedItem(missing[0]).focus()};hint='打包前请核对'+label+'。可在表单底部保存未完成的资料。'}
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
   if(group.icon){const img=new Image();img.alt='';img.src=group.icon;head.append(img)}else{const badge=element('span',group.name.slice(0,1));badge.className='localBadge';head.append(badge)}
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
     if(!first.reveal){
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
       choices.append(element('small',mode+' · 点击在文件夹中定位'));
       for(const entry of list){
         const chip=mode!=='Mac'?'':/arm64|apple[- ]silicon/i.test(entry.filename)?'Apple 芯片':/x64|intel/i.test(entry.filename)?'Intel':/universal/i.test(entry.filename)?'通用':'';
         const tags=[entry.privatePack?'私人包，请勿外发':'',chip,/test|测试/i.test(entry.filename)?'测试版':''].filter(Boolean);
         const pick=shelfButton(tags.join(' · ')||entry.filename,'shelfLaunch',entry.id);
         pick.title=entry.file;choices.append(pick);
         if(tags.length)choices.append(element('small',entry.filename));
       }
     };
     actions.append(button);
   }
   if(!actions.children.length)actions.append(element('small','未找到可用入口，请检查工作台管理。'));
   const details=element('details','');details.append(element('summary','工作台管理'));

   for(const entry of group.launchers){
     details.append(element('p',entry.mode+(entry.privatePack?' · 私人包':'')+' · '+entry.file),shelfButton(entry.reveal?'定位文件':'启动','shelfLaunch',entry.id),shelfButton('打开目录','shelfFolder',entry.id));
     if(!entry.archive)details.append(shelfButton('从此目录准备发布','import',entry.id));
     if(entry.linked){const unlink=shelfButton('取消关联','shelfUnlink',entry.id);unlink.dataset.name=group.name;details.append(unlink)}
   }
   details.append(shelfButton('关联 Mac 包','shelfLinkMac',group.name),shelfButton('关联 Windows 包','shelfLinkWindows',group.name));
   details.append(shelfButton('从列表移除，保留文件','shelfHide',group.key));
   card.append(actions,choices,details);host.append(card);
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

execute('state');

