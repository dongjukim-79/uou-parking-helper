# Desktop shortcut for the .bat launcher (ASCII only: PowerShell 5.1 reads BOM-less files in the system code page).
# WScript.Shell cannot handle Korean names on non-Korean Windows, so set the real values through Shell.Application.
param([string]$Dir, [string]$Name, [string]$Target)
$ErrorActionPreference = 'Stop'
$dir = (Resolve-Path -LiteralPath $Dir).Path.TrimEnd('\')
$desk = [Environment]::GetFolderPath('Desktop')
$tmp = Join-Path $desk 'uou-parking-helper.lnk'
$s = (New-Object -ComObject WScript.Shell).CreateShortcut($tmp)
$s.TargetPath = Join-Path $env:SystemRoot 'System32\cmd.exe'
$s.Save()
$link = (New-Object -ComObject Shell.Application).NameSpace($desk).ParseName('uou-parking-helper.lnk').GetLink
$link.Path = Join-Path $dir $Target
$link.WorkingDirectory = $dir
$link.SetIconLocation((Join-Path $dir 'build\icon.ico'), 0)
$link.Save()
Move-Item -LiteralPath $tmp -Destination (Join-Path $desk "$Name.lnk") -Force
