# Windows 新手协作与调试

你们共同维护的仓库是 [AI4Study/main](https://github.com/AI4Study/main)。`main` 既是这个仓库的名字，也是当前主分支的名字。

**日常顺序：同步主分支 → 新建自己的分支 → 修改和运行 → 提交并上传 → 发起合并请求 → 另一人检查后合并。**

## 1. 先分清修改位置

| 想修改什么 | 位置 |
| --- | --- |
| 当前桌面主框架 | 仓库根目录，不需要进入 `web/` |
| 首页、设置、快速窗口的界面 | `src/desktop/` |
| 图解学习、讨论、材料、导出 | `src/engine/` |
| 模型 URL、协议、请求、连接状态 | `src/core/provider.mjs`、`src/core/credentials.mjs` |
| 原生窗口、菜单、托盘、快捷键 | `electron/` |
| 新增的角色补充 Prompt | `src/prompts/`；具体角色与图解规范见架构文档 |
| 合作者原网页版 | `web/`，可独立启动 |
| 仓库首页说明 | 根目录 `README.md` |

`web/` 是保留的网页版本源码目录。这里的修改不会自动进入 Electron；当前桌面端用的是 `src/engine/`。只修桌面问题时，优先修改根目录主框架。

## 2. 第一次准备：仓库负责人做一次

打开仓库 `Settings`，在 `Collaborators` 或组织的 `Collaborators and teams` 中邀请合作者，给项目写入权限（Write）即可。合作者接受邀请。组织仓库也可以通过已有团队授予权限。

没有写入权限时，他可以看代码和下载，却不能向这个仓库上传分支。你们无需共用 GitHub 账号或密码。

## 3. 第一次准备：Windows 合作者做一次

本项目首轮 Windows 验收目标为 **Windows 10/11、x64**；ARM64 尚待单独验收。

安装以下工具，使用各自官网的安装程序：

1. [GitHub Desktop](https://desktop.github.com/)：登录合作者自己的 GitHub 账号，用来下载、同步和上传代码。
2. [Node.js](https://nodejs.org/en/download)：选择 **24.x LTS → Windows → x64 → `.msi` 安装程序**，包含 npm。本项目自动检查也使用 Node 24；不必额外安装 Python 或 Visual Studio 构建工具来开始运行。
3. [VS Code](https://code.visualstudio.com/) 或已有的代码编辑器：用来修改文件。

Node 安装完成后重新打开终端和编辑器。若是 Windows ARM 电脑，先确认系统架构并单独协商测试，不照搬 x64 验收结论。

### 克隆仓库

在 GitHub Desktop 中：

1. `File → Clone repository → URL`。
2. 填 `https://github.com/AI4Study/main.git`。
3. 本地路径建议 `C:\Dev\AI4Study\main`，暂时避开 OneDrive 自动同步目录。
4. 点 `Clone`，检查 `Current Branch` 为 `main`。
5. `Repository → Open in Visual Studio Code`，或用编辑器打开这个文件夹。

以后以这个克隆目录为准，不要每次下载 ZIP 再覆盖。第一次从原来 ZIP 切换过来时，先保留旧文件夹；有未提交的改动，就在新分支里逐项移入需要的修改。

## 4. 第一次启动：任选一种方式

### 方式 A：双击脚本

在仓库的 `windows/` 文件夹：

| 文件 | 什么时候用 |
| --- | --- |
| `setup.cmd` | 第一次、或 `package-lock.json` 更新后，安装依赖 |
| `start.cmd` | 启动 Electron 桌面端 |
| `check.cmd` | 修改后执行环境、语法、自动测试检查 |
| `build.cmd` | 在 Windows 上制作 x64 安装包 |

先运行 `setup.cmd`，成功后运行 `start.cmd`。窗口停住时查看结果，按任意键关闭终端。应用关闭后启动脚本才会结束。

`start.cmd` 默认使用仓库内 `.dev-data/desktop/` 作为开发数据目录，与已安装的正式程序分开，避免测试时改动自己的学习记录。这个目录不会上传 GitHub。脚本不会替你登录、填写 API Key 或安装系统软件。

### 方式 B：编辑器终端

在 VS Code 选择 `Terminal → New Terminal`，确认终端位于有 `package.json` 的仓库根目录，逐行执行：

```powershell
node --version
npm.cmd --version
npm.cmd ci
npm.cmd run doctor
$env:VIBE_STUDIO_DATA = Join-Path (Get-Location) '.dev-data\desktop'
npm.cmd start
```

`node --version` 应显示 `v24.x.x`。Windows 文档统一使用 `npm.cmd`，可避免 PowerShell 将 `npm` 解析为受执行策略限制的 `npm.ps1`，无需修改系统执行策略。

桌面窗口出现后，在「模型与设置」填写自己的 **URL → 模型名 → API Key → 连接模型**。代码同步不包含任何人的密钥，Mac 上加密的配置也不应复制给 Windows；双方在本机分别配置。

修改 HTML/CSS/前端 JS 后可用「视图 → 重新加载」；修改 `electron/`、服务端 `.mjs` 或依赖后，退出再启动。编辑器保存文件不会自动重启 Electron。

## 5. 每次修改代码：照着这七步做

1. **同步**：在 GitHub Desktop 选 `main`，点 `Fetch origin`；出现 `Pull origin` 就点击。此时先处理完自己已有改动，再切分支。
2. **建分支**：`Branch → New branch`，起名如 `fix/windows-window`、`feature/discussion-ui`；分支从刚更新的 `main` 创建。
3. **修改**：编辑器修改文件，运行应用。建议一次分支只解决一件事，减少你们同时改同一文件的机会。
4. **检查**：运行 `windows/check.cmd`，或者执行下面的终端命令。
5. **本地提交**：回 GitHub Desktop 的 `Changes` 检查文件，填写 Summary，例如 `Fix Windows tray icon`，点击 `Commit to ...`。Commit 只保存到自己电脑。
6. **上传分支**：点击 `Publish branch`，以后同一分支点击 `Push origin`。然后 `Create Pull Request`，确认目标是 `main`、来源是自己的分支。写清改了什么、怎么测的、哪些没测。
7. **合并与同步**：另一人查看变化及测试结果，确认后在 GitHub 点 `Merge pull request`。双方切回 `main`，Fetch/Pull，得到同一份最新代码。

```powershell
npm.cmd run doctor
npm.cmd run check
npm.cmd test
```

检查通过不会自动上传，也不会自动合并。合并后若依赖文件发生变化，关闭应用，再运行 `npm.cmd ci`。

### 做到一半，另一人已更新主分支

先提交本分支已完成的工作，点 Fetch；保持自己的功能分支，在 `Branch → Update from main` 同步。若当前版本没有该菜单，可用 `Branch → Merge into current branch` 选择 `main`。

出现冲突表示两人改到了同一段。打开冲突文件，逐段决定最后应保留的内容；检查完再提交。不要对所有文件一键“全选我的/他的”，也不要强制推送覆盖对方历史。不确定时，把冲突文件和想保留的行为一起交给助手检查。

## 6. Windows 调试与验收

开发源码运行时，从「视图 → 开发者工具」打开调试面板。可在 Console 看报错，在 Network 看请求是否失败；截图前遮住 Authorization、API Key 和私人材料。

先跑自动检查，再在 Windows 窗口实际完成下表。自动测试使用模拟 API；真实模型要自己填写服务商配置。

| 检查项 | 通过标准 |
| --- | --- |
| 首页和窗口 | 上方「我们的 + AI」、下方「+ Vibe Learning」显示完整；100% / 125% / 150% 缩放下可滚动、点击主要按钮 |
| 模型连接 | 正确配置成功；错误密钥显示失败；修改模型名后测试当前填写的配置 |
| 多视角讨论 | 三视角与主持人正常返回；地图能追问，来源可返回 |
| 学习和侧栏 | 图步可前后切换；临时分支可保留；关闭再开能恢复记录 |
| 原生功能 | 托盘图标和菜单可用；`Ctrl+Shift+L` 可调出快速讲解，快捷键被占用时仍可从菜单打开 |
| 中文路径 | 导出到含中文和空格的目录，HTML/Markdown资源包可打开；项目能导入副本 |
| 小屏幕与多屏 | 主窗口和浮窗不超出可用屏幕；移动到另一块屏幕后布局、菜单和图解可读 |
| 重启和安装包 | 退出后重新启动可读回记录；安装包首次启动、快捷方式和卸载正常 |

当前已补充 Windows ICO/通用 PNG 图标、Windows 应用标识、按屏幕工作区限制窗口初始尺寸、开发者工具菜单；测试不再依赖 Unix `/tmp` 和 Windows 管理员符号链接权限。最终显示效果、Windows 系统密钥存储及安装器仍需实机验证。

### 在 Windows 本机打包

关闭正在运行的开发应用，执行：

```powershell
npm.cmd run dist:win
```

或双击 `windows/build.cmd`。安装程序生成在根目录 `release/`，不要把整个 `release/` 上传到 Git 源码；正式分发时放 GitHub Releases。当前配置生成 x64 NSIS 安装包，尚未配置 Windows 发布者签名。

### 用 GitHub 检查和打包

- 代码提交到 `main` 或发起面向 `main` 的 PR，涉及桌面代码时会触发 **Check desktop (Mac and Windows)**。它在两种系统上安装依赖、检查环境、检查语法并运行自动测试。
- 打开仓库 `Actions → Build desktop previews → Run workflow`，选择要验收的分支，再点击 Run workflow，可手动构建 Mac 与 Windows 安装包。运行完在该次任务的 `Artifacts` 下载产物，需要登录并有相应仓库权限。
- 工作流绿灯只证明该次云端检查或构建成功，不等同于上面的 Windows 人工验收全部通过。若看不到 Run workflow，先确认工作流已在默认分支、账号有写入权限，以及仓库允许 Actions 运行。

## 7. 常见问题

| 现象 | 处理方法 |
| --- | --- |
| `node` / `npm.cmd` 找不到 | 安装 Node 24，重新打开终端或 GitHub Desktop；再看 `node --version` |
| PowerShell 提示禁止运行 `npm.ps1` | 使用本文的 `npm.cmd`，或双击 `.cmd`，无需降低执行策略 |
| 找不到 `package.json` | 终端回到克隆的仓库根目录；`web/` 是另一个入口 |
| Electron 安装下载失败 | 保留完整报错；可按下方方式仅在当前终端设置镜像后重试 |
| `npm ci` 提示锁文件不一致 | 先 Fetch/Pull，确认 `package.json` 和 `package-lock.json` 一起更新；不要直接删除锁文件 |
| 文件被占用 / EPERM | 退出应用和占用该目录的终端任务，再重试；先使用普通用户目录运行 |
| 点击启动却没新窗口 | 检查旧程序是否已运行；开发时使用上述独立数据目录 |
| 快捷键无反应 | 可能被别的软件占用，用文件菜单或托盘打开快速讲解 |
| API 401 / 429 | 分别检查密钥/权限、额度/限流；不要把密钥写入源码来修复 |
| 浏览器预览端口被占用 | 退出旧预览；或 PowerShell 设置 `$env:PORT='4187'` 后 `npm.cmd run dev`，打开终端显示的地址 |
| 合作者上传提示 403 | 仓库负责人检查邀请是否已接受、当前登录账号是否有 Write 权限 |

Electron 下载镜像仅影响当前 PowerShell 会话。设置后重试；成功后清除设置：

```powershell
$env:ELECTRON_MIRROR='https://npmmirror.com/mirrors/electron/'
$env:ELECTRON_CUSTOM_DIR='45.5.0'
npm.cmd ci
Remove-Item Env:ELECTRON_MIRROR, Env:ELECTRON_CUSTOM_DIR
```

不要关闭证书校验或系统安全软件来排错。遇到系统安全拦截，记录提示内容，先检查来源和签名。

## 8. 报问题时复制这个模板

```text
Windows 版本 / x64或ARM64：
当前分支、最近提交（GitHub Desktop → History）：
操作步骤：1. ... 2. ...
预期结果：
实际结果：
是否仅安装包出现，还是 npm.cmd start 也出现：
npm.cmd run doctor 输出：
npm.cmd test 结果：
截图或完整报错（遮住密钥、账号和私人内容）：
```

## 官方操作参考

- [GitHub Desktop：创建、发布和切换分支](https://docs.github.com/en/desktop/making-changes-in-a-branch/managing-branches-in-github-desktop)
- [GitHub Actions：手动运行工作流](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow)
- [Electron：跨平台图片与 Windows ICO 支持](https://www.electronjs.org/docs/latest/api/native-image)
