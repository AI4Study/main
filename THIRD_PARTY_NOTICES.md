# 来源与许可证

本项目功能底座来自用户提供的 main-main (1).zip，压缩包记录的提交为 b4459e073d7bded66ac98d6c3976678c23d2dc46。Vibe Learning 上游为 Tasihi89/vibe-learning（MIT），原许可证保存在根目录 LICENSE 与 src/engine/LICENSE。合作者的复用记录保存在 src/engine/REUSE_MANIFEST.md。

src/engine/ 保留新版完整图解、学习树、复述、讨论、材料、导出与文件工厂。桌面适配修改集中于 serve.mjs、render.mjs、shell.js、discuss.html、standalone.mjs，明细见 docs/INTEGRATION.md。

DOMPurify、marked、KaTeX 及字体位于 src/engine/vendor/，各许可证保留在原目录。@xmldom/xmldom（MIT）用于离线SVG结构清理，分发包中的许可证随依赖保留。
Electron 及 Chromium、Node.js 等运行时许可证由 Electron 打包产物附带。

DeepSeek Harness 的会话侧栏结构和样式改编自上游提交 `841f76d3c51966375ebed9b25512ebce4ac02079`。版权归 DeepSeek 所有，MIT 许可证保存在 `src/engine/vendor/deepseek-harness.LICENSE`。会话和模型底座使用官方 npm 的 `dsh-session`、`dsh-session-persistence`、`dsh-session-persistence-jsonl`、`dsh-session-projection`、`dsh-llm`、`dsh-token-meter`、`dsh-compaction` 和 `dsh-compaction-basic`（`@deepseek-ai`，均锁定 `0.2.2-rc.5`），由 Cordis 装载。

CodexControl 仅作为桌面软件形态参考，没有复制其账户管理或平台代码。

1.0 文件解析工具（随 npm 依赖分发，许可证保留在对应包目录）：

- pdfjs-dist / PDF.js 6.5.438 — Mozilla，Apache-2.0。PDF 全页文字提取和按需页面渲染。
- MiniSearch 7.2.0 — MIT。本地文档全文检索。
- @napi-rs/canvas 1.2.1 — MIT。图片解码、缩图和 PDF 渲染画布，底层 Skia 相关许可证随包分发。
- fflate 0.8.3 — MIT。Office 压缩文档的内存解压。
- cfb 1.2.2 — SheetJS，Apache-2.0。旧版 PPT 复合文件容器读取。
- word-extractor 1.0.4 — MIT。旧版 DOC 正文提取。

以上解析过程不执行文件中的宏、脚本或外部连接。视觉识图通过用户选择的模型 API 完成，不捆绑独立云解析服务或模型密钥。

启动动画移植自用户提供的开场项目，仅接入 2.4 秒场景。Logo 来自用户提供的图片及其分层矢量稿；手绘问号署名 vectordoodle（源文件标注 CC Attribution），保留原署名。志莽行书子集字体遵循 SIL OFL 1.1；出处及许可证保存在 assets/brand/CREDITS.md 和 assets/brand/fonts/OFL.txt。
