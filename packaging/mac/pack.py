import zipfile,tarfile,hashlib,stat,copy,struct
from pathlib import Path
out=Path('下载')
out.mkdir(exist_ok=True)
start='''#!/bin/zsh
set -eu
cd "$(dirname "$0")"
case "$(/usr/bin/uname -m)" in
  arm64) arch=arm64 ;;
  x86_64) arch=x64 ;;
  *) echo "不支持当前芯片"; exit 1 ;;
esac
'''
web=start+'''export MARKET_DATA="$HOME/Library/Application Support/EZao/Market"
export MARKET_PORT=19846
exec "./runtime/$arch/node" ./server.mjs
'''
helper=start+'''exec "./runtime/$arch/Electron.app/Contents/MacOS/Electron" "$PWD/app"
'''
def add(z,name,data,mode=0o644):
 info=zipfile.ZipInfo(name,(2026,12,8,12,0,0))
 info.create_system=3
 info.external_attr=(stat.S_IFREG|mode)<<16
 z.writestr(info,data,compress_type=zipfile.ZIP_DEFLATED,compresslevel=4)
sha={s.split()[1].strip('*'):s.split()[0] for s in Path('SHASUMS256.txt').read_text().splitlines()}
sha.update({'node-v22.23.5-darwin-arm64.tar.gz':'e7131995759b61a0170b646010d2ad35a5d37b4cb0d471f3e8317eac6f742f3d','node-v22.23.5-darwin-x64.tar.gz':'c53383238206b9ae4db23c5d8a63645e2e753bec8ab51a49cc81939aa64e9422'})
for kind,title,cmd in [('web','易造市集',web),('helper','易造发布助手',helper)]:
 prefix='EZao-'+kind+'/'
 dest=out/('EZao-'+kind+'-Mac.zip')
 with zipfile.ZipFile(dest,'w') as z:
  for p in Path(kind).rglob('*'):
   if p.is_file():add(z,prefix+p.relative_to(kind).as_posix(),p.read_bytes())
  add(z,prefix+'启动'+title+'.command',cmd,0o755)
  notes='完整解压到可写目录。双击「启动'+title+'.command」。包内自带 Apple 芯片和 Intel 运行环境。此为本地测试版，尚未经过 Mac 真机验证或整包 Apple 公证。\n'
  notes+=('浏览器会打开 http://127.0.0.1:19846/ 。使用期间保持终端打开。按 Control+C 停止。初始作品仅展示，收藏和送审记录保存在本机。' if kind=='web' else '启动后打开独立桌面窗口，系统可能显示 Electron。选择项目文件夹建立副本，检查后打包。送审前先在同一台电脑上启动易造市集。')
  add(z,prefix+'使用说明.txt',notes+'\n数据目录位于 ~/Library/Application Support/EZao/ 。\n')
  for arch,cpu in [('arm64',0x100000c),('x64',0x1000007)]:
   base=prefix+'runtime/'+arch+'/'
   f=Path(('node-v22.23.5-darwin-'+arch+'.tar.gz') if kind=='web' else ('electron-v45.6.1-darwin-'+arch+'.zip'))
   assert hashlib.sha256(f.read_bytes()).hexdigest()==sha[f.name]
   if kind=='web':
    with tarfile.open(f) as t:
     root=f.name[:-7]
     binary=t.extractfile(root+'/bin/node').read()
     add(z,base+'node',binary,0o755)
     add(z,base+'LICENSE',t.extractfile(root+'/LICENSE').read())
   else:
    with zipfile.ZipFile(f) as src:
     binary=src.read('Electron.app/Contents/MacOS/Electron')
     for entry in src.infolist():
      info=copy.copy(entry)
      info.filename=base+entry.filename
      z.writestr(info,src.read(entry),compress_type=zipfile.ZIP_DEFLATED,compresslevel=3)
   assert struct.unpack('<II',binary[:8])==(0xfeedfacf,cpu)
 with zipfile.ZipFile(dest) as z:
  assert z.testzip() is None
  assert z.getinfo(prefix+'启动'+title+'.command').external_attr>>16 & 0o111
  if kind=='helper':
   assert sum(stat.S_ISLNK(i.external_attr>>16) for i in z.infolist())>8
 print(dest,dest.stat().st_size,flush=True)
