param([string]$AppRoot='D:\soft\ide\Trae CN\resources\app')
$ErrorActionPreference='Stop'
$PluginRoot=Split-Path -Parent $PSScriptRoot
& node (Join-Path $PSScriptRoot 'manage.cjs') apply $AppRoot
if($LASTEXITCODE -ne 0){throw '构建检查或补丁安装失败，停止安装扩展。'}
& python (Join-Path $PSScriptRoot 'package.py') $PluginRoot $AppRoot
if($LASTEXITCODE -ne 0){throw 'VSIX 打包失败。'}
$Cli=Join-Path (Split-Path -Parent (Split-Path -Parent $AppRoot)) 'bin\trae-cn.cmd'
$Version=(Get-Content -LiteralPath (Join-Path $PluginRoot 'extension\package.json') -Raw | ConvertFrom-Json).version
& $Cli --install-extension (Join-Path $PluginRoot "trae-account-switch-$Version.vsix") --force
if($LASTEXITCODE -ne 0){throw '扩展安装失败，请从 VSIX 安装目录中的安装包。'}
Write-Output '安装完成。请在任务结束后正常退出并重新打开 Trae，加载原生接入。以后切换账号不要求重启应用。'
