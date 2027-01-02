![License](https://img.shields.io/badge/license-Apache--2.0-lightgrey?style=flat-square)
![Status Monitor](https://img.shields.io/badge/status-monitor-2f81f7?style=flat-square)

English | [中文](README.zh-CN.md)

# ofqfw-status

> Status monitor and public status page for Omnidirectional Foundation services.

## Introduction

ofqfw-status is a native Node.js 20+ status monitor that probes the public Omnidirectional Foundation endpoints every five minutes, records availability in a single JSON state file, serves a bilingual status page at `status.ofqfw.org`, and exposes a machine-readable snapshot at `/status.json`.

## Prerequisites

- Node.js 20.10+ (for ESM JSON import attributes)
- `pnpm` (optional; `node src/server.mjs` runs directly without a package manager)

## Features

- **Scheduled probing** — eleven public endpoints are probed every five minutes with an 8-second timeout; HTTP 200 to 399 counts as up, any other status or network error counts as down.
- **Explicit state machine** — each service is `operational`, `degraded`, `outage`, or `unknown`; two consecutive failures promote a service to `outage`, and recovery returns it to `operational`.
- **Bounded state** — the status server keeps 288 recent samples and 90 daily uptime buckets per target, and writes the single JSON state file atomically once per probe run.
- **Bilingual status UI** — server-rendered HTML with English and Simplified Chinese copy, a language selector stored in `localStorage` (`of_lang`), and a light/dark theme stored in `localStorage` (`of_theme`).
- **Telegram notifications** — plain-text English messages for outage and recovery transitions, plus an optional daily digest controlled by `DAILY_DIGEST_HOUR_UTC`.
- **Probe heartbeat** — when `PROBE_HEARTBEAT_URL` is set, a best-effort GET ping is sent after each successful state write, allowing external dead-man's-switch services (such as Healthchecks.io) to detect a stalled probe loop.
- **Public machine interface** — `/status.json` exposes only public service names, URLs, status, latency, 24-hour and 90-day uptime, last check timestamps, and public incidents.
- **Security defaults** — strict Content-Security-Policy, `X-Content-Type-Options`, `X-Frame-Options`, and `Referrer-Policy` headers on HTML and JSON responses.
- **Zero runtime dependencies** — only Web Standard APIs (`fetch`, `URL`, `Response`, `AbortController`, `setTimeout`) and Node.js built-ins are used at runtime.

## Example

Illustrative `/status.json` response with sample values:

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

The response always contains all eleven services in the order defined by `src/config.js`.

## Architecture / Tech Stack

The native server (`src/server.mjs`) uses pure ES modules and no third-party runtime packages. It reuses the `fetch` and `scheduled` handlers from `src/index.js`; `src/probe.js` contains the probe function and the pure state transition function; `src/notify.js` builds and sends Telegram messages; `src/render.js` renders the HTML page. State is persisted by the file adapter in `src/server.mjs`.

| Route | Method | Purpose | Cache-Control |
| --- | --- | --- | --- |
| `/` | GET | Server-rendered bilingual status page | `public, max-age=30` |
| `/status.json` | GET | Machine-readable status snapshot with `Access-Control-Allow-Origin: *` | `public, max-age=30` |
| `/healthz` | GET | JSON `{"status":"ok"}` health check | `no-store` |
| Any other path | Any | `404 Not Found` | `no-store` |
| Known path | Non-GET | `405 Method Not Allowed` | `no-store` |

State is stored as JSON in the file configured by `DATA_FILE` (default `./data/state.json`) and written atomically under the single key `state:v1`. Each target entry records `status`, `ok`, `consecutiveFailures`, `statusCode`, `latencyMs`, `error`, `checkedAt`, a bounded `recent` sample array, and a `daily` map of UTC dates to `{ "up": number, "total": number }`. The top-level object also stores `version`, `updatedAt`, and `lastDigestDate`.

### Incident Data

`data/incidents.json` is a JSON array of public incident or maintenance records. It is initially empty (`[]`), and no example incidents are shipped. Each record uses the following schema:

| Field | Type | Description |
| --- | --- | --- |
| `id` | string | Stable identifier for the record |
| `date` | string | ISO 8601 UTC timestamp used for sorting, newest first |
| `status` | string | One of `scheduled`, `investigating`, `identified`, `monitoring`, `resolved`, `completed` |
| `severity` | string | One of `minor`, `major`, `maintenance` |
| `title` | object | Localized title with `en` and `zh-CN` strings |
| `description` | object | Localized description with `en` and `zh-CN` strings |
| `affected` | string[] | Target IDs from `src/config.js`: `portal`, `docs`, `code`, `dl`, `play`, `blog`, `changelog`, `discuss`, `security`, `security-spare`, `burryn` |
| `link` | string (optional) | HTTP or HTTPS URL for further details |

Illustrative record shape:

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

## Commands

```bash
# Run unit tests (Node.js built-in test runner)
node --test test/*.test.js

# Start the native status server (or `pnpm start`)
node src/server.mjs
```

Set notifier credentials in the service environment instead of committing them:

```bash
export TELEGRAM_BOT_TOKEN=<TELEGRAM_BOT_TOKEN>
export TELEGRAM_CHAT_ID=<TELEGRAM_CHAT_ID>
export TELEGRAM_DIGEST_CHAT_ID=<TELEGRAM_DIGEST_CHAT_ID>
export PROBE_HEARTBEAT_URL=<PROBE_HEARTBEAT_URL>
```

`TELEGRAM_CHAT_ID` receives public outage and recovery notices. `TELEGRAM_DIGEST_CHAT_ID` receives the optional daily digest privately (when unset, the digest is skipped and never sent to `TELEGRAM_CHAT_ID`). `DAILY_DIGEST_HOUR_UTC` is an environment variable (`0` to `23` in UTC, or empty to disable). `PROBE_HEARTBEAT_URL` is an optional dead-man's-switch ping URL such as a Healthchecks.io ping URL; when set, it is requested after each successful state write and failures are logged without interrupting probing. Copy `.env.example` to `.env` for local reference values; never commit real secrets.

### Environment and CLI

| Variable / flag | Default | Purpose |
| --- | --- | --- |
| `LISTEN_ADDR` | `127.0.0.1:8791` | Native server listen address (`host:port`; bracket IPv6 addresses). |
| `DATA_FILE` | `./data/state.json` | JSON state snapshot path. |
| `PROBE_INTERVAL_MS` | `300000` | Probe interval in milliseconds. |
| `DAILY_DIGEST_HOUR_UTC` | empty (disabled) | UTC hour `0`–`23` for the optional daily digest. |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | empty | Bot API token and public chat ID for outage/recovery notices. |
| `TELEGRAM_DIGEST_CHAT_ID` | empty | Private chat ID for the daily digest (never falls back to `TELEGRAM_CHAT_ID`). |
| `PROBE_HEARTBEAT_URL` | empty | Optional Healthchecks.io-style ping URL requested with GET after each successful state write. |
| `--probe-on-start` | off | CLI flag that runs a probe immediately on startup; otherwise startup probes only when saved state is stale. |

## Security

The server sends outbound HTTPS probes to the fixed public endpoints in `src/config.js`, stores availability metadata in the JSON state file configured by `DATA_FILE`, reads `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `TELEGRAM_DIGEST_CHAT_ID`, `DAILY_DIGEST_HOUR_UTC`, and the optional `PROBE_HEARTBEAT_URL` from the process environment to send optional notifications and heartbeat pings, and serves public read-only status data without authentication. Incident text from `data/incidents.json` is escaped during server rendering, and HTML/JSON responses carry a strict Content-Security-Policy. See [SECURITY.md](SECURITY.md) for the full policy and reporting process.

## Documentation

| Document | Purpose |
| --- | --- |
| [README.md](README.md) | English documentation (this file) |
| [README.zh-CN.md](README.zh-CN.md) | Simplified Chinese translation |
| [SECURITY.md](SECURITY.md) | Security policy, scope, and reporting |
| [LICENSE](LICENSE) | Apache License 2.0 full text |
| [LICENSE-CONTENT](LICENSE-CONTENT) | CC BY-NC-SA 4.0 full text |

The incident schema is documented in [Incident Data](#incident-data).

## Honest Limitations

- Probes originate from the status host's network rather than end-user networks, so reachability can differ by region.
- Only the HTTP status of each top-level URL is checked; response bodies are discarded and not validated.
- Displayed status reflects the last probe cycle; file-backed state updates and the 30-second response cache can delay changes.
- History is limited to 288 recent samples (about 24 hours at five-minute intervals) and 90 daily buckets; longer retention is not provided.
- Telegram delivery is best-effort: missing credentials or API errors are logged and skipped, with no retry queue.
- Probe heartbeat delivery is best-effort: failed pings are logged and skipped without interrupting probing or state updates.
- The public read endpoints have no authentication, and incidents are edited only by changing `data/incidents.json` and redeploying.

## License & Disclaimer

Code (including scripts, configuration, templates, and CI) is released under the [Apache License 2.0](LICENSE). Documentation, text, images, data, and other non-code content are licensed under [CC BY-NC-SA 4.0](LICENSE-CONTENT).

This project is developed and maintained by individual contributors on a voluntary, non-commercial basis.

This software is provided "as is", without warranty of any kind, express or implied. The authors are not liable for any damage arising from its use, including but not limited to data loss, system damage, or security incidents. See the [LICENSE](LICENSE) file for the full terms.

This server sends outbound HTTPS GET probes to the fixed endpoints in `src/config.js`, stores availability metadata as JSON in the file configured by `DATA_FILE`, sends status messages to the Telegram Bot API when `TELEGRAM_BOT_TOKEN` and recipient chat IDs are configured (private digest only to `TELEGRAM_DIGEST_CHAT_ID`), and requests `PROBE_HEARTBEAT_URL` with GET after each successful state write when configured. Environment credentials and the heartbeat URL are read from the process environment and are not written to the state file or responses; notifications and heartbeats are best-effort and are skipped when credentials are missing. The public status page and `/status.json` expose service availability, uptime, latency, and incident content without authentication. Probe results can be affected by host network conditions and can be inaccurate; operators must protect the state file, configure environment secrets, and keep incident data free of sensitive information. See [Honest Limitations](#honest-limitations).

The authors have no obligation to provide support, updates, or security fixes. To report a vulnerability, follow [SECURITY.md](SECURITY.md).

Any commercial entity using this software is solely responsible for its own compliance with applicable laws and regulations, including but not limited to the EU Cyber Resilience Act (CRA) and any other regional requirements.
