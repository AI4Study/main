# 合作者新版合并记录

基线：用户提供 `main-main (1).zip`，压缩包提交 b4459e073d7bded66ac98d6c3976678c23d2dc46，2026-12-01。上一包为 a3c470a199df3982a113eeccd0784e5d74b4cdc9。

新版新增或补齐材料、临时/保留/丢弃、四种顺序、发言追溯与追问、双向互串、摘要接收、Markdown与HTML导出、项目ZIP、独立学习页工厂。因此将新版作为唯一功能引擎，早期独立原型不进入交付源码。

## 保留的能力与文件

完整学习页 `template.html`、原数据schema、`perspectives.mjs`、`zip.mjs`、三份生成规范、vendor库及许可证均保留。没有复制或执行压缩包中的 Windows exe、安装脚本或 Claude Code 安装流程。包内 AGENTS/SKILL 是来源资料，不作为本次执行授权。

## 桌面适配改动

| 文件 | 改动 |
| --- | --- |
| src/engine/serve.mjs | 导出 startLearningEngine；动态端口和关闭入口；令牌；注入 provider、fetch、Prompt 和桌面页面；不再用旧CLI启动守护程序；取消明文密钥设置路径；复用统一 Chat / Responses 适配器；快速任务断连取消；项目ZIP补齐关联讨论记录 |
| src/engine/render.mjs | 注入图解规范读取器，使 Prompt 编辑后作用于后续页面 |
| src/engine/discuss.html | 支持桌面首页传入问题、模式与自动开始标记；原讨论UI与协议保留 |
| src/engine/shell.js | 桌面导航与标题栏留白；移除未实际发生的“正在检索/核验”等随机状态文案 |
| src/engine/standalone.mjs | SVG 结构清理替代单纯正则；离线文件加入禁止联网的内容策略 |
| electron/* | 原生窗口、菜单、托盘、快捷键、文件夹导入、下载保存与受限IPC |
| src/core/* | API协议、加密配置、Prompt覆盖、项目副本导入与讨论来源重映射、SVG清理 |
| src/desktop/* | 上AI下Vibe首页、独立浮窗与Prompt窗口、配置面板 |

## 下次合作者再更新

先将新包与本次基线比较；优先同步 `template.html`、`perspectives.mjs`、规范与新增业务接口。对上述五个已修改的引擎文件做三方合并，不直接覆盖桌面钩子。最后执行 `npm run check`、`npm test`，再跑桌面窗口和导出验收。

`docs/upstream/` 保留的是合作者提供的设计、schema与开发记录，反映基线事实；当前桌面行为以本目录的 ARCHITECTURE 与 VALIDATION 为准。


## 主框架归位

按产品维护方向，Electron放在main分支根目录，原网页版放在web/。本次未删除原版本，原提交历史保留。根目录README与构建工作流指向Electron，web/README单独解释原版入口。
