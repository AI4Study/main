# 一问生枝开发交接

## 当前状态

- 会话底座使用 DeepSeek Harness 官方 Session、分支和 JSONL 存储，锁定 0.2.2-rc.5。旧对话在续聊时同步到新会话日志。侧边追问继承到指定回答，讨论视角各自续聊，临时模式使用独立存储。
- 模型调用使用 DSH 的模型路由与流式消息组装。桌面普通学习请求按原有轮次发送历史，继续支持 Chat Completions、Responses、原有图片附件和模型设置。长对话使用 DSH 的 Token Meter 与 Basic Compaction，早期轮次压缩成摘要，最近轮次保留，原始记录仍可用于精确分支。
- 循序渐进学习、互动图解、学习树、多视角探讨和离线导出继续由应用管理。工作台已移除独立的「快速讲解」「提示词」「打开数据目录」菜单项；1.0.5 将教学及摘要规则编辑并入现有设置。
- 历史记录菜单支持重命名、置顶和可恢复删除。打开「全部记录 → 已删除」可以恢复。对话删除会停止同一对话的生成，原始记录移入 `_deleted/_chat`。`Ctrl+K` 或 `⌘K` 打开历史搜索。

## 代码入口

| 内容 | 入口 |
| --- | --- |
| DSH 记录、上下文和压缩 | [dsh-context.mjs](src/core/dsh-context.mjs)、[session-context.mjs](src/engine/session-context.mjs) |
| 模型提供商、协议、流式响应 | [provider.mjs](src/core/provider.mjs) |
| 历史列表、行菜单、删除与恢复 | [chat-history.js](src/engine/chat-history.js)、[serve.mjs](src/engine/serve.mjs)、[chat-shell.test.mjs](tests/chat-shell.test.mjs) |
| 对话请求、任务与数据隔离 | [serve.mjs](src/engine/serve.mjs)、[temporary-session.mjs](src/core/temporary-session.mjs) |
| 学习、探讨与地图 | [template.html](src/engine/template.html)、[discuss.html](src/engine/discuss.html)、[map-organization.mjs](src/engine/map-organization.mjs) |
| 协议、分支与临时会话回归 | [provider.test.mjs](tests/provider.test.mjs)、[dsh-context.test.mjs](tests/dsh-context.test.mjs)、[temporary-chat.test.mjs](tests/temporary-chat.test.mjs) |
| Windows 打包 | [dist-win.mjs](scripts/dist-win.mjs) |

## 运行与验证

使用 Node.js 24，先运行 `npm ci`，本地启动使用 `npm start`。1.0.5 整合后的语法检查和 132 项自动回归通过。Windows 原生界面已验证历史操作、窄窗口菜单、快捷搜索和删除当前对话后的导航。Windows 原生程序已验证旧对话续聊、侧边分支重启恢复、临时对话退出清除、长对话压缩和一次真实模型连接。界面与长对话验收使用隔离数据和本地模拟模型。正式学习数据位于 Windows 的 `%APPDATA%/CognitiveStudio/`。

Windows 从项目目录运行 `npm run dist:win`，安装版和免安装版生成在 `release/`。打包在系统临时目录运行，并在生成包之前加载实际的 `app.asar` 服务入口，以尽早发现中文路径和缺失依赖问题。此前的 1.0.4 安装包已完成隔离安装、运行和卸载验证，免安装版通过真实模型连接测试。构建沿用当前仓库的未签名设置。当前历史记录修复随源码同步。
