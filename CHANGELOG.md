# Changelog

本项目遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## 0.11.0 — 2026-12-14

### 兼容性

- **适配 DeepSeek Harness `0.3.0-rc.2`，并避免未来版本被版本门禁误杀**：`peerDependencies` 中的 DSH 相关包改为可选 `*` 范围，不再写死 `0.2.1` 上限；移除过时的 `@deepseek-ai/dsh-tools` devDependency 范围；清单增加 `dsh.manifestVersion: 1`。
- **移除运行时依赖 `@wisdoverse/dsh-inline-media-viewer@1.0.12`**：上游仅声明支持 DSH 0.2.x，未适配 0.3。现在插件零运行时依赖，安装更干净；DSH 0.3 中由 agent 用 Markdown 图片语法展示生成结果。
- 增强 `session.header.cwd` 读取：增加可选链并支持 `exec.cwd` 回退，降低未来 DSH 调整执行上下文结构的影响。

### 修复

- 修复 `aspectRatio: "auto"` 被错误拒绝的问题；现在空值、`auto`（不区分大小写）、比例与像素格式均可用。
- 修复轮询返回 `status: "failed"` 或 `"violation"` 时不会立即报错、反而持续轮询到超时的问题。
- 修复参考图为 GIF/SVG 时会构造出 `data:undefined;base64,...` 的问题；现在明确只接受 PNG/JPEG/WebP，并在请求前报错。

### 设置页

- 补齐 `docsUrl` 与 `pollIntervalMs` 两个配置项，UI 字段与 Host `Config` schema 完全对齐。
- 数值字段按各自范围校验（超时 `1 ~ 2147483647`，轮询间隔 `500 ~ 60000`）；去掉摘要里并不存在的「质量档位」配置项。
- 文案改为通用的「配置补丁」，兼容 DSH 0.3 通过 profile/home patch 持久化配置的行为。

### 测试与文档

- 重写 `test/smoke.js`：覆盖当前 grsai 原生异步协议（提交、轮询、下载）、终态错误、超时/取消、路径越界/junction 逃逸、文件名清洗、volatile 热更新等 19 项检查；并通过 DSH 0.3 真实的 `Cordis` + `ToolRuntime` + `NativeToolRegistry` 验证工具注册。
- 新增 `test/client.js`：验证客户端模块注册、`plugins.row.config` slot 键、UI 字段与 Host schema 一致性。
- 重写中英文 README，修正此前仍描述 OpenAI `/images/generations`、`/images/edits`、`multipart` 与 `responseFormat` 的过时内容。
- 说明：`0.6.0`–`0.10.0` 的功能变更记录在 GitHub Releases 与 git 历史中。

## 0.5.2 — 2026-11-03

### 变更

- **换新图标**：`icon.png` 从紫底白线稿的 UI 画风，改为插画版——鲸鱼娘举着一张刚生成的图，白边贴纸 + 紫罗兰渐变底，和 DSH 插件列表里其他插画图标同一套视觉语言。画框故意做大了约 2.5 倍并歪 15°，缩到 48/64 px 时仍能认出「这是生图插件」。
- 图标内置圆角与透明边（半径约 22%），插件列表和市场卡片都直接可用，容器不补圆角也不会露方角。

### 说明

- 功能代码未改动，只换图标与版本号；升级后插件列表里显示新图标。

## 0.4.1 — 2026-10-17

### 变更

- **适配 DeepSeek Harness `0.2.1`**：`peerDependencies` 中 `@deepseek-ai/dsh-client-ui-plugin-manager` 追加 `^0.2.1-rc.1`，`@deepseek-ai/dsh-tools` 追加 `^0.2.1-rc.1`。此前宿主升级到 `0.2.1-rc.1` 后，插件的 peer 范围不覆盖该版本，会被 DSH 的插件兼容性门禁整体跳过，`image2_generate` 不会注册。
- 新增英文说明文档 [README.en.md](README.en.md)，README 顶部加语言切换链接。

### 说明

- 插件代码未改动，仅版本与 peer 范围调整；`0.2.0-rc.2` 及更早版本仍然兼容。

## 0.4.0 — 2026-10-17

### 新增

- **图生图（参考图引导生成）**：`image2_generate` 新增 `image` 参数，传本地参考图路径即改走 `POST /images/edits`（`multipart/form-data` 上传），不传仍是文生图 `POST /images/generations`。
- 新增 `aspectRatio` 参数（以 `aspect_ratio` 字段发出），给只认宽高比、忽略 `size` 的中转站用。
- 新增 `responseFormat` 配置项（默认 `b64_json`）：设 `url` 让插件下载中转站返回的链接，设为空字符串则完全不发该字段。
- 参考图在发出请求前完成校验：按魔术字节判定 PNG/JPEG/WebP，限制 20 MB；路径不存在、非普通文件、格式不支持均提前报错，不消耗额度。

### 修复

- 中转站返回自家 CDN 临时链接且本机连不上该域名时（`ConnectTimeoutError: attempted address: imgen.x.ai:443`），可用 `responseFormat: b64_json` 让图片字节内联回传。

### 测试

- `test/smoke.js` 扩到 13 项，新增 multipart 上传、魔术字节校验、`responseFormat` 两条通道三个用例；测试断言从 `images/generations` 放宽到按模式匹配端点。
## 0.3.0 — 2026-10-16

### 新增

- 内联媒体预览：安装时一并安装 [`@wisdoverse/dsh-inline-media-viewer`](https://github.com/Wisdoverse/dsh-inline-media-viewer-plugin) `1.0.12`（作为 `dependencies`，其自带 `dsh.bundle` patch 会被 profile 管理器自动启用）。生成的图片直接在对话中渲染，不再需要点开交付卡片。
- `package.json` 补齐 `repository` / `homepage` / `bugs` / `keywords` / `license` / `author`，便于在 npm 与社区目录中被检索。
- README 重写：徽章、社区插件标签、安装/配置/FAQ/兼容性说明。

### 说明

- 内联预览由上游维护；移除 `dependencies` 中的该行只会让预览消失，image2 功能不受影响。

## 0.2.0 — 2026-10-16

### 新增

- 图形化设置页：侧边栏 Plugins 页内的 `image2` 配置行（含遮蔽的 `apiKey` 密钥字段），保存写回当前 profile 的 Cordis patch。
- 输出目录越界保护、同名文件保留、取消与超时处理。
- 生成后要求用原生 `read_image` 做视觉自检。

## 0.1.0 — 2026-10-15

### 新增

- 首个版本：注册 `image2_generate` 工具，通过 OpenAI 兼容图片中转站的 `POST /images/generations` 完成文生图，结果保存到会话项目的 `outputDir`。
