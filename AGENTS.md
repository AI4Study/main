# Vibe Learning：给维护它的 AI 看

新开一个会话，先读这一页：产品是什么、怎么运转、改东西要守的规矩。在这个目录里开会话，Claude Code 会自动读到它（`CLAUDE.md` 引用了它），Codex 也会读。给人看的说明在 `README.md`；页面和回答为什么是现在这样，在 `docs/design.md`。

**本机如果有 `local/` 文件夹**（不进 git），里面是维护者自己的笔记，先读 `local/NOTES.md`，它补充、也优先于这一页。

学习者用中文，回复也用中文，用大白话，少用缩写和行话。

## 一分钟了解

这是「多元认知学习」，从 vibe-learning（MIT）改来的 Windows 版。学习页沿用原项目；模型调用换成了学习者在左侧「设置」里填的 OpenAI 兼容接口，不再需要 Claude Code。在这之上加了三样原项目没有的东西：多视角探讨、临时/保留/丢弃的备注、双向互串，以及材料、导出、文件工厂。

```
浏览器里的页面  ⇄  serve.mjs（本机服务，127.0.0.1:4178）  ⇄  OpenAI 兼容接口（data/settings.json 里的地址、模型、密钥）
                         │
                  data/<项目>/：topic.json、data/qa/<id>.json、materials/、files/
                  data/discussions/<id>.json：一场多视角探讨
```

- **启动**：双击 `start.bat` 或 `release/…/多元认知学习.exe`（后者带便携 node，先起服务再开 Edge 窗口）。第一次用，在左边「设置」填接口地址、模型名、密钥；密钥只写进 `data/settings.json`，不进项目、不进导出。
- **开新项目**：首页写一句话 → `POST /api/new` 建好 `<项目>/topic.json`（带 `preparing`）→ 页面跳到 `/<项目>/?ask=<原话>`，自己开始回答这句话。同时服务在后台（`prepareTopic`）照 `topic-spec.md` 让 AI 起标题、写底稿、想几个接着问的问题，写回 `topic.json`；页面发现它变了，不刷新就换上新标题。
- **提问**：`template.html` 里的 `buildPrompt()` 把材料拼成一条消息：学习者是谁、项目、资料线索、底稿、讲解顺序、挂着的材料、`answer-spec.md` 全文、这一页是怎么一路长出来的、这一页最近 5 个问答、保留进主线的分支、是不是在备注卡片里问的、问题本身。发到 `api/ask`，服务用 `runAgent()` 起 `startAgent()`，把 prompt 发到 `chat/completions`（流式）。回答是一行一个 JSON（文字块、图块），服务边收边转给页面，页面边收边画，写完存成 `data/qa/<id>.json`。
- **模型能碰什么**：什么都碰不到。它只收到拼好的文字，不读文件、不上网、不运行命令。要给它材料，让学习者在学习页的「材料」里贴，或者在开题底稿里写。
- **多视角探讨**：`/discuss/`。三种模式（`perspectives.mjs` 的 `MODES`）各跑三份发言，再跑一次整理，产出共识与分歧地图。每项地图带着发言 id，页面上点得回原发言。看完可以生成摘要，带回原来的学习页（`POST /api/artifacts/accept`）。
- **备注的临时和正式**：从回答里选中一段接着问，默认是一条**临时**备注（`retention: "temporary"`）：不进目录、不进后面的上下文、不进导出；点「保留进学习树」才转正式，它出自的那几级也一起保留；点「丢弃」删掉。关闭侧栏只是从眼前消失，临时备注在目录下面的「临时」里找得回来。
- **互串**：学习页选中一段 → 选择条上的「分叉探讨」带着项目、那一页、那段话去 `/discuss/`；谈完生成的摘要作为一张 `kind: "summary"` 的卡片挂回那一页。探讨页每条发言上的「讲懂这个」在侧栏用同一套回答格式讲，点「保留进学习树」成为原项目里的一条临时备注，链接回学习页接着问。
- **导出和工厂**：学习页顶栏「导出」出讲义（Markdown 压缩包 / 单文件 HTML）或整个项目 zip；首页的「快速生成一页能带走的学习页」按 `page-spec.md` 生成一个独立 HTML，不建项目。
- **页面自己更新**：开着的页面每两秒问一次 `api/rev`。`template.html`、`home.html`、`answer-spec.md` 改了就刷新；`topic.json` 变了就重新取项目信息。

