# 代码复用说明

本目录基于 [Tasihi89/vibe-learning](https://github.com/Tasihi89/vibe-learning)，许可证为 MIT，原文见 `LICENSE`。

- 来源提交：`a3c73c5c16fa22eee403c3c94f89847f91c055e7`（main，2026-11-30 下载）
- 下载方式：GitHub 源码压缩包。当时 `git clone` 连接被重置，压缩包与该提交的文件树一致。

## 原样保留

`answer-spec.md`、`topic-spec.md`、`schema.md`、`render.mjs`、`check.mjs`、`e2e.mjs`、`setup.mjs`、`template.html` 的学习页结构、`vendor/`、`docs/`、`mac/`、`install.sh`、`AGENTS.md`、`CLAUDE.md`、`SKILL.md`、`LICENSE`。

`mac/` 和 `install.sh` 是原项目的 Mac 安装方式，Windows 不使用它们。

## 改过的文件

- `serve.mjs`：默认数据目录改为本项目的 `data/`。浏览器在 Windows 上用 `start` 打开。`startAgent()` 不再调用 `claude`，改为向 `data/settings.json` 里的 OpenAI 兼容接口发送流式 `chat/completions`。新增 `GET/POST /api/provider`。密钥只写入 `data/settings.json`。
- `home.html`：首页改为「多元认知学习」，分成循序渐进和多视角探讨两种模式，并保留「模型接口」表单。
- `discuss.html`、`perspectives.mjs`：新增。多视角探讨的页面和三种提示词。vibe-learning 没有这部分。
- `template.html`：提问失败时的提示改为接口和 `start.bat`，不再提示安装 Claude Code。
- `README.md`：开头补了 Windows 的启动方式。
- `.gitignore`：忽略 `data/`。
- `start.bat`：新增。Windows 双击启动。

学习页、分步图、问答记录格式沿用原项目。本改编没有把页面改写成 React。
