# The Drawer · 绘图室 &nbsp; [<img src="docs/images/github-mark.svg" width="22" height="22" alt="GitHub 仓库">](https://github.com/novye7/thedrawer)

和绘图 Agent 一起画图。左侧放作品，右侧聊想法。从一句描述开始，选构图、查参考、出图，再拿着上一版继续改。作品、画册和对话都保存在自己的电脑上。

**[打开互动 Demo](https://thedrawer.iiiwonder.me)** · [本地使用](#本地使用) · [配置 API](docs/providers.md) · [安装配套 skill](#安装配套-skill)

[![The Drawer 工作区：左侧是横幅蓝晒，右侧通过对话选择构图](docs/images/studio.webp)](https://thedrawer.iiiwonder.me)

## 本地使用

准备 **Node.js 22.12 或更高版本**和 npm。可以下载并解压 [源码 ZIP](https://github.com/novye7/thedrawer/archive/refs/heads/main.zip)，在解压后的项目目录运行最后三条命令；也可以直接克隆。

```sh
git clone https://github.com/novye7/thedrawer.git
cd thedrawer
npm ci
npm run build
npm start
```

1. 打开 **[本地绘图室](http://127.0.0.1:8787)**。首次启动附带一张示例作品，可以先浏览和下载。
2. 点右上角的 **服务配置**，分别填写对话和绘图服务的 API 地址、模型 ID 和密钥，保存即生效。对话需要支持工具调用，绘图可选 xAI Images 或 OpenAI GPT Image。[服务商示例与配置说明](docs/providers.md)
3. 试着说「画一张蓝晒植物海报，右侧是一枝蕨」。看到结果后点 **用作参考图**，再说「换成横幅，左侧多留一点空白」。两个版本都会出现在画册里。

日常使用只需在项目目录运行 `npm start`。公开 Demo 用预置蓝晒作品演示选构图、查看来源和修改参考图，访客的选择保存在当前浏览器标签页。

## 画布、对话与画册

| 想做什么 | 在哪里操作 |
| --- | --- |
| 先讨论，再动笔 | 在右侧对话中描述方向，Agent 可以追问。需要资料时，直接说「查一下参考」，在回复里展开来源。 |
| 修改某张作品 | 从画布或画册点「用作参考图」，输入要改的部分。原图与新版本分别保存。 |
| 比较、整理和下载 | 打开顶部「画册」，浏览相册和版本关系；大图可下载、喜欢或归档。收起右侧对话可放大浏览区域。 |
| 接续上次的工作 | 点对话标题旁的历史按钮。切换画布和画册会保留当下的草稿和参考图。 |
| 在手机上操作 | 顶部「对话」「画布」「画册」切换同一份创作上下文。 |

## 安装配套 skill

浏览器自带绘图 Agent。要让 **Codex 或 Claude Code** 在其他项目中操作同一个绘图室，在 The Drawer 项目目录再运行一次：

```sh
npm run skills:install
```

保持本地服务运行，打开一个新的 Agent 会话，试着说「使用 thedrawer 看看我在画册里选中了哪张图」或「把这三张本地照片收进一个画册」。Skill 还支持批量绘图、断点续跑和整理迭代关系。[完整操作手册](.agents/skills/thedrawer/SKILL.md)

安装器为 `~/.agents/skills/thedrawer` 和 `~/.claude/skills/thedrawer` 创建指向本项目的目录链接。请保留项目目录。可以用 `npm run skills:install -- --codex-only` 仅安装通用入口，用 `npm run skills:install -- --remove` 移除本次安装的链接。在其他仓库单独启用可用 `npm run skills:install -- --project /path/to/project`，卸载时带上相同的 `--project` 参数。

## 数据与开发

- 默认服务监听 `127.0.0.1:8787`。对话、作品原图、缩略图、提示词和任务保存在 `data/`。请将备份作为私人文件保存，网页配置的密钥也在此目录。
- 生成、改图和聊天会把对应请求发给你配置的服务商，参考图编辑会上传所选原图。费用按服务商账户结算。导入已有图片可直接使用 skill。[原图导入指南](.agents/skills/thedrawer/references/imports.md)
- React + TypeScript + Vite 前端，原生 Node.js HTTP 后端，Sharp 处理图片。开发运行 `npm run dev`，测试运行 `npm test`。可用 `npm run build:demo` 生成独立静态站，详见[演示站部署](docs/demo.md)。
- 代码采用 [MIT](LICENSE) 许可。界面使用 Chiron GoRound TC 的 WOFF2 子集，字体采用 [SIL Open Font License 1.1](public/fonts/OFL.txt)。
