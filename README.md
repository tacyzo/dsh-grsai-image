# dsh-grsai-image

![Version](https://img.shields.io/github/v/release/tacyzo/dsh-grsai-image?display_name=tag&sort=semver&label=release)
![License](https://img.shields.io/github/license/tacyzo/dsh-grsai-image)
![Node](https://img.shields.io/badge/node-%3E%3D22.15-339933?logo=node.js&logoColor=white)
![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D4)
![DeepSeek Harness](https://img.shields.io/badge/DeepSeek%20Harness-0.3.0--rc.2-4B5563)
![Plugin](https://img.shields.io/badge/dsh-plugin-8B5CF6)

**Language**: [中文](README.md) · [English](README.en.md)

> **来源**：本仓库 fork 自 [544244857/dsh-image2-plugin](https://github.com/544244857/dsh-image2-plugin)（MIT，原作者 544244857），在此基础上独立维护并改为 grsai 原生协议。
> 本仓库的后续修改、发布与维护由 tacyzo 负责，不保证与上游同步，也不代表上游项目。
>
> **与上游的主要区别**
>
> - 文生图与图生图统一走 `POST /v1/api/generate`，提交后按 `pollIntervalMs` 轮询 `GET /v1/api/result?id=<id>`，直到 `succeeded` / `failed` / `violation`
> - 参考图以 base64 data URL 放进 `images` 数组，不再走 OpenAI 的 `/images/edits` 或 `multipart/form-data`
> - `aspectRatio` 接受比例（`3:4`）、像素（`1024x1024`）或 `auto`；不传时发 `auto`
> - 不校验、不内置模型清单：`model` 原样发送；`quality` / `background` / `outputFormat` 由 agent 每次按中转站文档传入，插件只转发
> - 默认地址为 `https://grsaiapi.com/v1`

**社区插件标签**：`dsh-plugin` · `deepseek-harness` · `cordis` · `bundle` · `text-to-image` · `image-to-image` · `image-generation` · `ai-image` · `grsai` · `image-relay` · `web-ui` · `tool`

给 **DeepSeek Harness** 加上「一句话生成图片」和「拿参考图改图」的能力，输出保存在会话目录中，并交给 agent 用 `read_image` 做视觉自检。

![dsh-grsai-image 横幅](https://raw.githubusercontent.com/tacyzo/dsh-grsai-image/main/docs/images/banner.jpg)

## 亮点

| 能力 | 说明 |
| --- | --- |
| 纯原生协议 | 提交、轮询、下载一条龙；支持异步任务与立即完成两种响应 |
| 参考图引导 | `image` 传本地 PNG/JPEG/WebP（≤ 20 MB），插件读取字节转成 data URL 随请求发送 |
| 图形化配置 | DSH Plugins 页的 `image2` 行直接编辑全部配置（含遮蔽的 `apiKey`），保存即生效 |
| 视觉自检 | 工具返回文件路径并提示 agent 使用原生 `read_image` 复核，不把「接口成功」当「视觉合格」 |
| 安全边界 | 输出目录强制限制在会话目录内；错误信息自动遮蔽 API key；下载图片不转发 key |
| 克制默认 | `autoGenerateAssets` 默认 `false`；文件名清洗；同名文件自动保留旧文件并加序号 |
| 面向未来兼容 | 零运行时依赖；DSH 兼容声明不锁死小版本；不依赖已停更的第三方内联预览插件 |

## 安装

> 本包目前**未发布到 npm**，请通过 GitHub 仓库、GitHub Release 的 tgz 或本地源码安装。

### 方式 A：DSH 插件管理界面

1. 打开 DSH 侧边栏 → **Plugins**；
2. 选择从 GitHub 安装，填 `https://github.com/tacyzo/dsh-grsai-image`（或选择本地解压目录 / tgz）；
3. 安装完成后重启 DSH，工具表出现 `image2_generate`。

### 方式 B：官方 CLI

```powershell
# 直接从 GitHub 仓库安装
dsh plugin --profile <profile> add github:tacyzo/dsh-grsai-image

# 从 GitHub Release 下载的 tgz 安装
dsh plugin --profile <profile> add ./dsh-grsai-image-0.11.0.tgz

# 从本地源码目录安装（开发调试）
dsh plugin --profile <profile> add ./dsh-grsai-image
```

把 `<profile>` 换成你使用的 profile 名（桌面端一般为 `desktop`）。桌面端安装/升级插件前建议先完全退出 DSH，装完再启动，避免 Windows 上文件被占用。

## 配置

**① 图形界面**：Plugins → `dsh-grsai-image` → `image2` 行 → 填写并保存。所有字段都是 volatile，保存后立即生效，无需重启。

**② 配置文件**：`$DSH_HOME/profiles/<profile>/cordis.patch.yml`（未设置 `DSH_HOME` 时为 `~/.dsh/profiles/<profile>/cordis.patch.yml`）：

```yaml
- id: image2
  name: dsh-grsai-image
  config:
    baseUrl: https://grsaiapi.com/v1
    model: gpt-image-2.6
    docsUrl: https://qmy27nhsd9.apifox.cn/452409160e0.md
    apiKeyEnv: IMAGE2_API_KEY
    autoGenerateAssets: false
    outputDir: imagegen-output
    timeoutMs: 180000
    pollIntervalMs: 3000
```

| 字段 | 默认值 | 说明 |
| --- | --- | --- |
| `baseUrl` | `https://grsaiapi.com/v1` | 中转站地址，含 API 前缀；缺少 `/v1` 时自动补上 |
| `model` | `gpt-image-2.6` | 模型 ID，原样发送；插件不校验、不内置清单 |
| `docsUrl` | grsai 接口文档 | agent 选择参数前阅读的文档地址；换中转站时改成自己的 |
| `apiKey` | 空 | 遮蔽的密钥字段；非空时优先于 `apiKeyEnv` |
| `apiKeyEnv` | `IMAGE2_API_KEY` | 未填写 `apiKey` 时读取的环境变量名 |
| `autoGenerateAssets` | `false` | 是否允许 agent 在开发任务中自动补齐缺失的位图素材 |
| `outputDir` | `imagegen-output` | 输出目录，相对会话工作目录解析并强制不越界 |
| `timeoutMs` | `180000` | 单次生成的**总预算**（含提交、轮询、下载），范围 1 ~ 2147483647 |
| `pollIntervalMs` | `3000` | 异步任务运行中查询结果的间隔，范围 500 ~ 60000 |

API key 也可以交给启动 DSH 的进程：

```powershell
$env:IMAGE2_API_KEY = 'your-image-relay-api-key'
```

已经运行的桌面端不会继承新环境变量；要么重启 DSH，要么直接在插件设置页填写 `apiKey`。不要把 key 提交进 Git。

## 工具参数（image2_generate）

| 参数 | 必填 | 说明 |
| --- | --- | --- |
| `prompt` | 是 | 要生成或修改的内容 |
| `image` | 否 | 本地参考图路径（PNG/JPEG/WebP，≤ 20 MB），相对会话目录或绝对路径 |
| `filename` | 否 | 输出文件名（只取 basename 并清洗非法字符） |
| `size` | 否 | 像素尺寸，如 `1536x1024`；未传 `aspectRatio` 时作为比例值发送 |
| `aspectRatio` | 否 | `3:4`、`1024x1024`、`auto` 等；`×`/`*` 会规范为 `x`；默认 `auto` |
| `quality` | 否 | 原样转发；按 `docsUrl` 文档与当前模型填写 |
| `background` | 否 | 原样转发，例如 `transparent` |
| `outputFormat` | 否 | 原样转发，例如 `png`、`gif`、`svg` |

## 工作流程

1. `POST {baseUrl}/api/generate`，请求体包含 `model`、`prompt`、`aspectRatio`、`replyType: 'async'` 以及可选的 `images` / 质量参数；
2. 如果响应不是 `succeeded`，用返回的 `id` 轮询 `GET {baseUrl}/api/result?id=<id>`，直到 `succeeded` / `failed` / `violation`；`failed` / `violation` 会立即报错；
3. 取 `results[0].url` 下载图片（不带 Authorization），校验大小与魔术字节，保存到 `outputDir`；
4. 返回保存路径，agent 再用 `read_image` 做视觉自检。

- 一次调用只生成一张图。
- 同名文件不会被覆盖：第二次保存为 `name-2.png`，依次递增。
- 输出格式按字节判定：PNG / JPEG / WebP / GIF / SVG。
- 预算耗尽时**不重试**，错误信息会带上任务 id、进度与结果查询地址；该 id 在任务结束后 2 小时内仍可查询。
- 工具说明中约定：每次任务最多 1 次初始生成 + 5 次追加请求（含失败），这是给 agent 的预算约束。
- 参考图在发请求前完成校验：不存在、不是普通文件、超过 20 MB、不是 PNG/JPEG/WebP 都会直接报错，不消耗额度。
- 错误信息里的 API key 会被替换为 `[redacted]`。

## 内联预览说明

从 `0.11.0` 起不再捆绑 `@wisdoverse/dsh-inline-media-viewer`。该第三方包目前只声明支持 DSH 0.2.x，未适配 0.3，继续作为硬依赖会拖累安装与兼容性。

在 DSH 0.3 中，让 agent 用标准 Markdown 图片语法引用生成的文件（`![描述](<路径>)`），或在最终回复中展示图片即可；图片文件本身已保存在会话目录的 `outputDir` 下。

## 兼容性

- 实测宿主：DeepSeek Harness 桌面版 `0.3.0-rc.2`，使用其内置的 `@deepseek-ai/dsh-tools@0.3.0-rc.2`、`@deepseek-ai/cordis@4.2.0`、`@deepseek-ai/schemastery@3.20.0`。
- Node.js `>= 22.15`。
- 清单声明 `dsh.manifestVersion: 1`；DSH 相关 `peerDependencies` 全部为可选的 `*`，且不写死 `engines.dsh` 上限。DSH 的版本兼容门禁会放行当前及未来版本，不会因为宿主升级到新的 0.3/0.4 预览版就整体禁用插件。
- 运行时零依赖：不需要额外安装图片处理或内联预览包。
- 如果未来 DSH 真的改动了 `defineTool` / `ctx.tools.register` / `plugins.row.config` 等 API，仍需按新版 API 调整代码；但不会再被过期的 peer 版本范围挡住。

## 常见问题

| 现象 | 处理 |
| --- | --- |
| `HTTP 404: Model "xxx" is not available for this group` | 模型名不对，按中转站可用列表修改 `model` |
| `HTTP 401` / `Rejected` | 检查 `apiKey` 或 `apiKeyEnv` 对应环境变量；报错中的 key 会被遮蔽 |
| `Image relay returned invalid JSON` | 中转站地址或 `baseUrl` 指向了网页而不是 API |
| `Image task still running after ...` | 预算内没跑完，错误中有任务 id 和查询地址；**不要重复提交同一提示词**，可稍后用 id 查询 |
| `Source image ...` | 参考图不存在、不是文件、超过 20 MB 或不是 PNG/JPEG/WebP |
| `outputDir must stay inside the active project directory` | 输出目录越界（包括符号链接/junction 逃逸），改回会话目录内的相对路径 |
| 工具表里没有 `image2_generate` | 确认安装成功、profile 的 `dsh.profile.bundles` 含 `dsh-grsai-image`，然后重启 DSH |
| 设置页显示 `unavailable` | 当前 profile 没有 settings 服务；改用 `cordis.patch.yml` 手工配置 |
| 图片没有自动显示 | 让 agent 在回复中使用 Markdown 图片语法引用保存路径；0.11.0 不再附带第三方内联预览插件 |

## 开发与测试

```powershell
npm install --no-package-lock --ignore-scripts
npm test
```

- `test/smoke.js`：用本地假中转站覆盖提交、异步轮询、终态错误、下载、超时/取消、路径安全、volatile 配置，并通过真实的 DSH 0.3 `Cordis` + `ToolRuntime` + `NativeToolRegistry` 验证工具注册。
- `test/client.js`：在沙箱中加载 `lib/client.js`，验证客户端模块 id、`slots` 注入、`plugins.row.config` 注册键，以及 UI 字段与 Host `Config` schema 完全一致。
- 测试不需要网络与生图额度。

## 来源与致谢

- 原始项目：[544244857/dsh-image2-plugin](https://github.com/544244857/dsh-image2-plugin)，作者 544244857，MIT License。
- 本仓库基于原始项目独立演进：grsai 原生异步协议、参考图 base64 传递、配置项与设置页、安全性校验、测试体系以及 DSH 0.3 兼容性改动均由当前仓库独立维护；不跟随上游自动同步，也不代表上游项目。
- 原始项目的版权声明保留在 [LICENSE](LICENSE) 中。

## 许可

MIT License；原始项目版权 © 2026 544244857，完整文本见 [LICENSE](LICENSE)。

---

<sub>English documentation: [README.en.md](README.en.md).</sub>
