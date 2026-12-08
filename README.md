# 一问生枝｜探索式学习工作台

一问生枝是一款开源 AI 学习桌面应用。想把一个概念学懂，用「延伸」一步步追问；想了解一个问题在不同学科中怎么解释，用「分枝」看各方发言。两种模式都可以上传资料，在原对话里接着问。

当前源码为 **1.3.1 数值审计调试版**：在同伴整合更新的基础上，为数值类学习问答加入独立审计和本机计算器复算，发现错误最多修正一次，核验不全时明确标注待核查。[数值审计范围与额外请求说明](docs/NUMERICAL-AUDIT.md) · [1.3.0 整合与 Agent 能力边界](docs/LEARNING-v1.3.md)。下方下载链接仍指向已发布的公测版。

## 下载安装

当前公测版为 [v1.2.3](https://github.com/AI4Study/main/releases/tag/v1.2.3)，支持 Windows x64 和 Apple 芯片 Mac。

| 系统 | 安装方式 |
| --- | --- |
| Windows x64 | [下载安装版](https://github.com/AI4Study/main/releases/download/v1.2.3/Yiwen-Shengzhi-Setup-1.2.3-public-beta-x64.exe)，可选择安装位置。也可下载[免安装版](https://github.com/AI4Study/main/releases/download/v1.2.3/Yiwen-Shengzhi-Portable-1.2.3-public-beta-x64.exe)直接运行。 |
| Apple 芯片 Mac | [下载 DMG](https://github.com/AI4Study/main/releases/download/v1.2.3/Yiwen-Shengzhi-1.2.3-public-beta-mac-arm64.dmg)，打开后将「一问生枝」拖入「应用程序」。 |

安装包尚未配置开发者签名与公证，首次运行可能看到系统来源提示。以往版本见 [GitHub Releases](https://github.com/AI4Study/main/releases)。

## 开始使用

1. 打开「设置 → 模型 API 配置」，填写模型服务商提供的 OpenAI 兼容接口地址和 API Key。
2. 等待模型列表加载，选好模型后点击「连接模型」。如果列表加载失败，检查地址、密钥以及服务商是否提供模型列表接口。
3. 返回工作台，在输入区选择「延伸」或「分枝」，输入问题。可以用「＋」添加附件，也可以把文件拖入输入区，再勾选本轮要发送的资料。

高级设置可切换 Chat Completions 或 Responses 协议，以及推理档位和超时。生成新回答需要网络和可用的模型额度。

## 两种学习模式

### 延伸 · 循序渐进地学懂

可以先看例子再归纳规律，也可以先学原理再看例子，或先看全貌再逐项拆解。回答后可选择下一步，也可选「其他」自行填写；需要时可用分步图解或复述巩固理解。

选中回答中的一句话，可以侧边追问、标记，或用「延伸分析」带着这段文字开启一场讨论。学习地图可按主题回看问答。回答完成后，可导出一条或选中的多条问答为互动 HTML，用浏览器离线阅读。

### 分枝 · 从相关视角讨论

| 讨论方式 | 适合怎么用 |
| --- | --- |
| 文理交叉 | 文科和理科各自分析与题目相关的内容，由主持人整理共识、分歧和待解问题。 |
| 高低维（理科优化） | 从数学、物理、化学和生物中筛选相关学科。如果只涉及一门学科，再选与题目相关的学科分支。 |
| 多视角（文科优化） | 优先选相关的文科与商科学科，需要时也纳入理科。各学科依次发言，并可回应已有观点。 |

各学科以聊天消息发言，主持人的关系条目可跳回对应发言。可在底部继续追问，也可选中文字发起侧边追问。不同角色由同一模型模拟。

## 整理对话和资料

- **历史与项目**：可在侧栏搜索记录、重命名、置顶或删除。使用「多选」可批量置顶、加入项目或删除；归组时可选择已有项目，也可以直接新建。
- **附件与本机目录**：支持 PDF、Office 文档、图片和常见文本文件，单文件上限 100 MB。桌面端可以把本机文件夹连接到项目，再从中选取文件导入。文件在本机解析，勾选的材料会随问题发送到配置的模型服务；扫描件和原图需要支持视觉输入的模型。[查看支持的格式与限制](docs/FILES-v1.md)。
- **临时对话**：新建对话时可开启。临时对话不出现在历史中，退出应用后清除。
- **自定义规则**：在「设置 → 学习与摘要规则」可修改教学、摘要和文理交叉的规则，也可以恢复内置内容。

桌面端默认将数据存放在 Windows 的 `%APPDATA%\CognitiveStudio\` 或 macOS 的 `~/Library/Application Support/CognitiveStudio/` 下，学习记录位于其中的 `learning-data/`。

## 从源码运行

需要 Node.js 22.13 或以上，开发建议使用 Node.js 24。在仓库根目录执行：

```sh
npm ci
npm start
```

如需浏览器开发预览，运行 `npm run dev`，打开 <http://127.0.0.1:4186>。预览使用独立数据目录，重启后需要重新填写 API Key。Windows 的安装和依赖下载问题见 [Windows 协作与调试指南](docs/WINDOWS_COLLABORATION.md)。

| 命令 | 用途 |
| --- | --- |
| `npm run doctor` | 检查本地开发环境。 |
| `npm run check` / `npm test` | 运行语法检查或自动化测试。 |
| `npm run dist:win` / `npm run dist:mac` | 在对应系统构建安装包，默认输出到 `release/`。 |

[贡献指南](CONTRIBUTING.md) · [架构说明](docs/ARCHITECTURE.md) · [更新日志](CHANGELOG.md) · [v1.2.3 发布说明](docs/releases/v1.2.3.md)

## 来源与许可证

学习引擎改编自 [vibe-learning](https://github.com/Tasihi89/vibe-learning)。桌面主框架位于仓库根目录，早期网页版保留在 [`web/`](web/README.md)。

项目采用 [MIT 许可证](LICENSE)。依赖及复用说明见 [第三方声明](THIRD_PARTY_NOTICES.md)和[复用清单](src/engine/REUSE_MANIFEST.md)。
