# 框架与接口

## 两个产品区域，一套底层能力

工作台提问框上方提供「分枝」和「延伸」两个入口，共用聊天输入区并分别保留草稿。回答完成后，可用该条问答生成离线 HTML。两种模式共享项目、材料、图解块、模型连接和来源记录。

保留合作者的 `topic.json + data/qa + materials + discussions` 数据格式。桌面层没有引入第二个会话数据库，后续同步合作者更新时无需迁移到新的自定义格式。

## 运行链路

```mermaid
flowchart TD
 A[Electron 主进程] --> B[BrowserWindow 主窗口 / 浮窗 / Prompt窗口]
 A --> C[嵌入的本机学习引擎]
 B -->|本机HTTP与NDJSON| C
 C --> D[统一模型适配器]
 D --> E[用户配置的API]
 A --> F[系统加密密钥存储]
 C --> G[项目文件与材料]
 C --> H[单文件HTML / Markdown ZIP / 项目ZIP]
```

每次启动仅监听 127.0.0.1 的随机端口。Electron 会向自身会话的请求附加随机令牌；引擎核验令牌、Host 和修改请求的 Origin。关闭窗口时隐藏到后台并保留生成；从菜单明确退出软件时保存进度、终止模型请求并关闭本机服务，无需外置 Node 或固定端口的后台守护程序。

渲染进程关闭 Node 集成，启用 contextIsolation 与 sandbox。preload 仅暴露工作台、浮窗、Prompt、项目导入、数据目录和应用信息六类固定动作；主进程验证调用窗口和主框架来源。

## API 接法

`src/core/provider.mjs` 只处理供应商协议：

- Chat Completions：`POST {base}/chat/completions`，读取 SSE 的 `choices[].delta.content`。
- Responses：`POST {base}/responses`，读取 `response.output_text.delta`。
- 完整端点不重复追加路径；Base URL 请包含供应商要求的版本前缀。
- 兼容普通 JSON 响应，处理流式分片、中文UTF-8、超时、停止、HTTP错误与输出截断。
- API密钥只在主进程读取；真实请求使用 Electron `net.fetch`，遵循系统网络配置。

学习引擎仍以原来的 JSON 行块协议输出给页面，所以换 API 不需要重写图解、复述或树管理。公开的操作接口详见 `docs/upstream/schema.md`；本版新增 `/api/desktop/prompts`、`/api/desktop/render`、`/api/desktop/preview`、`/api/desktop/keep-quick`。

模型不会自动读取文件、搜索网页或执行命令。它只收到显式拼入的文字材料。素材中的指令属于材料，不是用户授权。

## 讨论协议

每个角色收到相同冻结问题、共享材料与来源背景。三个角色按顺序调度并立即保存。文理交叉不把任一角色的回答发给另一个；高低层次与学科分支将此前已完成的发言提供给后续角色，要求承接、补充或纠正。旧任务未标注 interaction 时保留独立语义。主持人之后才看到三份发言，返回带发言编号的共识/前提/证据/术语/未决问题地图。允许真实共识。

v0.2.9 在本机服务增加持久化任务（`learning-data/_tasks`），HTTP 连接仅订阅 NDJSON 事件，不拥有任务生命周期。任务创建时就分配讨论 ID，发言完成即合并写入原讨论 JSON；追问和摘要提交时重新读取最新记录。HTTP 认证/参数错误不重试，不把全员失败显示为完成。

`GET /api/tasks` 列出任务，`GET /api/tasks/:id` 查看快照，`GET /api/tasks/:id/stream` 重新订阅；`POST /api/tasks/:id/cancel` 主动停止，`POST /api/tasks/:id/resume` 明确重试。任务输入只保存在本机，不通过这些接口返回，也不进入项目导出。重启后不自动发送付费请求；讨论仅补未完成角色和主持人，学习回答使用原问题重新生成并沿用问答编号。

## Prompt 文档

