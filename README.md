# IDE 多账号切换插件（CodeBuddy / Trae）

一组用于 Windows 桌面 IDE 的多账号管理插件：在原生账号菜单中快速切换已保存的账号，提供账号管理、积分/用量统计与签到能力。仓库名沿用 `codebuddy-account-switch`，实际包含 **CodeBuddy** 与 **Trae** 两个相互独立的插件。

> 两个插件都依赖宿主的具体构建版本，并非纯官方扩展 API；版本相同但构建不同也可能不兼容。请先阅读对应插件的详细文档。

## 功能特性

- **多账号管理**：保存、备注、移除账号；从原生账号下拉框直接切换，无需反复登录退出。
- **安全切换**：任务执行、后台运行或等待确认时拒绝切换；切换前校验任务与身份，失败时尝试回滚原账号。
- **本地加密存储**：登录态使用宿主 Windows/Electron `safeStorage` 加密保存，凭证文件位于各插件的 `data/` 目录。
- **用量与积分**：展示官方积分余额、模型额度与本地 Token 消耗；请求归属以证据为准，缺乏证据的历史记录不强行归属。CodeBuddy 在任务进入完成/取消/失败等终态时，按本地已记录消耗扣减界面积分，不额外请求官方接口。
- **签到**：CodeBuddy 支持自动签到、手动“全部签到”、WorkBuddy 活动适配与签到后余额同步；Trae 支持逐账号签到并刷新余额。
- **原生集成**：账号下拉、状态栏账号/积分显示、管理页与命令面板入口；不弹出额外的悬浮层。
- **导入/导出**：CodeBuddy 支持加密账号备份的导入导出，备份仅限同一 Windows 用户环境恢复。

## 插件概览

| 插件 | 适配版本 | 入口脚本 | 详细文档 |
| --- | --- | --- | --- |
| CodeBuddy 多账号 | CodeBuddy CN 5.0.0（VS Code core 1.122.1），按 `profiles/cn-5.0.0.json` 的文件哈希精确匹配 | `启动 CodeBuddy.cmd` / `安装或修复.cmd` | [README](account-switch/CodeBuddy/README.md) |
| Trae 多账号 | 0.2.0：按原生接口结构自动适配，不绑定 IDE 版本号或构建号 | `安装或修复.cmd` | [README](account-switch/Trae/README.md) |

## 快速开始

环境要求：Windows，本机安装 Node.js（CodeBuddy 要求 Node.js ≥ 22；安装脚本还需 Python）。

1. **CodeBuddy**：进入 `account-switch/CodeBuddy`，等待当前任务完成后正常退出所有 CodeBuddy 窗口，双击 `启动 CodeBuddy.cmd` 完成首次接入；之后在原生头像菜单顶部点击“多账号”或通过命令面板打开账号管理。应用升级后再次运行 `安装或修复.cmd`。详见 [CodeBuddy 文档](account-switch/CodeBuddy/README.md)。
2. **Trae**：进入 `account-switch/Trae`，双击 `安装或修复.cmd`；等待当前任务完成并正常重启 Trae 后，在原生用户账号菜单中切换账号。详见 [Trae 文档](account-switch/Trae/README.md)。

> 首次使用请用自己的官方登录页面完成登录；不要把密码、短信验证码或令牌交给他人。CodeBuddy 未知构建会被拒绝写入，需等待适配文件更新后再安装。

## GitHub 制品

推送 `v*` 标签（例如 `git tag v0.3.21 && git push origin v0.3.21`）会触发 [Release VSIX](.github/workflows/release.yml) 工作流，在 GitHub Actions 上构建两个可移植 VSIX：

- `codebuddy-account-switch-<版本>.vsix`
- `trae-account-switch-<版本>.vsix`

可移植 VSIX 自带 `plugin/runtime`、`plugin/tools` 与 `plugin/profiles`，不写入构建机的绝对路径；扩展启动时从 `vscode.env.appRoot` 获取 IDE 安装目录，并在缺少本地 `location.json` 时回退到包内 `plugin/` 目录。制品会同时上传到该次 Actions 运行的 Artifacts 和对应的 GitHub Release 附件。

本地运行安装脚本仍沿用原来的外部插件目录与 `location.json`，不会改变已有账号库位置。

## 目录结构

```
.
├── .github/workflows/release.yml   # tag 触发的 VSIX 构建与发布
├── LICENSE
├── README.md
└── account-switch/
    ├── CodeBuddy/            # CodeBuddy 多账号插件
    │   ├── docs/             # 设计与变更记录
    │   ├── extension/        # 扩展宿主代码
    │   ├── runtime/          # 运行时逻辑（账号、签到、额度、用量）
    │   ├── tests/            # 自动化与浏览器交互测试
    │   ├── tools/            # 安装、检查、打包脚本
    │   ├── profiles/         # 精确版本文件哈希
    │   └── README.md
    └── Trae/                 # Trae 多账号插件
        ├── docs/
        ├── extension/
        ├── runtime/
        ├── tests/
        ├── tools/
        ├── profiles/
        └── README.md
```

各插件的 `data/`（加密账号库与本地统计）、`backups/`（原生文件备份）和 `*.vsix` 构建产物均已通过 `.gitignore` 排除，**不会进入公开仓库**。

## 验证与测试

在对应插件目录下运行：

```bash
# CodeBuddy
npm test
npm run check

# Trae
node --test --experimental-test-isolation=none tests/*.test.cjs
node tools/manage.cjs check
```

自动化测试使用合成/模拟数据验证切换保护、回滚、加密存储、统计去重与补丁完整性；真实账号的签到结果、余额到账与跨账号任务续聊需按各插件文档自行验证，以官方接口返回为准。

## 隐私与安全

- 仓库不包含任何账号凭证、任务正文或本地统计；`data/`、`backups/` 与 `*.vsix` 不会提交。
- 登录态加密后保存在本机，服务端撤销登录或刷新凭证过期后需要重新登录。
- 插件不绕过官方登录或设备验证；签到资格与到账由官方服务端决定。
- CodeBuddy 接入依赖具体构建和文件哈希，升级覆盖后需重新运行安装脚本；未知构建会停止写入并提示适配。Trae 0.2.0 起按原生接口能力发现适配，不再绑定构建号；无法识别时会提示手动检查。

## 许可证

[MIT](LICENSE) © 2026 cccjt
