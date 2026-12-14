# dsh-grsai-image

![Version](https://img.shields.io/github/v/release/tacyzo/dsh-grsai-image?display_name=tag&sort=semver&label=release)
![License](https://img.shields.io/github/license/tacyzo/dsh-grsai-image)
![Node](https://img.shields.io/badge/node-%3E%3D22.15-339933?logo=node.js&logoColor=white)
![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D4)
![DeepSeek Harness](https://img.shields.io/badge/DeepSeek%20Harness-0.3.0--rc.2-4B5563)
![Plugin](https://img.shields.io/badge/dsh-plugin-8B5CF6)

**Language**: [中文](README.md) · English

> **Origin**: This repository is a fork of [544244857/dsh-image2-plugin](https://github.com/544244857/dsh-image2-plugin) (MIT, original author 544244857), independently maintained and refactored to use the grsai-native protocol.
> Later changes, releases and maintenance are handled by tacyzo; this repository does not track upstream automatically and is not the upstream project itself.
>
> **What differs from upstream**
>
> - Text-to-image and image-to-image both use `POST /v1/api/generate`; the plugin then polls `GET /v1/api/result?id=<id>` every `pollIntervalMs` until `succeeded` / `failed` / `violation`.
> - Reference images travel as base64 data URLs in the `images` array instead of OpenAI `/images/edits` multipart uploads.
> - `aspectRatio` accepts ratios (`3:4`), pixel sizes (`1024x1024`) or `auto`; omitted means `auto`.
> - The model is not validated or listed: `model` is forwarded verbatim. `quality` / `background` / `outputFormat` are chosen per call by the agent from the relay docs and forwarded as-is.
> - Default base URL: `https://grsaiapi.com/v1`.

**Community tags**: `dsh-plugin` · `deepseek-harness` · `cordis` · `bundle` · `text-to-image` · `image-to-image` · `image-generation` · `ai-image` · `grsai` · `image-relay` · `web-ui` · `tool`

Give **DeepSeek Harness** the ability to generate an image from a prompt or edit an existing image, saving the result inside the session workspace for visual inspection with the native `read_image` tool.

![dsh-grsai-image banner](https://raw.githubusercontent.com/tacyzo/dsh-grsai-image/main/docs/images/banner.jpg)

## Highlights

| Capability | Details |
| --- | --- |
| Native protocol | Submit, poll and download in one tool call; supports asynchronous tasks and immediate completion |
| Reference-guided generation | Pass a local PNG/JPEG/WebP (≤ 20 MB) via `image`; the plugin converts its bytes into a data URL |
| Graphical settings | Configure every field (including a masked `apiKey`) from the `image2` row on the DSH Plugins page; saves apply immediately |
| Visual verification | The tool reports the saved path and asks the agent to inspect it with native `read_image` |
| Safety boundaries | Output is confined to the session workspace, API keys are redacted from errors, and downloads never forward the key |
| Conservative defaults | `autoGenerateAssets` is `false`; filenames are sanitized; existing files are preserved with numeric suffixes |
| Future-friendly | Zero runtime dependencies, broad DSH compatibility declarations, and no dependency on an unmaintained third-party inline-preview plugin |

## Installation

> This package is **not published on npm**. Install it from the GitHub repository, a GitHub Release tarball, or a local checkout.

### A. DSH Plugin Manager UI

1. Open DSH sidebar → **Plugins**.
2. Install from the GitHub URL `https://github.com/tacyzo/dsh-grsai-image`, or choose a local directory / tarball.
3. Restart DSH after installation; `image2_generate` appears in the tool list.

### B. Official CLI

```powershell
# From the GitHub repository
dsh plugin --profile <profile> add github:tacyzo/dsh-grsai-image

# From a GitHub Release tarball
dsh plugin --profile <profile> add ./dsh-grsai-image-0.11.0.tgz

# From a local source checkout
dsh plugin --profile <profile> add ./dsh-grsai-image
```

Replace `<profile>` with your profile name (usually `desktop` for the desktop app). On Windows, fully quit DSH before installing or upgrading plugins so loaded files are not locked.

## Configuration

**Option 1 — GUI**: Plugins → `dsh-grsai-image` → the `image2` row. Every field is volatile and applies immediately after saving.

**Option 2 — configuration file**: `$DSH_HOME/profiles/<profile>/cordis.patch.yml` (defaults to `~/.dsh/profiles/<profile>/cordis.patch.yml`):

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

| Field | Default | Meaning |
| --- | --- | --- |
| `baseUrl` | `https://grsaiapi.com/v1` | Relay base URL including its API prefix; `/v1` is appended when missing |
| `model` | `gpt-image-2.6` | Model id sent verbatim; no local validation or built-in list |
| `docsUrl` | grsai API docs | Documentation the agent reads before choosing generation parameters |
| `apiKey` | empty | Masked secret field; takes precedence over `apiKeyEnv` when set |
| `apiKeyEnv` | `IMAGE2_API_KEY` | Environment variable used when `apiKey` is empty |
| `autoGenerateAssets` | `false` | Whether the agent may generate missing bitmap assets during software tasks |
| `outputDir` | `imagegen-output` | Output directory inside the session working directory, enforced against traversal |
| `timeoutMs` | `180000` | Total budget for one generation, including submit, polling and download (1–2147483647) |
| `pollIntervalMs` | `3000` | Delay between task status queries while running (500–60000) |

The API key may instead be supplied by the process that launches DSH:

```powershell
$env:IMAGE2_API_KEY = 'your-image-relay-api-key'
```

A running desktop instance does not inherit newly set environment variables; restart DSH or store the key in the plugin settings page. Never commit the key to Git.

## Tool parameters (`image2_generate`)

| Parameter | Required | Meaning |
| --- | --- | --- |
| `prompt` | yes | What to generate or change |
| `image` | no | Local PNG/JPEG/WebP reference image path (≤ 20 MB), relative to the session directory or absolute |
| `filename` | no | Output filename; only its basename is used and unsafe characters are sanitized |
| `size` | no | Pixel size such as `1536x1024`; used as the aspect value when `aspectRatio` is omitted |
| `aspectRatio` | no | `3:4`, `1024x1024`, `auto`, etc. `×` and `*` normalize to `x`; defaults to `auto` |
| `quality` | no | Forwarded verbatim; pick a value supported by the model from `docsUrl` |
| `background` | no | Forwarded verbatim, e.g. `transparent` |
| `outputFormat` | no | Forwarded verbatim, e.g. `png`, `gif` or `svg` |

## How it works

1. `POST {baseUrl}/api/generate` with `model`, `prompt`, `aspectRatio`, `replyType: 'async'`, optional `images` and optional generation options.
2. If the response is not `succeeded`, poll `GET {baseUrl}/api/result?id=<id>` until `succeeded` / `failed` / `violation`. Terminal `failed` and `violation` statuses fail immediately.
3. Download `results[0].url` without forwarding the API key, validate size and magic bytes, and save under `outputDir`.
4. Return the saved path so the agent can inspect it with `read_image`.

- One image per call.
- Existing files are never overwritten: a duplicate becomes `name-2.png`, then `name-3.png`, and so on.
- Output format is detected from bytes: PNG, JPEG, WebP, GIF or SVG.
- When the budget is exhausted the plugin **does not retry**; the error includes the task id, progress and result URL. The id stays queryable for two hours after the task finishes.
- The tool description guides the agent to at most one initial generation plus five further requests (including failed ones) per task.
- Reference images are validated before any request: missing files, non-files, files over 20 MB and non-PNG/JPEG/WebP inputs fail without spending quota.
- API keys are replaced with `[redacted]` in error messages.

## Inline previews

Starting with `0.11.0`, this plugin no longer bundles `@wisdoverse/dsh-inline-media-viewer`. That third-party package currently declares support only for DSH 0.2.x and has not been updated for DSH 0.3, so keeping it as a hard dependency would hurt installation and compatibility.

In DSH 0.3, have the agent reference the saved file with standard Markdown image syntax (`![description](<path>)`) or present it in the final response. The image file itself is always saved under the session's `outputDir`.

## Compatibility

- Tested host: DeepSeek Harness desktop `0.3.0-rc.2` with its bundled `@deepseek-ai/dsh-tools@0.3.0-rc.2`, `@deepseek-ai/cordis@4.2.0` and `@deepseek-ai/schemastery@3.20.0`.
- Node.js `>= 22.15`.
- The manifest declares `dsh.manifestVersion: 1`; all DSH-related `peerDependencies` are optional `*` ranges and there is no `engines.dsh` upper bound. DSH's compatibility gate therefore admits current and future DSH releases instead of disabling the whole plugin after every prerelease bump.
- Zero runtime dependencies: no image-processing or inline-preview packages are installed.
- If a future DSH release changes the actual `defineTool` / `ctx.tools.register` / `plugins.row.config` APIs, the code will still need adapting — but it will no longer be blocked by stale peer ranges.

## FAQ

| Symptom | Remedy |
| --- | --- |
| `HTTP 404: Model "xxx" is not available for this group` | Wrong model id; pick one from the relay's available models |
| `HTTP 401` / `Rejected` | Check `apiKey` or the environment variable named by `apiKeyEnv`; keys are redacted in errors |
| `Image relay returned invalid JSON` | `baseUrl` likely points to a web page instead of the API |
| `Image task still running after ...` | The task did not finish within the budget; use the reported task id and query URL. Do not resubmit the same prompt |
| `Source image ...` | Missing file, not a regular file, over 20 MB, or not PNG/JPEG/WebP |
| `outputDir must stay inside the active project directory` | Output escaped the session directory (including symlink/junction escapes); use a relative path inside it |
| `image2_generate` is missing | Confirm installation, check that `dsh.profile.bundles` contains `dsh-grsai-image`, and restart DSH |
| Settings page shows `unavailable` | The profile has no settings service; edit `cordis.patch.yml` manually |
| Images do not appear automatically | Have the agent reference the saved path with Markdown image syntax; 0.11.0 no longer ships a third-party inline-preview plugin |

## Development and tests

```powershell
npm install --no-package-lock --ignore-scripts
npm test
```

- `test/smoke.js` covers submit, asynchronous polling, terminal errors, download, timeout/abort, path confinement and volatile config using a local fake relay, and verifies registration through the real DSH 0.3 `Cordis` + `ToolRuntime` + `NativeToolRegistry`.
- `test/client.js` loads `lib/client.js` in a sandbox and verifies the module id, `slots` injection, `plugins.row.config` key and parity between the UI fields and the Host `Config` schema.
- No network access or image quota is required.

## Origin & Acknowledgements

- Original project: [544244857/dsh-image2-plugin](https://github.com/544244857/dsh-image2-plugin), by 544244857, MIT License.
- This repository is independently evolved from that project: the grsai-native asynchronous protocol, base64 reference images, configuration and settings UI, safety checks, test suite and DSH 0.3 compatibility changes are maintained here. It does not automatically sync with upstream and does not represent the upstream project.
- The original copyright notice is retained in [LICENSE](LICENSE).

## License

MIT License; original project copyright © 2026 544244857. Full text in [LICENSE](LICENSE).

---

<sub>Chinese documentation: [README.md](README.md).</sub>