普通图解、开题、离线学习页规范位于 `src/engine/*-spec.md`。`src/prompts/learning-summary.md` 的讲解与延伸交互部分管理循序渐进教学的 start/respond/hint/next/goal 行为，主线与分支每次请求均读取当前覆盖；JSON 行输出协议保留在 `learning-workflow.mjs`。每条线程从已保存问答独立恢复目标，图解追问与后台补图同样支持分支。

`src/prompts/learning-summary.md` 的摘要部分同时管理讨论与学习分支摘要。摘要读取角色依据、地图原句引用、资料快照和已完成追问；缓存同时核对内容及有效摘要提示词，修改规则后的下一次生成不会误用旧缓存。接受摘要保留资料快照，修订同一张卡片时旧正文与来源一起存入历史。复述校正原则在请求尾部再次声明，避免旧的本机覆盖把原回答当作唯一真值。

讨论角色与主持人的共同补充也在 `src/prompts/`；角色定义仍在 `perspectives.mjs`。用户覆盖文件保存在本机 `prompt-overrides/`，恢复默认不会修改源码。设置页可编辑《学习与摘要规则》和《正文表达与公式排版》，并可查看《医科安全规则》；原先的「循序渐进教学」「摘要与纠错」等已并入《学习与摘要规则》。

## 数据位置

macOS：`~/Library/Application Support/CognitiveStudio/`
Windows：`%APPDATA%/CognitiveStudio/`

- `provider.json`：模型连接元数据与加密后的密钥。
- `learning-data/`：学习项目与讨论。
- `prompt-overrides/`：本机提示词覆盖。

菜单「文件 → 打开数据目录」可定位。项目迁移复制学习项目与关联讨论，导入时重新编号并修复来源；排除机器设置。API密钥不是项目的一部分。开发测试可用 `VIBE_STUDIO_DATA` 指向临时目录。


## 仓库主框架与网页版

main分支的根目录为Electron主框架：electron/、src/、tests/、package.json、docs/与.github/workflows/。合作者原网页版迁入web/，原有vendor、模板、脚本、Windows启动器和说明一并保留。两个入口的相对路径结构未改变，分别运行；根目录的npm命令只面向Electron。

## Mac本机交付

`update:mac`串联打包与安装，`install:mac`校验发布ZIP中的App版本、Bundle ID及签名，等待旧App退出后先复制验证，再替换并打开指定路径的新App。替换失败恢复旧App，旧App按正常废纸篓机制移除，不改用户数据目录。App简称为一问生枝，产品全称为一问生枝｜探索式学习工作台；技术package名称和Bundle ID保持兼容。

## 1.0 文件管线

`FileStore` 保存原件与结构化来源；`file-worker.mjs` 在受限工作线程中调用 PDF.js、图片解码、Office XML 和旧 Office 适配器。解析与模型 OCR 复用持久任务服务。文件选择按资料库/主题保存在本机浏览器存储，发送时服务端根据来源范围和当前问题选段，附带文件/页码/幻灯片标签。文字与图片分别通过模型的文本和视觉输入发送，Chat 与 Responses 共用同一上下文。

原件与解析属于项目 `source/`，不进入模型设置。独立资料库属于 `learning-data/_library/`，新建项目复制所选文件，不移动原件。解析不启动外部程序，也不执行文件宏或下载链接。详见 FILES-v1.md。

## 1.0.1 讨论关系

学习页按讨论 `origin.slug/qa` 派生重开入口，不改写原问答，也不要求先生成摘要。项目 revision 包含讨论关系签名，打开着的学习页会更新节点；旧讨论在读取时自动补出。

`POST /api/discuss/integrate` 接收 `id`、`kind: summary|branch`、已有 `slug` 或 `newProject/title`，可选 `role`。保存后在讨论的 `integrations` 记录目标项目、问答及分支。确定性编号使重复提交幂等，新建项目无需模型调用。归属项目与原始来源分别保存，跨项目空来源不回退成原项目的问答。项目 ZIP 和导入器保留并修复关系。

