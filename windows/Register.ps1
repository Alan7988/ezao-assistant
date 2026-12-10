$ErrorActionPreference='Stop'
$exe=Join-Path $PSScriptRoot 'EZaoPublisher.exe'
if(!(Test-Path $exe)){throw 'Extract the whole folder first.'}
$key='HKCU:\Software\Classes\ezao'
if(Test-Path $key){
 $old=(Get-Item "$key\shell\open\command").GetValue('')
 if($old -notmatch 'EZao(Publisher)?\.exe" --open$'){throw 'The ezao protocol is already registered by another application.'}
}
New-Item "$key\shell\open\command" -Force | Out-Null
Set-Item $key -Value 'URL:EZao Assistant'
New-ItemProperty $key -Name 'URL Protocol' -Value '' -PropertyType String -Force | Out-Null
Set-Item "$key\shell\open\command" -Value ('"'+$exe+'" --open')
$w=New-Object -ComObject WScript.Shell
$desktop=[Environment]::GetFolderPath('Desktop')
$legacy=Join-Path $desktop '易造发布助手.lnk'
if((Test-Path $legacy) -and !(Test-Path (Join-Path $desktop '易造助手.lnk')) -and ($w.CreateShortcut($legacy).TargetPath -eq $exe)){
 Rename-Item -LiteralPath $legacy -NewName '易造助手.lnk'
}
$link=$w.CreateShortcut((Join-Path ([Environment]::GetFolderPath('Desktop')) '易造助手.lnk'))
$link.TargetPath=$exe
$link.WorkingDirectory=$PSScriptRoot
$link.IconLocation=(Join-Path $PSScriptRoot 'resources\app\EZao.ico')+',0'
$link.Save()
