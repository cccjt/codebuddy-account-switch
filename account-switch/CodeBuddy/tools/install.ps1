param([string]$AppRoot='D:\soft\ide\CodeBuddy CN\resources\app')
$ErrorActionPreference='Stop'
$PluginRoot=Split-Path -Parent $PSScriptRoot
$Cli=Join-Path (Split-Path -Parent (Split-Path -Parent $AppRoot)) 'bin\buddycn.cmd'
& node (Join-Path $PSScriptRoot 'manage.cjs') apply $AppRoot
if($LASTEXITCODE -ne 0){throw '原生版本检查或接入安装失败，未安装扩展。'}
& python (Join-Path $PSScriptRoot 'package.py') $PluginRoot $AppRoot
if($LASTEXITCODE -ne 0){throw 'VSIX 打包失败。'}
$ExtensionVersion = (Get-Content -LiteralPath (Join-Path $PluginRoot 'extension\package.json') -Raw -Encoding UTF8 | ConvertFrom-Json).version
& $Cli --install-extension (Join-Path $PluginRoot ('codebuddy-account-switch-' + $ExtensionVersion + '.vsix')) --force
if($LASTEXITCODE -ne 0){throw '扩展安装失败。可通过“从 VSIX 安装”选择目录中的 VSIX。'}
Write-Output '安装完成。原生接入在下一次正常启动 CodeBuddy 时加载；当前窗口未被重启。'
