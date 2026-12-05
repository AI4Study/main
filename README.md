# 一问生枝｜探索式学习工作台

App 名称：**一问生枝**。一个基于 Electron 的 AI 学习工作台：先看清不同观点，再把不懂的概念一步步讲懂。

当前开发版本：**v1.1.0 候选版（待审计，尚未正式发布）**。`main` 以仓库根目录的 Electron 程序为主框架；原网页版保留在 [`web/`](web/)。

## 直接下载安装

1.1.0 安装包当前仅供本地验收，等待后续审计后再统一发布。已发布版本见 [Releases](https://github.com/AI4Study/main/releases)。正式发布时提供：

- **Apple 芯片 Mac**：下载 `Yiwen-Shengzhi-1.1.0-mac-arm64.dmg`，打开后将应用拖进 Applications。
- **Windows x64**：下载 `Yiwen-Shengzhi-Setup-1.1.0-x64.exe`，双击一键安装；免安装使用 `Yiwen-Shengzhi-Portable-1.1.0-x64.exe`。

升级保留本机学习记录和模型设置；macOS若无法解密原密钥，需要重新填写API Key。当前安装包尚未配置开发者签名与公证，首次下载运行可能出现系统来源提示。完整说明见 [发布说明](docs/releases/v1.1.0.md)。

| 工作区 | 用途 |
| --- | --- |
| 侧栏 · 分枝（多角度分析） | 文理交叉独立发言；高低层次、学科分支逐轮回应，再由主持人整理 |
| 侧栏 · 延伸（循序渐进） | 分步图解、选中追问、复述、学习树与侧栏快速讲解 |

两个模式共用聊天输入区，切换时分别保留草稿，共享材料、来源记录和模型连接。学习页的回答完成后，点击回答下方的「生成离线学习页」，即可下载这条回答的互动 HTML。

## 1.1.0：项目目录与逐轮讨论

- 桌面端可从本地文件夹新建项目或连接已有项目，按目录浏览、选择文件导入、刷新和打开原文件夹。浏览器可导入文件夹快照。原件不被修改，导入后仍需在提问时勾选发送。
- 侧栏「项目」把多场学习和讨论归入同一课题；可新建、改名、搜索、排序、归档、移入/移出对话。移除分组不删除学习内容，可恢复。
- 项目资料通过「项目资料」上传、选择；只发送本轮勾选的文件，归组不会自动合并上下文。共享附件随学习对话复制，原有单场导出仍可迁移。
- 三种讨论均按顺序发言、边生成边展示、每份发言立即保存。文理交叉互不可见；高低层次、学科分支读取前文并承接或纠正。主持人标明依赖关系，附和不等于独立验证。
- 界面采用接近 Notion 的轻侧栏、阅读列和连续发言布局，沿用已有学习树、资料与自定义教学规则。
- 旧对话保留在未分组记录中，可从记录菜单「移到项目」整理。项目分组暂不整体导出；各场对话继续使用原有 ZIP 导出。

## 1.0.7：运行与功能审计修复

包括 1.0.6 的全部修复，并补齐损坏子分支缓存的恢复标记与回归验证。

- 会话缓存损坏时从原始问答恢复上下文，保留损坏日志用于核查。
- 追问沿正确分支继承此前发送的材料快照和原图；本轮显式选择优先，缺失原图会说明。
- 生成过程中保留分支的操作不会被后续流式保存覆盖。
- 等待区显示真实接口阶段与已等待秒数，不再轮播未经证实的推理步骤。
- [审计范围、复现与限制](docs/AUDIT-v106.md)。

## 1.0.5：同步会话、附件与历史更新

- 纳入同伴最新会话底座、响应流和长对话压缩，保留原始记录以支持精确分支。
- 附件全文索引、PDF 按需翻页；历史重命名、置顶、搜索和可恢复删除。
- 关闭窗口可选择后台运行或退出并记住选择；临时对话独立存储。
- 教学编辑并入「设置 → 学习与摘要规则」，保留主线与分支教学继承、摘要证据与纠错。完整变更见 [1.0.5 发布说明](docs/releases/v1.0.5.md)。

## 1.0.4：整合教学与证据保留

- 完整纳入 `gpt-1-24-repair` 与 `vibelearning-repair`，保留逐轮教学、交互图、后台补图、统一历史与附件、学习地图及选择导出。
- 设置 → 学习与摘要规则中，可分别修改「循序渐进教学」「普通图解讲解与复述」「摘要与纠错保留」，保存后下一次请求生效。
- 主线和学习分支共享教学规则，各自保存目标；分支支持提示、换目标、图中某步追问与补图。
- 摘要读入角色依据、原句引用、资料快照及追问纠正，接回主线仍能核对来源；规则变更后重新生成会刷新缓存。
- 复述不把历史回答当成唯一正确性标准，允许有依据地纠正旧回答。

## 1.0.3：连续学习与可追溯讨论

- 从学习选段进入讨论前，核对完整来源问答和勾选材料，确认后再发送。
- 学习分支支持摘要预览、编辑并接收结论；成果卡片挂回来源处并持续进入后续上下文。
- 追问读取同视角历史，重写摘要吸收新增问答；地图可核对具体原句，单方意见不会算作共识。
- 回答按资料编号核对原文快照，模型知识统一标示未独立核验；讨论记录支持搜索、分页并按最近活动排序。

## 1.0.2：图解、导出与迁移

- 图解失败时显示提示和图意；独立页按实际章节生成目录。
- 讲义保留原文选段与探索来源，摘要链接跳到内嵌讨论附录。
- 项目 ZIP 排除临时对话，自带可离线翻图的 `index.html`。

## 1.0.1：讨论与学习互通

从学习页分叉的讨论直接显示在原问答下和地图中，旧讨论自动补出入口，无需先接收摘要。独立讨论可选择已有或新建项目，保存摘要、整场讨论或某个视角为可继续学习的分支；重复点击不创建重复卡片。

## 1.0：图片与文件学习

在工作台、学习页或讨论页点击 **「＋ 图片 / 文件」**，可多选上传或拖入文件。等待本机解析后预览，勾选本次资料及发送范围，再正常提问。

| 文件 | 内置解析能力 |
| --- | --- |
| PDF | 按页提取文字；按需生成指定页的视觉预览；扫描页可用视觉模型识别 |
| PPTX / PPT | PPTX 提取幻灯片文字、讲者备注与可识别图片；旧 PPT 为基础文字提取 |
| DOCX / DOC | DOCX 正文、表格文字和图片；旧 DOC 正文 |
| XLSX / ODT / ODP / ODS | 表格保存值或文档/幻灯片文字，不执行公式、宏和外部连接 |
| PNG / JPEG / WebP / GIF / BMP | 本机缩图，发送原图给视觉模型，或先做模型 OCR 转写 |
| TXT / Markdown / CSV / JSON / HTML | 分段提取文字，保留行号来源 |

图片识别使用你配置的模型 API，模型必须支持视觉输入。普通文档文字在本机提取，不要求安装 Office、Python 或额外解析服务。单文件 25MB，一次选择最多 12 份资料、2.4 万字及 6 张图；回答记录会显示实际带上的来源和截取情况。复杂公式、图表及旧 Office 格式请核对原文件。

生成与解析都可在「后台任务」查看。v0.2.9 的后台生成、并发追问保存和超时改进全部保留。[完整使用说明](docs/FILES-v1.md)。

## 当前功能

- 文理交叉、原理/机制/实现、文科学科分支三种探讨方式。
- 三视角初次发言互相隔离，地图条目可追溯并继续追问。
- 图解逐步呈现，支持四种讲解顺序、选中追问和复述。
- 分支区分临时、保留与丢弃；摘要经确认后带回主线。
- 文本材料管理，HTML、Markdown 资源包和项目 ZIP 导出。
- 侧栏快速讲解、设置内教学规则编辑、托盘和快捷键。
- URL、模型名、API Key 配置与真实连接测试；密钥通过系统安全存储加密。

角色均为同一 AI 模拟的视角，不代表三位独立专家。允许真实共识，不强制制造对立观点。

## 从源码启动（主框架）

需要 Node.js **22.13 或以上**和 npm。

两人协作时建议统一使用 Node.js **24.x**。Windows目前仍需调试！请先看 [Windows 协作与调试指南](docs/WINDOWS_COLLABORATION.md)，也可依次双击 `windows/setup.cmd`、`windows/start.cmd`。开发时可运行 `npm run doctor` 检查环境。

```sh
npm ci
npm start
```

若 Electron 官方下载网络不可达，可使用镜像；下载器仍核对 Electron npm 包提供的校验值。**注意两种终端的写法不同**，照抄下面第一行会在 PowerShell 里报错：

```sh
# macOS / Linux 终端
ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ ELECTRON_CUSTOM_DIR=45.5.0 npm ci
```

```powershell
# Windows PowerShell：先设变量，再安装，装完清掉
$env:ELECTRON_MIRROR='https://npmmirror.com/mirrors/electron/'
$env:ELECTRON_CUSTOM_DIR='45.5.0'
npm.cmd ci
Remove-Item Env:ELECTRON_MIRROR, Env:ELECTRON_CUSTOM_DIR
```

`npm ci` 停在 `TypeError: fetch failed` 且 `node_modules/electron/dist/electron.exe` 不存在，就是这一步没装上，按上面设镜像后重跑。Windows 用户可双击 `windows/setup.cmd`，它会在官方源失败时自动改用上面的镜像重试一次。

浏览器开发预览：

```sh
npm run dev
```

打开 <http://127.0.0.1:4186>。开发预览中的 API Key 只存在当前进程内存，重启后需重新填写。

## 连接模型

在「模型与设置」依次填写：

| 字段 | 填写内容 |
| --- | --- |
| URL | 服务商的 Base URL，含所需版本前缀，如 `https://api.example.com/v1`；也支持完整接口地址 |
| 模型名 | 服务商提供的精确模型 ID |
| API Key | 你在该服务商处的密钥，已保存时留空可保留 |

点击 **连接模型**，程序保存当前填写的配置并发送一次简短请求。仅保存配置不会显示为连接成功；更改已保存的配置后，旧测试结果失效。

高级设置包含 Chat Completions / Responses 协议、推理档位和 30–900 秒超时。具体档位是否可用由模型决定；不确定时使用服务商默认。

“已连接”表示最近一次测试成功，不代表持续在线监控。普通学习生成仍需网络与服务商额度；已有记录、翻图和离线导出不需要再次调用模型。

## 快捷操作与数据

- `⌘/Ctrl + Shift + L`：快速讲解；快捷键被占用时可使用菜单。
- 设置内的「学习与摘要规则」：修改教学及摘要规则。记录目录见下方。
- 「导入项目」：先解压项目 ZIP，再选择含 `topic.json` 的文件夹；会导入副本。
- 项目迁移包含学习项目及关联讨论，不携带本机模型密钥。

默认数据目录：

- macOS：`~/Library/Application Support/CognitiveStudio/`
- Windows：`%APPDATA%/CognitiveStudio/`

## Mac 本机更新

在Mac完成开发与验证后执行：

```sh
npm run update:mac
```

自动打包、校验、退出旧App、替换安装并打开新版「一问生枝」。旧名称「多元认知学习.app」及旧的「一问生枝.app」会移入废纸篓，Applications只保留最新版；学习记录与模型设置沿用CognitiveStudio目录。已完成打包时可用`npm run install:mac`。如果旧版未响应退出，安装器会停止替换，提示先从App菜单退出后重试。

CI构建使用`npm run dist:mac`，只生成安装包。此流程不会定时下载更新；由维护者执行本机更新时自动完成安装与启动。

## 检查与打包

```sh
npm run check
npm test
npm run pack
```

在对应操作系统构建安装包：

```sh
npm run dist:mac
npm run dist:win
```

构建产物默认在 `release/`。GitHub Actions 提供手动触发的两端构建工作流，见 [.github/workflows/build-desktop.yml](.github/workflows/build-desktop.yml)。已发布的安装包见 [Releases](https://github.com/AI4Study/main/releases)。

## 版本状态

v1.0.3正式更名为「一问生枝｜探索式学习工作台」，App为「一问生枝」。新增Mac本机更新安装与自动启动流程，安装替换及失败恢复有回归验证。

v0.2.7在生成接口中明确报告本机密钥解密失败，避免显示笼统的连接提前结束；含0.2.6全部快速讲解优化，41项回归通过。

v0.2.6补齐快速讲解连续追问、显式选择主对话/学习树/临时分支，以及流式首段和真实生成阶段显示；40项自动回归通过。详见[快速讲解与响应优化](docs/QUICK-v026.md)。

v0.2.5已整合UI优化及退出流程修复，37项核心回归、桌面及原网页版的四尺寸交互检查通过。已用本机模拟模型完成连接、学习提问、三视角与主持人地图、图步切换和侧栏讲解操作，详见[UI整合验证](docs/UI-v024.md)。Windows新UI仍需实机验收。

v0.2.2 基础复核及 Windows 协作适配后的语法检查和 **35 项自动回归通过**（本机 macOS 与 Windows 各一次）。已在隔离的 macOS 原生窗口，用本机模拟 API 验证连接成功/401失败、Responses 参数、地图追问、摘要重写、侧栏恢复与图步恢复。Windows 已用安装包完成安装、启动与卸载验收。

第 35 项是为 `api/ask` 多轮对话补的用例：桌面引擎移植时漏搬了 `flatten()`，导致学习页每次提问都报 `flatten is not defined`，而原有 34 项全部通过——因为没有任何用例走这条路径。改动后端后请确认该项仍覆盖到位。

Windows 安装依赖若停在 `TypeError: fetch failed`，是 Electron 官方源不可达；双击 `windows/setup.cmd` 会自动改用 npmmirror 重试，手动方式见上文两种镜像写法。

当前 Mac 预览包未做开发者签名与公证；Windows 安装包同样未配置发布者签名，首次运行会有 SmartScreen 提示。界面缩放、托盘快捷键、中文路径导出等人工验收项仍需逐项确认。本轮未重新使用真实 K3 密钥测试，不把审计报告的真实模型结果当成本轮验证结果。

## 开发与文档

| 文件 | 说明 |
| --- | --- |
| [CHANGELOG.md](CHANGELOG.md) | 各版本的用户可见变化 |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | 窗口、引擎、API 与数据边界 |
| [docs/RECHECK-v022.md](docs/RECHECK-v022.md) | 二次复核发现、修复与证据 |
| [docs/INTEGRATION.md](docs/INTEGRATION.md) | 合作者新版的接入记录 |
| [docs/ROADMAP.md](docs/ROADMAP.md) | 后续开发顺序 |
| [docs/GITHUB_AND_MARKDOWN.md](docs/GITHUB_AND_MARKDOWN.md) | 上传 GitHub、修改 Markdown 与协作步骤 |
| [docs/UI-v024.md](docs/UI-v024.md) | v0.2.4界面改进与实际验证范围 |
| [CONTRIBUTING.md](CONTRIBUTING.md) | 参与开发和提交修改 |
| [docs/WINDOWS_COLLABORATION.md](docs/WINDOWS_COLLABORATION.md) | Windows 安装、GitHub Desktop 协作、调试与打包 |

代码入口：`electron/` 为桌面层，`src/engine/` 为学习与讨论引擎，`src/core/` 为模型和数据适配，`src/desktop/` 为首页、浮窗与设置。

## 原网页版

原项目完整保留在 [`web/`](web/)，可单独运行：

```sh
cd web
npm start
```

网页版的启动方式、API配置和数据目录见 [web/README.md](web/README.md)。桌面端与网页版分别维护，后续新增产品功能优先进入根目录主框架。

## 来源与许可证

学习底座来自 [Tasihi89/vibe-learning](https://github.com/Tasihi89/vibe-learning) 及合作者的扩展版本，保留 MIT 许可证和相关第三方声明。CodexControl 仅作为桌面软件形态参考。

详见 [LICENSE](LICENSE)、[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) 和 [src/engine/REUSE_MANIFEST.md](src/engine/REUSE_MANIFEST.md)。
