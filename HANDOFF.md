# 一问生枝开发交接

## 当前检查点

本地 `main` 保存了 DSH 会话接入，以及同一工作区里已完成的侧边追问、临时模式、地图和界面调整。处理线上发布前，先用 `git status --short --branch` 确认本地与 `origin/main` 的差异。

- 主线与侧边分支使用 DeepSeek Harness 官方 `Session` 和 JSONL 存储，锁定 `0.2.2-rc.5`。旧对话在续聊时按已保存的问答同步，分支从指定的来源问答继承。各讨论视角单独续聊，临时会话的日志保存在临时目录。
- 循序渐进学习、互动图解、学习树、多视角探讨和离线导出继续由应用管理。现有模型接口继续可用，每轮依据 DSH 投影后的会话历史构建请求，长对话按最近历史控制输入长度。
- 工作台移除了独立的「快速讲解」「提示词」「打开数据目录」菜单项。学习和探讨中可以打开侧边追问，新对话可以开启临时模式。

## 从这里接手

| 要处理的内容 | 入口 |
| --- | --- |
| DSH 事件、历史投影、分支和落盘 | [`src/core/dsh-context.mjs`](src/core/dsh-context.mjs)、[`src/engine/session-context.mjs`](src/engine/session-context.mjs) |
| 对话请求、任务和数据隔离 | [`src/engine/serve.mjs`](src/engine/serve.mjs)、[`src/core/temporary-session.mjs`](src/core/temporary-session.mjs) |
| 学习与探讨页面 | [`src/engine/template.html`](src/engine/template.html)、[`src/engine/discuss.html`](src/engine/discuss.html) |
| AI 地图组织 | [`src/engine/map-organization.mjs`](src/engine/map-organization.mjs) |
| DSH 接入与临时模式回归 | [`tests/dsh-context.test.mjs`](tests/dsh-context.test.mjs)、[`tests/temporary-chat.test.mjs`](tests/temporary-chat.test.mjs) |

新环境使用 Node.js 24，先运行 `npm ci`。本地启动用 `npm start`。提交前运行 `npm run check` 和 `npm test`。这个检查点的应用代码已通过语法检查和 122 项自动回归，覆盖分支截点、重启续聊、临时记录隔离等，模型回答由测试模拟。

下一步可在 Windows 桌面验证旧对话续聊、侧边分支和临时会话退出行为，再按发布需要运行 `npm run dist:win`。本轮侧重隔离测试，真实模型和新安装包的实机验收待做。Windows 正式学习数据位于 `%APPDATA%/CognitiveStudio/`，测试使用独立目录。
