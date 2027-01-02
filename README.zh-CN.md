![License](https://img.shields.io/badge/license-Apache--2.0-lightgrey?style=flat-square)
![Status Monitor](https://img.shields.io/badge/status-monitor-2f81f7?style=flat-square)

[English](README.md) | 中文

# ofqfw-status

> Omnidirectional Foundation 公开服务的状态监控与状态页。

## 简介

ofqfw-status 是一个原生 Node.js 20+ 状态监控服务，每五分钟探测一次 Omnidirectional Foundation 的公开端点，将可用性记录到单个 JSON 状态文件中，在 `status.ofqfw.org` 提供双语状态页，并通过 `/status.json` 暴露机器可读的快照。

## 环境要求

- Node.js 20.10+（用于 ESM JSON import attributes）
- `pnpm`（可选；可直接运行 `node src/server.mjs`）

## 特性

- **定时探测** — 每五分钟探测十一个公开端点，超时时间 8 秒；HTTP 200 至 399 视为可用，其他状态码或网络错误视为不可用。
- **明确的状态机** — 每个服务处于 `operational`、`degraded`、`outage` 或 `unknown`；连续两次失败后升级为 `outage`，恢复后回到 `operational`。
- **有界状态** — 每个目标保留 288 条最近样本和 90 个每日可用率桶，每次探测周期向单个 JSON 状态文件原子写入一次。
- **双语状态界面** — 服务端渲染 HTML，包含英文与简体中文文案，语言选择保存在 `localStorage`（`of_lang`），浅色/深色主题保存在 `localStorage`（`of_theme`）。
- **Telegram 通知** — 针对服务中断与恢复切换发送纯文本英文消息，并可选择由 `DAILY_DIGEST_HOUR_UTC` 控制的每日汇总。
- **探测心跳** — 配置 `PROBE_HEARTBEAT_URL` 后，每次成功写入状态都会发出一次尽力而为的 GET ping，供外部 dead-man's-switch 服务（如 Healthchecks.io）发现探测循环停滞。
- **公开机器接口** — `/status.json` 仅暴露公开的服务名称、URL、状态、延迟、24 小时与 90 天可用率、最后检查时间戳以及公开事件。
- **默认安全配置** — HTML 与 JSON 响应携带严格的 Content-Security-Policy，以及 `X-Content-Type-Options`、`X-Frame-Options` 和 `Referrer-Policy` 响应头。
- **零运行时依赖** — 运行时仅使用 Web 标准 API（`fetch`、`URL`、`Response`、`AbortController`、`setTimeout`）与 Node.js 内置模块。

## 示例

带示例值的 `/status.json` 响应示意：

```json
{
  "generatedAt": "2026-01-15T12:00:00.000Z",
  "overall": "operational",
  "services": [
    {
      "id": "portal",
      "name": "Portal",
      "url": "https://www.ofqfw.org/",
      "status": "operational",
      "latencyMs": 142,
      "uptime24h": 100,
      "uptime90d": 99.98,
      "lastChecked": "2026-01-15T11:55:00.000Z"
    }
  ],
  "incidents": []
}
```

响应始终按 `src/config.js` 中定义的顺序包含全部十一个服务。

## 架构与技术栈

原生服务器（`src/server.mjs`）使用纯 ES 模块，不含第三方运行时包，并复用 `src/index.js` 的 `fetch` 与 `scheduled` 处理函数；`src/probe.js` 包含探测函数与纯状态转换函数；`src/notify.js` 负责构造并发送 Telegram 消息；`src/render.js` 负责渲染 HTML 页面。状态由 `src/server.mjs` 中的文件适配器持久化。

| 路由 | 方法 | 用途 | Cache-Control |
| --- | --- | --- | --- |
| `/` | GET | 服务端渲染的双语状态页 | `public, max-age=30` |
| `/status.json` | GET | 机器可读状态快照，带 `Access-Control-Allow-Origin: *` | `public, max-age=30` |
| `/healthz` | GET | 返回 JSON `{"status":"ok"}` 的健康检查 | `no-store` |
| 其他任意路径 | 任意 | `404 Not Found` | `no-store` |
| 已知路径 | 非 GET | `405 Method Not Allowed` | `no-store` |

状态以 JSON 保存在 `DATA_FILE` 配置的文件中（默认 `./data/state.json`），以单个键 `state:v1` 原子写入。每个目标的条目记录 `status`、`ok`、`consecutiveFailures`、`statusCode`、`latencyMs`、`error`、`checkedAt`、有界的 `recent` 样本数组，以及按 UTC 日期映射到 `{ "up": number, "total": number }` 的 `daily` 对象。顶层对象还保存 `version`、`updatedAt` 和 `lastDigestDate`。

### 事件数据

`data/incidents.json` 是公开事件或维护记录的 JSON 数组。初始内容为空（`[]`），不附带示例事件。每条记录使用以下结构：

| 字段 | 类型 | 描述 |
| --- | --- | --- |
| `id` | string | 记录的唯一标识符 |
| `date` | string | ISO 8601 UTC 时间戳，用于按时间倒序排列 |
| `status` | string | `scheduled`、`investigating`、`identified`、`monitoring`、`resolved`、`completed` 之一 |
| `severity` | string | `minor`、`major`、`maintenance` 之一 |
| `title` | object | 包含 `en` 与 `zh-CN` 字符串的本地化标题 |
| `description` | object | 包含 `en` 与 `zh-CN` 字符串的本地化描述 |
| `affected` | string[] | 来自 `src/config.js` 的目标 ID：`portal`、`docs`、`code`、`dl`、`play`、`blog`、`changelog`、`discuss`、`security`、`security-spare`、`burryn` |
| `link` | string（可选） | 指向更多详情的 HTTP 或 HTTPS URL |

记录结构示意：

```json
[
  {
    "id": "inc-2026-001",
    "date": "2026-01-15T10:00:00Z",
    "status": "resolved",
    "severity": "minor",
    "title": {
      "en": "Example incident title",
      "zh-CN": "示例事件标题"
    },
    "description": {
      "en": "Example description of the incident and its resolution.",
      "zh-CN": "示例事件及其处理结果的描述。"
    },
    "affected": ["portal"],
    "link": "https://status.ofqfw.org/"
  }
]
```

## 命令

```bash
# 运行单元测试（Node.js 内置测试运行器）
node --test test/*.test.js

# 启动原生状态服务器（或使用 `pnpm start`）
node src/server.mjs
```

在服务环境变量中设置通知凭证，不要提交到仓库：

```bash
export TELEGRAM_BOT_TOKEN=<TELEGRAM_BOT_TOKEN>
export TELEGRAM_CHAT_ID=<TELEGRAM_CHAT_ID>
export TELEGRAM_DIGEST_CHAT_ID=<TELEGRAM_DIGEST_CHAT_ID>
export PROBE_HEARTBEAT_URL=<PROBE_HEARTBEAT_URL>
```

`TELEGRAM_CHAT_ID` 用于发送公开的故障与恢复通知。`TELEGRAM_DIGEST_CHAT_ID` 仅用于私发每日汇总（未配置时跳过汇总，绝不回落到 `TELEGRAM_CHAT_ID`）。`DAILY_DIGEST_HOUR_UTC` 是环境变量（UTC 小时 `0` 到 `23`，留空则禁用）。`PROBE_HEARTBEAT_URL` 是可选的 dead-man's-switch ping URL（例如 Healthchecks.io ping URL）；配置后会在每次成功写入状态后请求，失败只记录日志而不会中断探测。可将 `.env.example` 复制为 `.env` 作为本地参考值；切勿提交真实密钥。

### 环境变量与命令行

| 变量 / 参数 | 默认值 | 用途 |
| --- | --- | --- |
| `LISTEN_ADDR` | `127.0.0.1:8791` | 原生服务器监听地址（`host:port`，IPv6 地址用方括号）。 |
| `DATA_FILE` | `./data/state.json` | JSON 状态快照路径。 |
| `PROBE_INTERVAL_MS` | `300000` | 探测间隔（毫秒）。 |
| `DAILY_DIGEST_HOUR_UTC` | 空（禁用） | 可选每日汇总的 UTC 小时 `0`–`23`。 |
| `TELEGRAM_BOT_TOKEN`、`TELEGRAM_CHAT_ID` | 空 | 故障/恢复通知的 Bot API token 与公开会话 ID。 |
| `TELEGRAM_DIGEST_CHAT_ID` | 空 | 每日汇总的私聊会话 ID（绝不回落到 `TELEGRAM_CHAT_ID`）。 |
| `PROBE_HEARTBEAT_URL` | 空 | 可选的 Healthchecks.io 风格 ping URL，在每次成功写入状态后以 GET 请求。 |
| `--probe-on-start` | 关 | 启动时立即执行一次探测的 CLI 参数；否则仅当已保存状态过期时才在启动时探测。 |

## 安全

服务器向 `src/config.js` 中固定的公开端点发送出站 HTTPS 探测，将可用性元数据保存在 `DATA_FILE` 配置的 JSON 状态文件中，从进程环境变量读取 `TELEGRAM_BOT_TOKEN`、`TELEGRAM_CHAT_ID`、`TELEGRAM_DIGEST_CHAT_ID`、`DAILY_DIGEST_HOUR_UTC` 与可选的 `PROBE_HEARTBEAT_URL` 以发送可选通知和心跳，并在无身份验证的情况下提供公开只读状态数据。来自 `data/incidents.json` 的事件文本在服务端渲染时会被转义，HTML/JSON 响应带有严格的 Content-Security-Policy。完整策略与报告流程见 [SECURITY.md](SECURITY.md)。

## 文档

| 文档 | 用途 |
| --- | --- |
| [README.md](README.md) | 英文文档（权威版本） |
| [README.zh-CN.md](README.zh-CN.md) | 简体中文翻译 |
| [SECURITY.md](SECURITY.md) | 安全策略、范围与报告方式 |
| [LICENSE](LICENSE) | Apache License 2.0 全文 |
| [LICENSE-CONTENT](LICENSE-CONTENT) | CC BY-NC-SA 4.0 全文 |

事件数据结构记录于[事件数据](#事件数据)。

## 已知局限

- 探测从状态主机网络发出，而非最终用户网络，因此不同地区的可达性可能不同。
- 仅检查每个顶层 URL 的 HTTP 状态；响应体会被丢弃，不做内容校验。
- 展示的状态反映最近一轮探测；文件状态写入与 30 秒响应缓存可能延迟状态变化。
- 历史数据仅保留 288 条最近样本（按五分钟间隔约 24 小时）和 90 个每日桶；不提供更长时间保留。
- Telegram 发送为尽力而为：凭证缺失或 API 错误会记录日志并跳过，没有重试队列。
- 探测心跳发送为尽力而为：失败的 ping 会记录日志并跳过，不会中断探测或状态更新。
- 公开只读端点没有身份验证，事件只能通过修改 `data/incidents.json` 并重新部署来更新。

## 许可与免责声明

代码（含脚本、配置、模板与 CI）基于 [Apache License 2.0](LICENSE) 发布。文档、文字、图片、数据及其他非代码内容按 [CC BY-NC-SA 4.0](LICENSE-CONTENT) 许可。

本项目由个人贡献者以自愿、非商业的方式开发和维护。

本软件按"原样"提供，不附带任何明示或暗示的担保。作者不对因使用本软件而产生的任何损害承担责任，包括但不限于数据丢失、系统损坏或安全事件。完整条款见 [LICENSE](LICENSE) 文件。

该服务器向 `src/config.js` 中固定的端点发送出站 HTTPS GET 探测，将可用性元数据以 JSON 保存在 `DATA_FILE` 配置的文件中，在配置了 `TELEGRAM_BOT_TOKEN` 与接收方会话 ID 时向 Telegram Bot API 发送状态消息（每日汇总仅发送到 `TELEGRAM_DIGEST_CHAT_ID`），并在配置了 `PROBE_HEARTBEAT_URL` 时在每次成功写入状态后发送 GET 心跳。环境凭证与心跳 URL 从进程环境变量读取，不会写入状态文件或响应；通知与心跳均为尽力而为，凭证缺失时会跳过。公开状态页与 `/status.json` 在无身份验证的情况下暴露服务可用性、可用率、延迟和事件内容。探测结果可能受主机网络状况影响而不准确；运营者必须保护状态文件、通过环境变量配置密钥，并确保事件数据不含敏感信息。参见[已知局限](#已知局限)。

作者没有提供支持、更新或安全修复的义务。如需报告漏洞，请遵循 [SECURITY.md](SECURITY.md)。

任何使用本软件的商业实体，须自行负责遵守适用的法律法规，包括但不限于欧盟《网络弹性法案》（CRA）及任何其他地区性要求。
