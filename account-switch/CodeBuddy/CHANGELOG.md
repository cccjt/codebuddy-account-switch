# CHANGELOG

## 2026-12-12 · 功能 · 任务完成后本地更新界面积分

需求：每次任务进入完成/取消/失败等终态时更新界面上的积分，但不增加官方积分接口请求。

改动：
- `runtime/insights.cjs`：新增 `todayCredit`，仅用本地证据与任务 JSONL 计算某账号今日已记录积分消耗。
- `runtime/quota.cjs`：`notifyQuotaContext` 在任务由活动态进入终态且账号未变时调用 `onSettled`；启动与账号切换不触发。
- `tools/profile.cjs`：终态时通过原生桥发送 `settle` 请求；`runtime/main.cjs` 缓存本地消耗，`accountStatus` 返回“官方缓存余额 − 本地消耗”，并通知扩展刷新状态栏。
- `extension/extension.cjs`：刷新通知只重绘界面，不再作为签到通知弹出。
- 测试：新增终态回调与本地消耗计算断言；CodeBuddy 126 项测试全部通过。

## 2026-12-12 · 运维 · GitHub 制品打包工作流

需求：推送 `v*` 标签时在 GitHub Actions 构建两个可移植 VSIX，并同时上传 Actions 制品与 GitHub Release 附件；制品不得写入构建机本机绝对路径。

改动：
- 新增 `.github/workflows/release.yml`：tag 触发，Python 3.12 构建，上传 `vsix` 制品并创建 Release。
- 两个 `tools/package.py` 增加 `--portable`：把 `runtime/`、`tools/`、`profiles/` 打包进 VSIX 的 `plugin/`，不再写入 `location.json`；本地安装脚本行为保持不变。
- 两个 `extension.cjs` 改为优先读取本机 `location.json`，缺失时回退到包内 `plugin/`；`appRoot` 优先取 `vscode.env.appRoot`。
- 提交 Trae 0.2.0 的能力发现/自动修复改动及后续修正（文档、测试、忙状态识别、并发禁用判断）。
- 更新根目录 README 的 Trae 版本与制品说明；本地验证：CodeBuddy 124 项、Trae 56 项测试全部通过，两个 VSIX 均无 `location.json` 且含完整 `plugin/` 载荷。

## 2026-12-12 · 文档 · 生成仓库根目录 README

需求：为公开仓库补充根目录 README，汇总 CodeBuddy 与 Trae 两个插件的定位、安装、测试与安全说明。

改动：
- 新增根目录 `README.md`：功能特性、版本适配表、快速开始、目录结构、测试命令、隐私与安全、MIT 许可证。
- 链接两个插件各自的详细 README，明确自动化验证与真实账号验收的边界，以及 `data/`、`backups/`、`*.vsix` 不入库。
- 变更记录随 README 一并提交并推送到 `cccjt/codebuddy-account-switch` 的 `main` 分支。

## 2026-12-12 · 运维 · 开源发布到 GitHub

需求：将当前工作区的 CodeBuddy 与 Trae 插件源码发布为公开 GitHub 仓库。

改动：
- 在 `D:\soft\ide\plugin` 初始化 Git 仓库（main 分支），提交 127 个文件；`data/`、`backups/`、`*.vsix` 继续由各插件 `.gitignore` 排除。
- 新增根目录 `LICENSE`（MIT，Copyright (c) 2026 cccjt）。
- 创建公开仓库 `cccjt/codebuddy-account-switch`，中文描述，推送至 origin/main。
- 推送前扫描待提交文件，未发现真实密钥或个人信息（仅测试固件中的占位字符串）。

## 2026-12-08 · 功能 · 0.3.6 账号卡片今日模型消耗

需求：在账号管理页每个账号卡片的积分余额后面增加“模型消耗”，显示当天每个账号各模型消耗的积分量（用于对照免费版每个模型的每日积分上限）。

改动：
- `runtime/insights.cjs`：`aggregate` 新增 `todayByAccount`，按本地日历日、账号+模型汇总并跨任务去重；请求证据优先，无证据时按任务归属兜底并标记 `estimated`。
- `extension/ui.js`、`ui.css`、`ui.html`：账号卡片新增“模型消耗 · 今日”紧凑标签；无积分字段显示“未记录”；兜底归属显示“含按任务归属”小字；账号页读取统计报告并纳入自动刷新。
- `tools/profile.cjs`：修复原生请求归属钩子，改为记录实际模型请求 ID（原 `EDe`/`agentRequestId` 条件导致普通模型请求不写证据）。
- 测试：新增今日按账号模型汇总单测；更新归属钩子单测；浏览器交互断言覆盖模型标签、整数显示、兜底标注与零调用隐藏。
- 版本 0.3.6；运行时汇总与原生钩子需下一次正常启动加载。
