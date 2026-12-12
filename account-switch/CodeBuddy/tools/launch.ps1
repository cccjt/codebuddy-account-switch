param([string]$AppRoot='D:\soft\ide\CodeBuddy CN\resources\app')
$ErrorActionPreference='Stop'
& node (Join-Path $PSScriptRoot 'manage.cjs') apply $AppRoot
if($LASTEXITCODE -ne 0){Write-Warning '当前版本尚未适配，账号和任务数据仍保留。将打开原版 CodeBuddy。'}
$Exe=Join-Path (Split-Path -Parent (Split-Path -Parent $AppRoot)) 'CodeBuddy CN.exe'
# This entry point is an interactive launcher explicitly opened by the user.
Start-Process -FilePath $Exe -WindowStyle Normal
