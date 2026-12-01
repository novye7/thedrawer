# 配置模型与检索

启动绘图室，点右上角的 **服务配置**。对话与绘图分别设置，即使使用同一个账户，也请在两个栏位分别填写密钥。地址填到 API 根路径，例如 `/v1`，应用会追加具体接口。保存后，下一次请求使用新配置。

![在本机分别设置对话与绘图 API](images/providers.webp)

| 服务 | API 地址示例 | 接口与模型 |
| --- | --- | --- |
| 对话 | `https://api.openai.com/v1` 或自己的网关 | 支持 Chat Completions 和 function calling 的模型。模型 ID 以服务商账户实际可用的为准。 |
| xAI 绘图 | `https://api.x.ai/v1` 或兼容的网关 | 选 **xAI Images**，填写账户支持的图像模型。生成和编辑均走 JSON 请求。 |
| OpenAI 绘图 | `https://api.openai.com/v1` 或兼容的网关 | 选 **OpenAI GPT Image**，例如 `gpt-image-1.5`。生成使用 JSON，编辑使用 multipart 原图上传。 |
| 本机代理 | 例如 `http://127.0.0.1:8317/v1` | 本项目使用过 `grok-4.7` 对话和 `grok-imagine-image-2.0` 绘图，绘图格式选 xAI Images。请按自己的代理提供的 ID 填写。 |

支持图片输入的对话模型可以勾选「发送参考图缩略图」，方便 Agent 讨论已选作品。默认检索来源是 Wikipedia；提供 Brave Search 密钥后，会改用 Brave 全网检索。应用只在收到相应工具调用时发送检索词。

如果绘图服务返回 401 或 403，检查密钥以及模型访问权限；出现 404 时，检查地址是否重复包含 `/chat/completions` 或 `/images/generations`。模型还需支持调用的接口，例如有些服务只实现生成。GPT Image 固定尺寸模式下，方形输出请求为 1024 × 1024，横幅和竖幅分别请求 1536 × 1024、1024 × 1536；xAI 模式直接传所选画幅比例。画布显示实际返回尺寸。[OpenAI 图片接口](https://developers.openai.com/api/docs/guides/image-generation) · [xAI 图片接口](https://docs.x.ai/developers/model-capabilities/images/generation)

## 环境变量

也可以将仓库根目录的 `.env.example` 复制为 `.env`，编辑后重启应用。未通过界面设置的服务使用环境配置。界面保存的设置位于 `DATA_DIR/providers.json`，优先于环境变量；已配置密钥在界面中以占位符显示。改变 API 地址时请重新输入该服务的密钥。

| 项 | 用途 |
| --- | --- |
| `CLIPROXY_BASE_URL`、`CLIPROXY_API_KEY`、`IMAGE_MODEL` | 绘图根地址、密钥和模型 ID。 |
| `IMAGE_API_FORMAT` | `xai`（默认）或 `openai`。 |
| `AGENT_BASE_URL`、`AGENT_API_KEY`、`AGENT_MODEL` | 对话根地址、密钥和模型 ID。对话地址默认沿用绘图地址；同源且未指定对话密钥时可沿用绘图密钥。 |
| `AGENT_VISION`、`BRAVE_SEARCH_API_KEY` | 设 `AGENT_VISION=1` 开启对话缩略图；Brave 密钥为可选项。 |
| `PORT`、`DATA_DIR`、`IMAGE_CONCURRENCY` | 本机端口（默认 8787）、数据目录（默认 `./data`）、并行绘图上限（默认 3）。 |

预设公共演示站的「本地使用」入口通向安装指南。真实 API 配置在自己启动的本地绘图室中完成。
