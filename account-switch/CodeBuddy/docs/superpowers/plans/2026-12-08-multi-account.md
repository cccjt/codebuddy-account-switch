# CodeBuddy Multi-account Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 原生菜单空闲热切换，保留账号登录态和本地任务。
**Architecture:** 用户扩展 + 独立加密账号库 + 当前版本的主进程/工作进程桥。事务锁阻止新任务，先确认空闲再切换。
**Tech Stack:** Node.js CommonJS、VS Code Webview、PowerShell、Node 内置测试，无外部运行依赖。
**Spec:** ../../design.md

## Global Constraints
- 任务执行、后台运行或待确认时禁止切换。
- 日常切换不重启、不重载。
- 不输出凭证，Webview 不接收凭证。
- 升级不删除独立目录中的账号、任务日志或设置。
- 不对未知版本自动应用未经匹配的补丁。

## Review Focus
并发提交与切换竞争；中途失败及崩溃恢复；JSONL 缺失；未知版本或部分补丁安装；账号凭证与导出泄漏。

### Task 1: persistence and switch transaction
Files: runtime/vault.cjs, runtime/coordinator.cjs, tests/core.test.cjs.
Interfaces: Vault.list/get/upsert/remove; Coordinator.switchTo(id).
- [ ] Tests: busy blocks before changes, concurrent switch rejected, rollback restores session and catalog, encrypted atomic persistence survives reopen.
- [ ] Implement modules, run node --test tests/core.test.cjs.

### Task 2: native integration
Files: runtime/main.cjs, runtime/catalog.cjs, patches/worker.js.txt, tools/patch.cjs, tests/patch.test.cjs, tests/catalog.test.cjs.
Interfaces: install({auth, host, ipcMain, reconfigure}); patch.plan(root, pluginRoot), patch.apply(plan).
- [ ] Tests: all-file preflight, idempotence, unsupported build no mutation, update reapply, journal/rollback, local history verification.
- [ ] Implement native IPC bridge, task guard, OAuth, encrypted vault and transactional catalog; validate against installed bundle without editing it.

### Task 3: settings and deployment
Files: extension/extension.cjs, extension/package.json, extension/ui.*, tools/install.ps1, tools/launch.ps1, README.md.
- [ ] Build accounts/settings UI and original avatar menu command.
- [ ] Package/deploy to user path, install extension and guarded adapters, preserve existing live app.
- [ ] Run full suite and syntax checks; fresh review; document live validation status and remaining account-login step.
