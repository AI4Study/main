# 代码复用说明

本目录基于 [Tasihi89/vibe-learning](https://github.com/Tasihi89/vibe-learning)，许可证为 MIT，原文见 `LICENSE`。

- 来源提交：`a3c73c5c16fa22eee403c3c94f89847f91c055e7`（main，2026-11-30 下载）
- 下载方式：GitHub 源码压缩包。当时 `git clone` 连接被重置，压缩包与该提交的文件树一致。
- 本改编：Windows 版 + OpenAI 兼容接口 + 多视角探讨、临时/保留、材料、互串、导出与文件工厂。学习页的主体和分步图渲染没有重写成别的框架。

## 原样保留

`check.mjs`、`e2e.mjs`、`setup.mjs`、`vendor/`、`docs/images/`、`mac/`、`install.sh`、`SKILL.md`、`LICENSE`、`CLAUDE.md`。

`mac/`、`install.sh`、`setup.mjs`、`SKILL.md` 是原项目的 Mac 安装方式，Windows 不使用它们，留着是为了对照和以后同步上游。

## 改过的文件

- `render.mjs`：首页的项目计数和「最后问的问题」不把从探讨带回的摘要卡片算成一个问题。
- `serve.mjs`：默认数据目录改为本项目的 `data/`；浏览器在 Windows 上用 `start` 打开。`startAgent()` 不再调用 `claude`，改为向 `data/settings.json` 里的 OpenAI 兼容接口发送流式 `chat/completions`。新增模型接口、材料、会话树、探讨摘要与带回、讲懂一个点、临时分支、导出、项目 zip、文件工厂等接口。删掉了原版「限定工具、只读项目文件夹」那套（模型现在没有工具）。
- `template.html`：学习页加了解说顺序、材料、导出、临时/保留/丢弃、摘要卡片、从探讨分叉、从探讨回来的一页；提问失败提示改为接口和 `start.bat`；「问 Claude」改为「接着问」，不再提示安装 Claude Code；发给模型的材料里补了材料、讲解顺序、保留进主线的分支。
- `home.html`：首页改为「多元认知学习」，分循序渐进和多视角探讨；补了探讨记录的列表和「快速生成一页能带走的学习页」；保留「模型接口」表单（在 `shell.js` 里）。
- `discuss.html`、`perspectives.mjs`：新增。多视角探讨的页面和三种提示词；`summaryPrompt` 也是新加的。
- `shell.js`：新增。所有页面左边的导航和「设置」（模型接口）。
- `zip.mjs`、`standalone.mjs`：新增。只存不压的 zip；能带走的独立学习页（内联 marked、DOMPurify、翻步控制器）。
- `page-spec.md`：新增。文件工厂的回答格式。
- `windows/Launcher.cs`：新增。`多元认知学习.exe` 的源码（.NET Framework 的 csc 编译），先起服务再开 Edge 应用窗口。
- `start.bat`：新增。Windows 双击启动。
- `answer-spec.md`：删掉了「用 Write 写 files/」和「读他的文件」这类要求——模型没有工具；材料改由学习页的「材料」显式提供。学习页的格式规则没动。
- `topic-spec.md`：不再要求找不到的来源；`sources` 可以留空，不许编网址或假装读过文件。
- `schema.md`：补了 `order`、`retention`、`origin`、`kind: "summary"`、`materials/`、`discussions/` 和接口清单。
- `AGENTS.md`、`README.md`、`docs/design.md`：改成这一份的事实：联网接口、Windows 启动、新增的功能和理由。
- `.gitignore`：忽略 `data/`、`release/`、`local/`。

学习页、分步图、问答记录格式沿用原项目。本改编没有把页面改写成 React。

## 原创部分（相对上游）

多视角探讨的协议与三种模式提示词、地图可追溯；学习与探讨之间的双向分叉、来源锚点、摘要生成与接收；临时/正式备注模型；材料挂载；讲义导出与独立学习页工厂；Windows 启动与联网接口适配。逐项在 `docs/design.md` 说明。