import zipfile as z
from pathlib import Path
root=Path('../EZao-Publisher')
with z.ZipFile('../EZao-Publisher-Windows-0.4.zip') as old:
 names=old.namelist()
assert not any(n.startswith(('workspace/','local-cache/','旧版入口/')) for n in names)
assert 'resources/app/targets.cjs' in names
for name,files in [('Web',[(p,p.relative_to('build/EZao-Web')) for p in Path('build/EZao-Web').rglob('*') if p.is_file()]),('Publisher',[(root/n,n) for n in names])]:
 dest=Path('下载')/('EZao-'+name+'-Windows-x64.zip')
 with z.ZipFile(dest,'w',z.ZIP_DEFLATED,compresslevel=4) as out:
  for p,n in files:out.write(p,'EZao-'+name+'/'+Path(n).as_posix())
 with z.ZipFile(dest) as check:
  assert check.testzip() is None
  check.extractall('verify')
 print(name,len(files),dest.stat().st_size)
