# WorkBuddy 签到适配 0.3.13

用户已要求实现并自行测试。复用现有串行全账号签到，不切换当前身份，不执行任务，不启动或修改 WorkBuddy。

证据：本机 WorkBuddy 5.12.3 app.asar/main/connector-harness-marketplace.js 与 account.js 使用 checkin-activity-status、daily-checkin；业务码 1001 已领取、1002 无资格、1003 活动结束。活动状态包含 active、today_checked_in。CodeBuddy 原生设备通道支持 kind:other，通过既有设备 SDK 获取真实校验头。

实现：使用官方国内站、明确的每账号授权；兼容 WorkBuddy 5.12.3 协议的客户端标识附带插件标识；设备头只接受原生白名单，不保存。旧版成功记录重新核实。未知/拒绝不视为成功，只保存数字 HTTP/业务码、阶段和固定原因，禁止保存响应正文、凭证或设备 token。

验证：先补失败测试，再修改适配器/原生桥/白名单/界面文字，测试真实批次和主进程集成的身份隔离。运行全套测试和安装完整性检查。用户下次正常启动后点击 WorkBuddy 签到测试，真实签到与余额是否到账尚待验证。服务端若要求 WorkBuddy 独立授权或拒绝当前设备，准确报告，不绕过。
