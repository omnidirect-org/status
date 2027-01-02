# Security Policy / 安全策略

Reports are accepted in **English or Chinese**.

报告接受**英文或中文**。

## Supported versions / 支持的版本

Only the latest deployed version of the status server is supported.

只支持最新部署的状态服务器版本。

## Reporting a vulnerability / 报告漏洞

**Do not open a public issue for security vulnerabilities.**

**不要为安全漏洞开公开 issue。**

Use GitHub's private vulnerability reporting:

改用 GitHub 的私密漏洞报告功能：

1. Open the **Security** tab of this repository. / 进入本仓库的 **Security** 标签页。
2. Click **Report a vulnerability**. / 点击 **Report a vulnerability**。

This keeps the report private until a fix is available.

这样在修复发布前，报告将保持私密。

> **Note:** This is a hobby project maintained in spare time. While security reports are taken seriously, **response time is not guaranteed**.

> **注意：** 这是一个利用业余时间维护的兴趣项目。安全报告会被认真对待，但**不承诺响应时间**。

## Scope / 范围

This server probes fixed public endpoints, stores availability metadata in the JSON state file configured by `DATA_FILE`, serves a public status page and JSON snapshot, optionally sends Telegram messages when credentials are configured, and optionally requests an operator-configured heartbeat URL after successful state writes. Security-sensitive areas include, but are not limited to:

该服务器探测固定的公开端点，将可用性元数据保存在 `DATA_FILE` 配置的 JSON 状态文件中，提供公开状态页与 JSON 快照，在配置凭证后可选地发送 Telegram 消息，并可选地在成功写入状态后请求由运营者配置的心跳 URL。安全敏感面包括但不限于：

- **Telegram credentials** — `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, and the private `TELEGRAM_DIGEST_CHAT_ID` are read from the process environment and used only for requests to `api.telegram.org`; exposure could allow message spoofing or spam to the configured chats. The digest chat ID never falls back to `TELEGRAM_CHAT_ID`.

  Telegram 凭证 — `TELEGRAM_BOT_TOKEN`、`TELEGRAM_CHAT_ID` 与私密的 `TELEGRAM_DIGEST_CHAT_ID` 从进程环境变量读取，仅用于向 `api.telegram.org` 发起请求；泄露可能导致向所配置会话发送伪造消息或垃圾消息。每日汇总会话 ID 绝不回落到 `TELEGRAM_CHAT_ID`。
- **State file** — availability metadata is stored as JSON in the file configured by `DATA_FILE` under the single key `state:v1`; unauthorized writes could falsify displayed status and notification transitions.

  状态文件 — 可用性元数据以 JSON 保存在 `DATA_FILE` 配置的文件中，使用单个键 `state:v1`；未授权写入可能伪造展示状态与通知切换。
- **Outbound probing** — the server sends HTTPS GET requests to the fixed endpoints in `src/config.js` with a fixed User-Agent and discards response bodies. When `PROBE_HEARTBEAT_URL` is configured, it also sends a best-effort GET request to that operator-configured URL after each successful state write; no state payload is attached.

  出站探测 — 服务器使用固定 User-Agent 向 `src/config.js` 中固定的端点发送 HTTPS GET 请求，并丢弃响应体。配置 `PROBE_HEARTBEAT_URL` 时，服务器还会在每次成功写入状态后向该运营者配置的 URL 发送尽力而为的 GET 请求，不附带状态数据。
- **Heartbeat URL** — the optional `PROBE_HEARTBEAT_URL` (for example a Healthchecks.io ping URL) is read from the process environment; exposure could allow third parties to send false heartbeat pings to the configured dead-man's-switch service.

  心跳 URL — 可选的 `PROBE_HEARTBEAT_URL`（例如 Healthchecks.io ping URL）从进程环境变量读取；泄露可能导致第三方向所配置的 dead-man's-switch 服务发送伪造心跳。
- **Public responses and incident data** — the status page, `/status.json`, and `/healthz` are unauthenticated; incident content from `data/incidents.json` is escaped during server rendering, and HTML/JSON responses send a strict Content-Security-Policy and related security headers.

  公开响应与事件数据 — 状态页、`/status.json` 与 `/healthz` 无需身份验证；来自 `data/incidents.json` 的事件内容在服务端渲染时转义，HTML/JSON 响应发送严格的 Content-Security-Policy 及相关安全响应头。

## Out of scope / 不在范围内

- Vulnerabilities in Telegram or the monitored upstream services (report upstream).

  Telegram 或被监控上游服务的漏洞（向上游报告）。
- Denial of service or resource exhaustion requiring platform-level mitigation.

  需要平台级缓解的拒绝服务或资源耗尽问题。
- Issues requiring physical access to the host. / 需要物理访问主机的问题。
- Operator misconfiguration of the host, state file permissions, routes, or secrets.

  运营者对主机、状态文件权限、路由或密钥的错误配置。
- Inaccurate status caused by upstream outages or network conditions (operational correctness, not a security vulnerability).

  由上游故障或网络状况导致的状态不准确（属于运行正确性问题，而非安全漏洞）。

## Disclaimer / 免责声明

This software is provided "as is", without warranty of any kind.
Any commercial entity using this software is solely responsible for its own compliance with applicable laws and regulations, including the EU Cyber Resilience Act (CRA).

本软件按"原样"提供，不附带任何形式的担保。
任何使用本软件的商业实体，须自行负责遵守适用的法律法规，包括欧盟《网络弹性法案》（CRA）。