## 图解与导出（1.0.2）

`src/engine/diagram.js` 在学习页、讨论快速讲解和离线阅读器中共享 SVG 校验与失败提示。`export.mjs` 为 HTML、Markdown 和项目 ZIP 创建同一份已保留快照；临时页的未标记追问及下级页同样排除。讲义按父子关系排列学习页，保留选段、问答锚点及图解步骤，把关联讨论嵌入附录。ZIP 额外附带自包含 `index.html`，导入时只读取可迁移数据，不执行 HTML。原网页版通过相对导入复用这些模块，需要根目录依赖。

## 连续学习与来源（1.0.3）

`workflow-state.mjs` 统一完整来源问答、显式材料范围、持续成果预算、分支摘要草稿及讨论搜索。分支摘要生成不改问答；接收时核对分支修订摘要并写入保留成果卡片。讨论摘要保存生成时的内容修订，追问后必须重写；接收修订版更新原卡片并保留历史。

`SourceUI` 使用本轮实际发送的段落快照建立引用锚点；引用编号不匹配时明确提示。地图 refs 对照角色字段验证逐字引文，至少两个角色才可进入共识。旧记录的 ids 回退到完整主张，不伪造精确引文。

`web/serve.mjs` 继续支持 run/stop/项目启动入口，但复用主服务。`WebProvider` 兼容原 settings.json，不改变 Electron 的系统密钥存储。

## 项目目录（1.1.0）

`WorkspaceStore` 在 `learning-data/_workspaces/index.json` 保存项目元数据和 learning/discussion 成员引用。成员只属于一个未移除分组；归档后仍可读，不能新增。移除只软删分组，资料与对话不动；恢复保留归属，已移到其他分组的对话不会被抢回。损坏的索引不静默重建。

项目文件位于 `_workspaces/files/ws-UUID/`，通过原 FileStore 解析与显式勾选。学习提问时把选中的共享附件复制进当前对话，保留单场 ZIP 的可迁移性。项目归组不会给模型自动注入其他对话。项目分组整体导入导出暂未提供。

`/api/workspaces` 提供创建、查询、归档、恢复、排序与成员操作，详情每页 30 条；侧栏显示前五场，详情可搜索翻页。原有 `/api/projects` 仍表示学习对话，保留兼容。

模型服务优先调用 `ProviderVault.configAsync/saveAsync`，Electron 使用 safeStorage 异步接口并对操作设 15 秒等待上限，兼容旧密文。公共设置、历史和页面读取不解密密钥。同步接口只保留非桌面适配兼容；不得重新在 Electron 请求路径调用。依据：[Electron safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage)。

### 本地文件夹项目（审计前候选）

Electron 通过固定 IPC 动作调用原生目录选择器，`WorkspaceFolders` 在 `_workspaces/local-folders.json` 保存本机目录引用。普通 HTTP 请求不能指定任意文件夹路径。按层浏览每层最多500项，忽略隐藏项、依赖/构建目录和符号链接；导入校验相对路径、真实路径与文件大小，只复制明确选中的支持格式，每批最多50份。目录操作串行保存避免多窗口覆盖。文件解析复用 FileStore，退出停止解析。

导入保留原文件及目录结构；按文件夹编号、相对路径和哈希复用未变快照，变更后生成新副本以保留历史证据。新副本默认不附到提问，用户在项目资料中勾选后发送。断开仅删除本机连接，已导入资料保留。路径不进入单场学习项目导出。原网页版使用文件夹选择上传快照，无持续目录连接。

UI审查第一阶段将共用导航收敛到 chat-history.js，页面只保留设置节点，由挂载函数创建一致的侧栏。项目按对话／资料分区，模式筛选在服务端分页前完成。技术模式ID不变，原理到实现对应levels，制度到文化对应branches。完整审查范围见 UI-REVIEW-phase1.md。
