# 上传 GitHub 与修改 Markdown

当前主框架位于 `main` 分支的仓库根目录，合作者原网页版位于 `web/`。本次整理先在 `codex/electron-v0.2.2` 分支提交，再快进更新主分支。

目标仓库：[AI4Study/main](https://github.com/AI4Study/main)。`AI4Study` 是所有者，`main` 是仓库名；仓库内部另有分支。

## 先看懂这次交付

- 源码ZIP：便于传递与备份。上传仓库时使用解压后的源码文件，不把整个ZIP当作源码仓库。
- README.md：仓库首页显示的项目说明。
- CHANGELOG.md：版本更新记录。
- docs/：架构、复核、路线图和本指南。
- 安装包：后续放在GitHub Releases附件中，与Git源码分开。

## 推荐：GitHub Desktop

本机已安装GitHub Desktop，可以直接使用图形界面。

### 已有仓库

1. 打开GitHub Desktop，在登录自己的GitHub账号后选择 `File → Clone Repository`。
2. URL填写 `https://github.com/AI4Study/main.git`，选择本地保存位置并克隆。
3. 切换到 `main` 并 Fetch/Pull 更新。后续开发再选择 `Branch → New Branch`，例如 `feature/learning-ui`。
4. 根目录是Electron主框架；只有维护原网页版时才进入 `web/`。在相应目录修改文件。
5. GitHub Desktop的Changes中检查修改，填写提交说明，如 `Add Electron desktop v0.2.2`，点击Commit。
6. 点击 `Publish branch` 或 `Push origin`，再点击 `Create Pull Request`，在GitHub上查看差异。

本次上传后，克隆并切换到 `main` 即可获得主框架，不需要再手动复制ZIP。

官方步骤：[将已有项目加入GitHub Desktop](https://docs.github.com/en/desktop/adding-and-cloning-repositories/adding-an-existing-project-to-github-using-github-desktop)。

## 也可以使用终端

适用于有访问权限、已配置GitHub认证的账号：

```sh
git clone https://github.com/AI4Study/main.git
cd main
git switch -c feature/learning-ui
```

根目录修改主框架（原网页版在 `web/`），然后执行：

```sh
git status --short
git add .
git commit -m "Add Electron desktop v0.2.2"
git push -u origin feature/learning-ui
```

不要通过强制推送覆盖已有历史。身份未配置时，在这个仓库内设置自己的姓名和GitHub已验证邮箱或noreply邮箱；无需更改电脑全局配置。

如果GitHub提示没有写入权限，需要仓库管理员把你的账号加入合作者，或者先Fork到自己的账号再通过Pull Request提交。

官方步骤：[将本机代码上传到GitHub](https://docs.github.com/en/migrations/importing-source-code/using-the-command-line-to-import-source-code/adding-locally-hosted-code-to-github)。

## 如何修改 Markdown 说明

### 在GitHub网页修改

1. 打开仓库，先切换到要修改的分支。
2. 点开 `README.md` 或其他 `.md` 文件，再点铅笔按钮 `Edit this file`。
3. 编辑正文，在 `Preview` 中查看渲染效果。
4. 点击 `Commit changes`，填写本次修改说明。
5. 协作时选择提交到新分支并创建Pull Request；审核后再合并。

官方说明：[在GitHub中编辑文件](https://docs.github.com/en/repositories/working-with-files/managing-files/editing-files)。

### 在电脑上修改

用Cursor、VS Code、MarkText或其他纯文本编辑器打开 `.md` 文件。保存为UTF-8文本，保留 `.md` 扩展名。VS Code/Cursor可使用Markdown预览查看排版。

保存后，回GitHub Desktop查看Changes，填写提交说明，Commit，再Push origin。若刚在网页改过文件，先Fetch/Pull同步，避免两边出现不同版本。

### 最常用语法

````markdown
# 项目名称

一段简短的项目介绍。

## 功能

- 多视角探讨
- 分步图解学习

**粗体重点**，`代码或字段名`。

[使用说明](docs/ARCHITECTURE.md)

```sh
npm ci
npm start
```

| 字段 | 填写内容 |
| --- | --- |
| URL | 服务商接口地址 |
| 模型名 | 精确模型ID |
````

说明中不要写自己电脑的绝对路径。链接仓库内文件时使用相对路径，例如 `[架构](docs/ARCHITECTURE.md)`；这样合作者换电脑后仍能打开。

## 哪份说明应该改

| 想改什么 | 修改文件 |
| --- | --- |
| 项目介绍、安装、使用步骤、功能范围 | README.md |
| 这个版本新增/修复了什么 | CHANGELOG.md |
| 模块和API如何衔接 | docs/ARCHITECTURE.md |
| 测试做了什么、还没验证什么 | docs/RECHECK-v022.md 或新版本的验证文档 |
| 后面准备做什么 | docs/ROADMAP.md |
| 授权与第三方来源 | LICENSE、THIRD_PARTY_NOTICES.md，保留原版权声明 |

## 发一个版本

代码合并并通过检查后，在GitHub的Releases中创建 `v0.2.2` 版本，填写来自CHANGELOG的发布说明。若提供Mac或Windows安装包，将它们附在Release下；不要提交进Git源码历史。

仓库设为私有或公开是GitHub的仓库设置，和package.json里的 `"private": true` 不同；后者只用于防止误发布npm包。