## 换成别的模型

只有 `serve.mjs` 的 `startAgent()` 在发请求：输入是一段文字（提示词），输出要边写边交出文字（`onDelta`），最后给出全文；用 `data/settings.json` 里的 `baseUrl`、`model`、`apiKey`。换供应商就改这一个函数（Responses、Gemini、本机 Ollama 的接口都不一样），画图的质量要实际问几个问题看看，回答格式在 `answer-spec.md`。不要把工具的调用方式加回来：现在的页面和提示词都按「模型什么都碰不到」写。

## 文件

| 文件 | 用途 |
|---|---|
| `SKILL.md` | Claude Code 的 skill：打开、我想学 X、更新、能读整台电脑、出问题、卸载 |
| `install.sh` | 安装和更新（Mac）：下载到 `~/.claude/skills/vibe-learning/`、找或下载 Node、运行 `setup.mjs` |
| `setup.mjs` | 装好以后做的事：检查 Claude Code、做图标、桌面快捷方式、打开首页，最后打印给用户的几句用法 |
| `serve.mjs` | 本机服务，也是命令行：`node serve.mjs` 打开首页，`node serve.mjs <项目>` 打开某个项目，`stop` 关掉，`run` 前台运行。首页、开新项目（后台开题）、学习页、存取问答、提问、材料、探讨、摘要带回、导出、文件工厂都在这里 |
| `render.mjs` | 现场把 `topic.json` 和回答格式填进 `template.html`；首页的项目列表；检查一个项目的数据格式 |
| `template.html` | 学习页，所有项目共用，不为某个项目改它。AI 画的 SVG 在这里清理（去掉脚本和外部资源、给 id 加前缀）后放进页面。顶栏的讲解顺序、材料、导出，备注的临时/保留/丢弃，摘要卡片，都在这里 |
| `home.html` | 首页：开新项目、学过的项目、多视角探讨的记录、收进来的思维模型、快速生成学习页 |
| `discuss.html` | 多视角探讨页：三种模式、三份发言、共识与分歧地图、讲懂这个、摘要带回 |
| `perspectives.mjs` | 探讨用的提示词：`MODES`（三种模式的角色）、`rolePrompt`、`mapPrompt`、`summaryPrompt`，以及发言/地图的校验 |
| `shell.js` | 所有页面左边的导航和「设置」（模型接口）表单 |
| `zip.mjs` | 只存不压的 zip 写入器，导出讲义和项目迁移用 |
| `standalone.mjs` | 能带走的独立学习页：把块打包成一个 HTML，内联 marked、DOMPurify 和翻步控制器 |
| `answer-spec.md` | 回答格式：页面上的 AI 每次都照它答 |
| `topic-spec.md` | 开题：新项目建好后，后台的 AI 照它起标题、写底稿、想接着问的问题 |
| `page-spec.md` | 文件工厂：一个话题生成独立学习页时的回答格式（只有 text、draw、steps） |
| `schema.md` | 数据目录、`topic.json`、`data/qa/`、`materials/`、`discussions/` 的格式，和接口清单 |
| `check.mjs` | `node check.mjs <项目目录>`：查数据格式，再用无头 Chrome 打开学习页，宽屏、中等窗口、大屏、手机各一次，把各项交互都点一遍。Windows 上用 `CHROME=…` 指定 chrome.exe |
| `e2e.mjs` | `node e2e.mjs <服务地址> <一句话> <截图目录>`：用 Chrome 调试协议按真实时间走一遍「首页写一句话 → 跳进新项目 → 等回答写完」，会真的花一次回答的额度 |
| `start.bat` | Windows 双击启动：找 node，运行 `serve.mjs` |
| `windows/Launcher.cs` | `多元认知学习.exe` 的源码：先看服务在不在，不在就起（优先用 `node/node.exe`），再用 Edge 的应用窗口打开首页 |
| `release/` | 打好的 Windows 包（便携 node + exe + 全部页面），不进 git |
| `SKILL.md`、`install.sh`、`setup.mjs`、`mac/…` | 原项目的 Mac 安装和 Claude Code skill，这一份不用；留着是为了对照和以后同步上游 |
| `vendor/` | 页面用的开源库（marked、DOMPurify、KaTeX），服务从 `/_vendor/` 发给页面，不从 CDN 取 |
| `docs/design.md` | 设计记录 |
| `docs/learning-science.md` | 设计背后的研究证据 |
| `docs/images/` | `README.md` 里的截图 |

