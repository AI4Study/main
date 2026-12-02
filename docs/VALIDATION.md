# 验证记录

当前版本：0.2.2，2026-12-01。

独立复跑审计版0.2.1：28/28通过；二次修复后：语法检查及33/33回归通过。

已在隔离的macOS原生窗口验证URL/模型名/API Key连接、401失败反馈、学习页直接测试当前输入、Responses高级设置、地图追问、摘要重写、侧栏恢复、旧分支地图与图步恢复。

详细证据、审计结论修正与验证边界见 [RECHECK-v022.md](RECHECK-v022.md)。本次只用本机模拟API，不宣称重跑真实K3；Windows未实测，Mac包未签名。

## Windows 协作适配检查

本机 macOS：环境诊断、语法检查及34/34自动测试通过；新增测试检查小屏幕及缩放后的逻辑工作区能容纳主窗口、浮窗和Prompt窗口。已检查Windows脚本CRLF、ICO条目和仓库内文档链接。

Mac/Windows 云端检查由 `.github/workflows/check-desktop.yml` 在相关主分支提交及PR触发，结果以Actions中该次提交为准。未将配置工作流写作Windows实测通过；Windows显示缩放、系统加密密钥存储和安装器按 [协作指南](WINDOWS_COLLABORATION.md) 交由实机验收。


## v0.2.4 UI整合

35项核心回归及两套学习模板的四尺寸交互回归通过，另已完成本机模拟模型的GUI操作。验证与范围见[UI-v024.md](UI-v024.md)。
