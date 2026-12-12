# 0.3.15 账号菜单重复修复

用户截图：切换后头像菜单出现三条同名账号行，下拉箭头不可见。

根因（本机原生代码）
- VscodeAuthenticationProvider.updateSessionsFromStandardAuth 在 UID 改变时替换 sessions，但始终发 added，不发 removed。原生 groupedAccounts 只通过 removed 删除账号，旧账号缓存持续保留。插件为每条原生账号行渲染当前账号下拉框，导致多条同名显示。
- 原生工作台全局样式 .monaco-workbench select 设置 appearance:none，现有插件样式未覆盖，因此原生箭头消失。

修复
- 单账号会话替换时发出旧账号 removed 与新账号 added；同账号续期发 changed。登录完成和会话同步共用 replaceSession。未改变真实授权、任务调度、账号库或切换忙碌保护。
- select 显式 appearance:auto，恢复原生箭头。

验证
- 从受哈希保护的原始安装备份提取真实 updateSessionsFromStandardAuth，应用当前 profile 后执行。原版可复现 A/B 同时残留；修复后反复 A-B-A 仅保留当前账号，续期不增加账号行。
- 浏览器复制宿主全局 CSS，修复前箭头测试失败，修复后 11 项交互测试通过，包括反复切换、任务忙碌禁用、失败恢复原选项。截图为模拟后端验证，不是真实账号切换。
- 全套 102 项单元测试通过。需要下次正常启动加载并清除旧的内存缓存；不强制重启用户应用。