服务固定在 `127.0.0.1:4178`（`VIBE_LEARNING_PORT` 可改），数据目录默认是本文件夹下的 `data/`（`VIBE_LEARNING_HOME` 可改），见 `schema.md`。`serve.mjs`、`render.mjs`、`perspectives.mjs`、`zip.mjs`、`standalone.mjs` 改过以后再运行 `node serve.mjs`（或双击 `start.bat`），它发现代码变了会自己停掉旧的、起新的；`template.html`、`home.html`、`discuss.html`、`answer-spec.md` 改了不用重启，开着的页面两秒内自己刷新。

## 改东西

- 对页面有意见，改 `template.html`；要改回答格式，改 `answer-spec.md`；改了数据结构，同时改 `schema.md`。改完对每个项目跑 `check.mjs`，有新交互就在 `check.mjs` 里加一项检查，并确认改之前的版本过不了这项检查。
- 想要的是少。加功能前先问学习者；页面上不放操作说明类的文字。`docs/design.md` 里记着试过、去掉了的东西。
- 回答格式和发给 AI 的材料里，不要写让它读文件、上网查：它没有这些工具。要给它材料，走学习页的「材料」或开题底稿。
- 改了 `serve.mjs` 等后端文件，服务又正开着（`curl --noproxy '*' 127.0.0.1:4178/__vl` 有回应、`code` 和现在的文件对不上），改完运行一次 `node serve.mjs`：它发现代码变了会自己重启。页面会自己刷新，服务不会。
- 只在本地提交 git，推送前问学习者。提交说明、代码注释、文档会公开，不写学习者个人的事和他的原话。
- 定下来的设计决定，写进 `docs/design.md`，写清原因。

## 数据

- 学习者的问答和资料，不改不删，除非他要求。改数据前先看清 `data/qa/` 里有哪些文件、各是什么时候写的，他可能刚在页面上问过。
- 他对回答不满意（看不懂、太简略、太白话）：先找 `answer-spec.md` 里是哪一条让回答变成这样，改它。要重画已有的回答时，先把项目的 `data/` 和 `topic.json` 复制到数据目录下的 `_backup/<日期时间>-<项目>/`，再按新格式改写 `blocks`，问题和时间不动。
- 重画被备注引用过的回答：别的问答的 `anchor.text` 是在这个回答里选中的原文，页面靠它找位置。重画后要在新回答里挑对应的那一段，改掉 `anchor` 的 `text`、`start`、`end`，再用 `check.mjs` 确认备注还对得上。

## 测试

- 截图只看得到静态画面，滚动、溢出、图有没有画出来靠 `check.mjs`。看效果用无头 Chrome 截图（Windows 上 Chrome 在 `C:\Program Files\Google\Chrome\Application\chrome.exe`）：`chrome --headless=new --screenshot=<文件> --window-size=1500,1000 --virtual-time-budget=6000 <地址>`。跑 `check.mjs` 时用 `CHROME="C:\Program Files\Google\Chrome\Application\chrome.exe"`。
- 要测真实的提问、开题、探讨、生成学习页，另起一个服务，用临时的数据目录和端口（`VIBE_LEARNING_HOME=<临时目录> VIBE_LEARNING_PORT=4188 node serve.mjs run`），测完删掉，别动学习者真实的数据。关这个测试服务用 `VIBE_LEARNING_PORT=4188 node serve.mjs stop`，不要用 `pkill -f "serve.mjs run"`：学习者自己的服务也是这条命令，会被一起关掉。
- 这条不适用于 Windows 版：`install.sh` 的安装测试（原项目 Mac 用）。
- 在 Claude Code 的 Bash 里测服务时，`curl` 加 `--noproxy '*'`，不然本机请求可能被转给代理。
