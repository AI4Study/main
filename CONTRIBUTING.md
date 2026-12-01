# 参与开发

首次参与，特别是 Windows 合作者，请按 [Windows 新手协作与调试](docs/WINDOWS_COLLABORATION.md) 操作。团队建议统一 Node.js 24；`main` 根目录是 Electron 主框架，`web/` 单独保留原网页版。

## 日常流程

1. 从最新主分支创建自己的功能分支。
2. 修改代码；涉及行为变化时同步更新README或相关docs文档。
3. 运行 `npm run doctor`、`npm run check` 和 `npm test`；Windows PowerShell 中用 `npm.cmd` 替代 `npm`。
4. 提交到自己的分支，发起Pull Request，说明改了什么、如何验证、还未验证什么。

项目结构和合作者更新的合并方法见 `docs/ARCHITECTURE.md` 与 `docs/INTEGRATION.md`。

## 提交范围

提交源码、内置Prompt、必要静态资源、package-lock.json和文档。运行时的模型设置、学习记录、node_modules和构建包已由.gitignore排除。

仅用合成问题和模拟接口做自动测试。不要在Issue、Pull Request或日志中粘贴真实API Key。涉及个人材料时请先改成可公开的最小复现。

## Markdown维护

- 用户看到的新能力写进README。
- 每个版本的变化写进CHANGELOG。
- 具体技术设计和验收证据写进docs。
- 保留上游LICENSE与第三方声明；不要把历史报告的测试结果改写成新版本已验证。
