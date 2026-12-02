# 一问生枝

产品全称为「一问生枝｜探索式学习工作台」，App名称为「一问生枝」。

本机Mac更新交付：完成代码检查和必要验证后打包，执行`npm run install:mac`安装并自动打开最新版；`npm run update:mac`可一次完成打包、替换和启动。Applications中只保留一个正式App，旧App移入废纸篓。保留学习数据及模型设置，不清空废纸篓。详细规则见[Mac交付规则](.cursor/rules/mac-release.mdc)。

技术package名称、org.vibelearning.studio和CognitiveStudio数据目录用于兼容现有安装，不随展示名称变更。测试只用隔离数据，不修改真实学习记录。
