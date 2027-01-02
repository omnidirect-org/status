// 状态页服务端渲染：内联样式脚本、双语词典、主题切换与事件展示。
// Status page renderer: inline styles/scripts, bilingual dictionary, theme toggle.

import { MAX_DAILY_DAYS, TARGETS } from "./config.js";
import { computeOverallStatus, computeUptime, normalizeStatus } from "./probe.js";

const DAY_MS = 24 * 60 * 60 * 1000;

// TRANSLATIONS 内嵌英文与简体中文界面文案 / embedded English and zh-CN UI copy
export const TRANSLATIONS = {
  en: {
    "meta.title": "Status | Omnidirectional Foundation",
    "meta.description":
      "Availability and incident status for Omnidirectional Foundation public services.",
    skip: "Skip to content",
    "lang.label": "Language",
    "theme.label": "Toggle theme",
    "nav.services": "Services",
    "nav.incidents": "Incidents",
    "hero.kicker": "Service status",
    "hero.title": "Omnidirectional Foundation status",
    "hero.lead":
      "Current availability of public Omnidirectional Foundation services. The status monitor probes each endpoint every five minutes.",
    "banner.operational.title": "All systems operational",
    "banner.operational.desc":
      "All monitored endpoints responded successfully on the latest probe cycle.",
    "banner.degraded.title": "Some systems degraded",
    "banner.degraded.desc":
      "At least one endpoint failed the latest probe or has incomplete data.",
    "banner.outage.title": "Service outage in progress",
    "banner.outage.desc":
      "At least one endpoint has failed two or more consecutive probes.",
    "banner.unknown.title": "Status data unavailable",
    "banner.unknown.desc":
      "No probe data is available yet. The first scheduled run will populate this page.",
    "banner.updated": "Last updated",
    "banner.never": "No probe data yet",
    "services.kicker": "Services",
    "services.heading": "Monitored services",
    "services.desc":
      "Each endpoint is checked every five minutes over HTTPS. Latency is measured from the monitoring host.",
    "service.status": "Status",
    "service.latency": "Latency",
    "service.uptime24": "24h uptime",
    "service.uptime90": "90-day uptime",
    "service.checked": "Last checked",
    "service.history": "90-day uptime history",
    "status.operational": "Operational",
    "status.degraded": "Degraded",
    "status.outage": "Outage",
    "status.unknown": "Unknown",
    "incidents.kicker": "History",
    "incidents.heading": "Incidents and maintenance",
    "incidents.desc":
      "Public incidents and maintenance notices, most recent first.",
    "incidents.empty": "No active or recent incidents.",
    "incidents.affected": "Affected services",
    "incidents.details": "Details",
    "incidents.status.scheduled": "Scheduled",
    "incidents.status.investigating": "Investigating",
    "incidents.status.identified": "Identified",
    "incidents.status.monitoring": "Monitoring",
    "incidents.status.resolved": "Resolved",
    "incidents.status.completed": "Completed",
    "incidents.severity.minor": "Minor",
    "incidents.severity.major": "Major",
    "incidents.severity.maintenance": "Maintenance",
    "footer.tagline":
      "Open-source software for self-hosted networking, publishing, and language tooling.",
    "footer.nav": "Sites",
    "nav.portal": "Portal",
    "nav.docs": "Docs",
    "nav.code": "Code",
    "nav.downloads": "Downloads",
    "nav.playground": "Playground",
    "nav.blog": "Blog",
    "nav.changelog": "Changelog",
    "nav.discussions": "Discussions",
    "nav.status": "Status",
    "nav.security": "Security",
    "nav.burryn": "Burryn",
    "footer.telegram": "Telegram",
    "footer.discussions": "Discussions",
  },
  "zh-CN": {
    "meta.title": "服务状态 | Omnidirectional Foundation",
    "meta.description": "Omnidirectional Foundation 公开服务的可用性与事件状态。",
    skip: "跳到正文",
    "lang.label": "语言",
    "theme.label": "切换主题",
    "nav.services": "服务",
    "nav.incidents": "事件",
    "hero.kicker": "服务状态",
    "hero.title": "Omnidirectional Foundation 服务状态",
    "hero.lead":
      "Omnidirectional Foundation 公开服务的当前可用性。状态监控器每五分钟探测一次各端点。",
    "banner.operational.title": "所有服务运行正常",
    "banner.operational.desc": "最近一轮探测中所有受监控端点均响应正常。",
    "banner.degraded.title": "部分服务性能下降",
    "banner.degraded.desc": "至少一个端点在最近一次探测中失败或数据不完整。",
    "banner.outage.title": "服务中断中",
    "banner.outage.desc": "至少一个端点连续两次或以上探测失败。",
    "banner.unknown.title": "状态数据不可用",
    "banner.unknown.desc": "暂无探测数据。首次计划任务运行后将填充此页面。",
    "banner.updated": "最后更新",
    "banner.never": "暂无探测数据",
    "services.kicker": "服务",
    "services.heading": "受监控服务",
    "services.desc":
      "每五分钟通过 HTTPS 检查一次各端点。延迟从监控主机测量。",
    "service.status": "状态",
    "service.latency": "延迟",
    "service.uptime24": "24 小时可用率",
    "service.uptime90": "90 天可用率",
    "service.checked": "最后检查",
    "service.history": "90 天可用率历史",
    "status.operational": "运行正常",
    "status.degraded": "性能下降",
    "status.outage": "服务中断",
    "status.unknown": "未知",
    "incidents.kicker": "历史",
    "incidents.heading": "事件与维护",
    "incidents.desc": "公开事件与维护公告，按时间倒序排列。",
    "incidents.empty": "暂无近期事件。",
    "incidents.affected": "受影响服务",
    "incidents.details": "详情",
    "incidents.status.scheduled": "已计划",
    "incidents.status.investigating": "调查中",
    "incidents.status.identified": "已定位",
    "incidents.status.monitoring": "观察中",
    "incidents.status.resolved": "已解决",
    "incidents.status.completed": "已完成",
    "incidents.severity.minor": "轻微",
    "incidents.severity.major": "严重",
    "incidents.severity.maintenance": "维护",
    "footer.tagline": "面向自托管网络、发布与语言工具的开源软件。",
    "footer.nav": "站点",
    "nav.portal": "门户",
    "nav.docs": "文档",
    "nav.code": "代码",
    "nav.downloads": "下载",
    "nav.playground": "演练场",
    "nav.blog": "博客",
    "nav.changelog": "更新日志",
    "nav.discussions": "讨论",
    "nav.status": "状态",
    "nav.security": "安全",
    "nav.burryn": "Burryn",
    "footer.telegram": "Telegram",
    "footer.discussions": "讨论",
  },
};

const EN = TRANSLATIONS.en;

// t 读取默认英文文案 / read default English copy for server rendering
function t(key) {
  return Object.prototype.hasOwnProperty.call(EN, key) ? EN[key] : key;
}

// escapeHtml 转义动态文本中的 HTML 特殊字符 / escape HTML special chars in text
export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// safeJsonForScript 生成可安全内嵌到 script 的 JSON / JSON safe for inline script
function safeJsonForScript(value) {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

// safeHttpUrl 只允许 http/https 链接 / allow only http/https links
function safeHttpUrl(value) {
  if (typeof value !== "string") {
    return "";
  }
  return /^https?:\/\//i.test(value.trim()) ? value.trim() : "";
}

// isOfqfwHost 判断主机是否属于 ofqfw.org 域 / whether host belongs to ofqfw.org
function isOfqfwHost(hostname) {
  const host = String(hostname || "").toLowerCase();
  return host === "ofqfw.org" || host.endsWith(".ofqfw.org");
}

// externalLinkAttributes 为第三方链接生成新标签安全属性 / attributes for third-party links
function externalLinkAttributes(url) {
  try {
    const { hostname } = new URL(url);
    return isOfqfwHost(hostname)
      ? ""
      : ' target="_blank" rel="noopener noreferrer"';
  } catch {
    return "";
  }
}

// normalizeLocalizedText 统一事件双语文案结构 / normalize localized incident text
function normalizeLocalizedText(value) {
  if (typeof value === "string") {
    return { en: value, "zh-CN": value };
  }
  if (value && typeof value === "object") {
    const en = typeof value.en === "string" ? value.en : "";
    const zh =
      typeof value["zh-CN"] === "string" ? value["zh-CN"] : en;
    return {
      en: en || zh,
      "zh-CN": zh || en,
    };
  }
  return { en: "", "zh-CN": "" };
}

// normalizeIncidents 过滤并收敛公开事件字段 / filter and normalize public incidents
export function normalizeIncidents(incidents) {
  if (!Array.isArray(incidents)) {
    return [];
  }
  const normalized = [];
  for (const item of incidents) {
    if (!item || typeof item !== "object") {
      continue;
    }
    const entry = {
      id: typeof item.id === "string" ? item.id : "",
      date: typeof item.date === "string" ? item.date : "",
      status: typeof item.status === "string" ? item.status : "resolved",
      severity: typeof item.severity === "string" ? item.severity : "minor",
      title: normalizeLocalizedText(item.title),
      description: normalizeLocalizedText(item.description ?? item.summary),
      affected: Array.isArray(item.affected)
        ? item.affected.filter((id) => typeof id === "string")
        : [],
    };
    const link = safeHttpUrl(item.link);
    if (link !== "") {
      entry.link = link;
    }
    normalized.push(entry);
  }
  normalized.sort((a, b) => {
    const ta = Date.parse(a.date);
    const tb = Date.parse(b.date);
    return (Number.isFinite(tb) ? tb : 0) - (Number.isFinite(ta) ? ta : 0);
  });
  return normalized;
}

// formatUtc 输出 UTC 时间字符串 / format an ISO timestamp in UTC
function formatUtc(iso) {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) {
    return "\u2014";
  }
  const date = new Date(ms);
  const pad = (n) => String(n).padStart(2, "0");
  return (
    `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-` +
    `${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:` +
    `${pad(date.getUTCMinutes())} UTC`
  );
}

// formatUptime 格式化百分比，无数据时返回占位符 / format percent or placeholder
function formatUptime(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "\u2014";
  }
  return `${value.toFixed(2).replace(/\.?0+$/, "")}%`;
}

// formatLatency 格式化延迟毫秒 / format latency in milliseconds
function formatLatency(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "\u2014";
  }
  return `${Math.round(value)} ms`;
}

// buildUptimeBar 生成覆盖最近 90 天的状态条 / build the trailing 90-day bar
function buildUptimeBar(daily, nowIso) {
  const nowMs = Date.parse(nowIso);
  const safeNowMs = Number.isFinite(nowMs) ? nowMs : Date.now();
  const nowDate = new Date(safeNowMs);
  const endOfTodayUtc = Date.UTC(
    nowDate.getUTCFullYear(),
    nowDate.getUTCMonth(),
    nowDate.getUTCDate()
  );
  const dailyMap = daily && typeof daily === "object" ? daily : {};
  const cells = [];

  for (let offset = MAX_DAILY_DAYS - 1; offset >= 0; offset -= 1) {
    const date = new Date(endOfTodayUtc - offset * DAY_MS)
      .toISOString()
      .slice(0, 10);
    const bucket = dailyMap[date];
    const total =
      bucket && Number.isFinite(bucket.total) ? bucket.total : 0;
    const up = bucket && Number.isFinite(bucket.up) ? bucket.up : 0;

    let level = "empty";
    let tooltip = `${date}: n/a`;
    if (total > 0) {
      const ratio = up / total;
      level = ratio === 1 ? "up" : ratio >= 0.9 ? "partial" : "down";
      tooltip = `${date}: ${Math.round(ratio * 100)}% (${up}/${total})`;
    }

    cells.push(
      `<span class="bar-cell ${level}" title="${escapeHtml(tooltip)}"></span>`
    );
  }

  return cells.join("");
}

// serviceNameHtml 输出可切换语言的服务名称 / render a language-switchable name
function localizedSpan(en, zh) {
  return (
    `<span data-en="${escapeHtml(en)}" data-zh="${escapeHtml(zh)}">` +
    `${escapeHtml(en)}</span>`
  );
}

// renderServiceCard 渲染单个服务卡片 / render one service card
function renderServiceCard(target, targetState, nowIso) {
  const status = normalizeStatus(targetState?.status);
  const uptime = computeUptime(targetState, nowIso);
  const checkedAt =
    typeof targetState?.checkedAt === "string"
      ? targetState.checkedAt
      : null;
  const latency = formatLatency(targetState?.latencyMs);
  const uptime24 = formatUptime(uptime.uptime24h);
  const uptime90 = formatUptime(uptime.uptime90d);
  const checkedHtml = checkedAt
    ? `<time datetime="${escapeHtml(checkedAt)}">${escapeHtml(formatUtc(checkedAt))}</time>`
    : "\u2014";
  const safeUrl = safeHttpUrl(target.url);

  return [
    `<article class="card service-card" data-service="${escapeHtml(target.id)}">`,
    `<div class="service-head">`,
    `<div class="service-title">`,
    `<h3>${localizedSpan(target.name, target.nameZh)}</h3>`,
    safeUrl !== ""
      ? `<a class="service-url" href="${escapeHtml(safeUrl)}"${externalLinkAttributes(safeUrl)}>${escapeHtml(safeUrl)}</a>`
      : "",
    `</div>`,
    `<span class="badge status-${status}" data-i18n="status.${status}">${escapeHtml(t(`status.${status}`))}</span>`,
    `</div>`,
    `<dl class="metrics">`,
    `<div class="metric"><dt data-i18n="service.latency">${escapeHtml(t("service.latency"))}</dt><dd>${escapeHtml(latency)}</dd></div>`,
    `<div class="metric"><dt data-i18n="service.checked">${escapeHtml(t("service.checked"))}</dt><dd>${checkedHtml}</dd></div>`,
    `<div class="metric"><dt data-i18n="service.uptime24">${escapeHtml(t("service.uptime24"))}</dt><dd>${escapeHtml(uptime24)}</dd></div>`,
    `<div class="metric"><dt data-i18n="service.uptime90">${escapeHtml(t("service.uptime90"))}</dt><dd>${escapeHtml(uptime90)}</dd></div>`,
    `</dl>`,
    `<div class="uptime-block">`,
    `<p class="uptime-label"><span data-i18n="service.history">${escapeHtml(t("service.history"))}</span><span>${escapeHtml(uptime90)}</span></p>`,
    `<div class="uptime-bar" role="img" aria-label="${escapeHtml(t("service.history"))}" data-i18n-aria="service.history">`,
    buildUptimeBar(targetState?.daily, nowIso),
    `</div>`,
    `</div>`,
    `</article>`,
  ].join("");
}

// incidentBadgeClass 将事件状态映射到配色 / map incident status to badge class
function incidentBadgeClass(status) {
  switch (status) {
    case "resolved":
    case "completed":
      return "status-operational";
    case "investigating":
    case "identified":
      return "status-outage";
    case "monitoring":
      return "status-degraded";
    default:
      return "status-unknown";
  }
}

// renderIncident 渲染单条公开事件 / render one public incident entry
function renderIncident(incident) {
  const statusKey = `incidents.status.${incident.status}`;
  const severityKey = `incidents.severity.${incident.severity}`;
  const statusLabel = Object.prototype.hasOwnProperty.call(EN, statusKey)
    ? t(statusKey)
    : incident.status;
  const severityLabel = Object.prototype.hasOwnProperty.call(EN, severityKey)
    ? t(severityKey)
    : incident.severity;
  const affectedHtml = incident.affected
    .map((id) => {
      const target = TARGETS.find((item) => item.id === id);
      return target
        ? localizedSpan(target.name, target.nameZh)
        : escapeHtml(id);
    })
    .join(", ");
  const linkHtml = incident.link
    ? `<p class="incident-link"><a href="${escapeHtml(incident.link)}"${externalLinkAttributes(incident.link)}>${escapeHtml(t("incidents.details"))}</a></p>`
    : "";

  return [
    `<article class="card incident-card">`,
    `<div class="incident-head">`,
    `<span class="badge ${incidentBadgeClass(incident.status)} ${Object.prototype.hasOwnProperty.call(EN, statusKey) ? "" : "no-dot"}"${Object.prototype.hasOwnProperty.call(EN, statusKey) ? ` data-i18n="${escapeHtml(statusKey)}"` : ""}>${escapeHtml(statusLabel)}</span>`,
    `<span class="incident-severity"${Object.prototype.hasOwnProperty.call(EN, severityKey) ? ` data-i18n="${escapeHtml(severityKey)}"` : ""}>${escapeHtml(severityLabel)}</span>`,
    `<time datetime="${escapeHtml(incident.date)}">${escapeHtml(formatUtc(incident.date))}</time>`,
    `</div>`,
    `<h3 data-en="${escapeHtml(incident.title.en)}" data-zh="${escapeHtml(incident.title["zh-CN"])}">${escapeHtml(incident.title.en)}</h3>`,
    `<p class="incident-desc" data-en="${escapeHtml(incident.description.en)}" data-zh="${escapeHtml(incident.description["zh-CN"])}">${escapeHtml(incident.description.en)}</p>`,
    incident.affected.length > 0
      ? `<p class="incident-meta"><span data-i18n="incidents.affected">${escapeHtml(t("incidents.affected"))}</span>: ${affectedHtml}</p>`
      : "",
    linkHtml,
    `</article>`,
  ].join("");
}

const FAVICON_DATA_URI =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 256 256'%3E%3Cdefs%3E%3Cmask id='b'%3E%3Crect width='256' height='256' fill='%23fff'/%3E%3Ccircle cx='160' cy='104' r='72' fill='%23000'/%3E%3C/mask%3E%3C/defs%3E%3Ccircle cx='118' cy='144' r='88' fill='%23000000' mask='url(%23b)'/%3E%3Cpath fill='%23000000' d='M161.4 132.9 L241.2 36.1 L239.1 33.9 L134.6 103.1Z'/%3E%3C/svg%3E";

const BRAND_MARK_SVG = `<svg class="brand-mark" viewBox="0 0 256 256" width="28" height="28" aria-hidden="true">
<defs>
<mask id="brand-bite">
<rect width="256" height="256" fill="#fff"/>
<circle cx="160" cy="104" r="72" fill="#000"/>
</mask>
</defs>
<circle cx="118" cy="144" r="88" fill="currentColor" mask="url(#brand-bite)"/>
<path fill="currentColor" d="M161.4 132.9 L241.2 36.1 L239.1 33.9 L134.6 103.1Z"/>
</svg>`;

const FOOTER_MARK_SVG = `<svg viewBox="0 0 256 256" width="20" height="20" aria-hidden="true">
<defs>
<mask id="footer-bite">
<rect width="256" height="256" fill="#fff"/>
<circle cx="160" cy="104" r="72" fill="#000"/>
</mask>
</defs>
<circle cx="118" cy="144" r="88" fill="currentColor" mask="url(#footer-bite)"/>
<path fill="currentColor" d="M161.4 132.9 L241.2 36.1 L239.1 33.9 L134.6 103.1Z"/>
</svg>`;

const PAGE_STYLES = `
:root,
[data-theme="light"] {
  color-scheme: light;
  --font-sans: "Helvetica Neue", Helvetica, Arial, "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif;
  --font-mono: ui-monospace, "SFMono-Regular", Menlo, Consolas, "Liberation Mono", monospace;
  --bg: #ffffff;
  --fg: #000000;
  --muted: #4a4a4a;
  --rule: #d4d4d4;
  --border: #d4d4d4;
  --border-strong: #000000;
  --accent: #0057b8;
  --accent-contrast: #ffffff;
  --hover: #f0f0f0;
  --header-bg: #ffffff;
  --surface: #ffffff;
  --surface-subtle: #f4f4f4;
  --grid-line: transparent;
  --focus-ring: #0057b8;
  --page-width: 1200px;
  --gutter: 24px;
  --status-ok: #1a7f37;
  --status-ok-soft: rgba(26, 127, 55, 0.12);
  --status-warn: #9a6700;
  --status-warn-soft: rgba(154, 103, 0, 0.14);
  --status-down: #cf222e;
  --status-down-soft: rgba(207, 34, 46, 0.12);
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
    color-scheme: dark;
    --bg: #0a0a0a;
    --fg: #f5f5f5;
    --muted: #a3a3a3;
    --rule: #262626;
    --border: #262626;
    --border-strong: #f5f5f5;
    --accent: #4da3ff;
    --accent-contrast: #0a0a0a;
    --hover: #171717;
    --header-bg: #0a0a0a;
    --surface: #0a0a0a;
    --surface-subtle: #141414;
    --grid-line: transparent;
    --focus-ring: #4da3ff;
    --status-ok: #3fb950;
    --status-ok-soft: rgba(63, 185, 80, 0.16);
    --status-warn: #d29922;
    --status-warn-soft: rgba(210, 153, 34, 0.16);
    --status-down: #f85149;
    --status-down-soft: rgba(248, 81, 73, 0.16);
  }
}

[data-theme="dark"] {
  color-scheme: dark;
  --bg: #0a0a0a;
  --fg: #f5f5f5;
  --muted: #a3a3a3;
  --rule: #262626;
  --border: #262626;
  --border-strong: #f5f5f5;
  --accent: #4da3ff;
  --accent-contrast: #0a0a0a;
  --hover: #171717;
  --header-bg: #0a0a0a;
  --surface: #0a0a0a;
  --surface-subtle: #141414;
  --grid-line: transparent;
  --focus-ring: #4da3ff;
  --status-ok: #3fb950;
  --status-ok-soft: rgba(63, 185, 80, 0.16);
  --status-warn: #d29922;
  --status-warn-soft: rgba(210, 153, 34, 0.16);
  --status-down: #f85149;
  --status-down-soft: rgba(248, 81, 73, 0.16);
}

*,
*::before,
*::after {
  box-sizing: border-box;
}

html {
  -webkit-text-size-adjust: 100%;
  scroll-behavior: smooth;
  scroll-padding-top: 5.5rem;
}

body {
  margin: 0;
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  background-color: var(--bg);
  background-image: linear-gradient(to right, var(--grid-line) 1px, transparent 1px);
  color: var(--fg);
  font-family: var(--font-sans);
  font-size: 15px;
  font-weight: 400;
  line-height: 1.65;
  letter-spacing: 0;
  text-rendering: optimizeLegibility;
}

img,
svg {
  display: block;
  max-width: 100%;
}

a {
  color: var(--accent);
  text-decoration: none;
  text-underline-offset: 0.18em;
}

a:hover {
  color: var(--accent);
  text-decoration: underline;
}

:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 3px;
  border-radius: 0;
}

::selection {
  background: var(--accent);
  color: var(--accent-contrast);
}

.skip-link {
  position: absolute;
  top: -100%;
  left: var(--gutter);
  z-index: 100;
  padding: 8px 16px;
  border-radius: 0;
  background: var(--fg);
  color: var(--bg);
  font-size: 13px;
  font-weight: 700;
}

.skip-link:focus {
  top: 16px;
  color: var(--bg);
  text-decoration: none;
}

.site-header {
  position: sticky;
  top: 0;
  z-index: 50;
  background: var(--header-bg);
  border-bottom: 1px solid var(--rule);
}

.header-inner {
  width: 100%;
  max-width: var(--page-width);
  margin: 0 auto;
  padding: 12px var(--gutter);
  display: flex;
  align-items: center;
  gap: 12px 20px;
  flex-wrap: nowrap;
}

.brand {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 10px;
  color: var(--fg);
  font-weight: 700;
  font-size: 15px;
  letter-spacing: 0;
  line-height: 1.2;
  white-space: nowrap;
}

.brand:hover {
  color: var(--fg);
  text-decoration: none;
}

.brand-title {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.brand-mark {
  width: 28px;
  height: 28px;
  flex: none;
  color: var(--fg);
}

.brand-badge {
  color: var(--muted);
  font-family: var(--font-mono);
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.04em;
  line-height: 1.2;
  white-space: nowrap;
}

.site-nav {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-left: auto;
  flex: none;
  flex-wrap: nowrap;
  min-width: 0;
}

.site-nav a {
  display: inline-flex;
  align-items: center;
  white-space: nowrap;
  padding: 6px 8px;
  border-radius: 0;
  color: var(--fg);
  font-size: 15px;
  font-weight: 400;
  line-height: 1.2;
  transition: color 200ms ease;
}

.site-nav a:hover {
  color: var(--accent);
  text-decoration: none;
}

.header-controls {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 8px;
}

.lang-select,
.theme-toggle {
  height: 2.25rem;
  border: 1px solid var(--rule);
  border-radius: 0;
  background: transparent;
  color: var(--fg);
  font: inherit;
  font-size: 13px;
  font-weight: 400;
  transition: border-color 200ms ease, background-color 200ms ease;
}

.lang-select {
  padding: 0 10px;
  cursor: pointer;
}

.lang-select:hover,
.theme-toggle:hover {
  border-color: var(--fg);
  background: var(--hover);
}

.theme-toggle {
  width: 2.25rem;
  padding: 0;
  display: inline-grid;
  place-items: center;
  cursor: pointer;
}

.theme-toggle svg {
  width: 1.05rem;
  height: 1.05rem;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.5;
  stroke-linecap: square;
  stroke-linejoin: miter;
}

.theme-toggle .icon-sun {
  display: none;
}

.theme-toggle .icon-moon {
  display: block;
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) .theme-toggle .icon-sun {
    display: block;
  }

  :root:not([data-theme="light"]) .theme-toggle .icon-moon {
    display: none;
  }
}

[data-theme="dark"] .theme-toggle .icon-sun {
  display: block;
}

[data-theme="dark"] .theme-toggle .icon-moon {
  display: none;
}

[data-theme="light"] .theme-toggle .icon-sun {
  display: none;
}

[data-theme="light"] .theme-toggle .icon-moon {
  display: block;
}

main {
  flex: 1;
  width: 100%;
  max-width: var(--page-width);
  margin: 0 auto;
  padding: 0 var(--gutter) 96px;
}

section {
  padding: 72px 0 0;
}

.hero {
  padding-top: 80px;
}

.eyebrow {
  display: inline-flex;
  align-items: center;
  margin: 0 0 16px;
  color: var(--fg);
  font-size: 11px;
  font-weight: 700;
  line-height: 1.3;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.eyebrow::after {
  content: "";
  width: 24px;
  height: 1px;
  margin-left: 12px;
  background: var(--fg);
  flex: none;
}

h1,
h2,
h3 {
  margin: 0;
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: 0;
}

.hero h1 {
  font-size: clamp(36px, 4vw, 52px);
}

h2 {
  font-size: 32px;
}

h3 {
  font-size: 18px;
}

p {
  margin: 0;
}

.lead,
.section-desc {
  color: var(--fg);
  font-size: 15px;
  font-weight: 400;
  line-height: 1.65;
  letter-spacing: 0;
}

.hero .lead {
  max-width: 44rem;
  margin-top: 18px;
  font-size: 18px;
}

.section-head {
  margin-bottom: 28px;
}

.section-kicker {
  display: inline-flex;
  align-items: center;
  margin: 0 0 16px;
  color: var(--fg);
  font-size: 11px;
  font-weight: 700;
  line-height: 1.3;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.section-kicker::after {
  content: "";
  width: 24px;
  height: 1px;
  margin-left: 12px;
  background: var(--fg);
}

.section-desc {
  margin-top: 12px;
  color: var(--muted);
}

.status-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px 16px;
  margin-top: 28px;
  padding: 16px 20px;
  border: 1px solid var(--rule);
  border-left: 4px solid var(--status-color, var(--accent));
  border-radius: 0;
  background: var(--bg);
}

.status-banner.status-operational {
  --status-color: var(--status-ok);
  --status-soft: var(--status-ok-soft);
}

.status-banner.status-degraded {
  --status-color: var(--status-warn);
  --status-soft: var(--status-warn-soft);
}

.status-banner.status-outage {
  --status-color: var(--status-down);
  --status-soft: var(--status-down-soft);
}

.status-banner.status-unknown {
  --status-color: var(--muted);
  --status-soft: var(--surface-subtle);
}

.status-dot {
  width: 10px;
  height: 10px;
  flex: none;
  border-radius: 0;
  background: var(--status-color, var(--muted));
}

.status-banner-copy {
  min-width: 0;
  flex: 1 1 16rem;
}

.status-banner-title {
  font-weight: 700;
}

.status-banner-desc {
  color: var(--muted);
  font-size: 14px;
}

.status-banner-updated {
  color: var(--muted);
  font-family: var(--font-mono);
  font-size: 12px;
  white-space: nowrap;
}

.services-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px var(--gutter);
}

.card {
  position: relative;
  padding: 20px;
  border: 1px solid var(--rule);
  border-radius: 0;
  background: var(--bg);
  transition: border-color 200ms ease, background-color 200ms ease;
}

.card:hover {
  border-color: var(--border-strong);
  background: var(--hover);
}

.service-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px 16px;
  flex-wrap: wrap;
}

.service-title {
  min-width: 0;
}

.service-url {
  display: inline-block;
  margin-top: 4px;
  color: var(--muted);
  font-family: var(--font-mono);
  font-size: 12px;
  overflow-wrap: anywhere;
}

.service-url:hover {
  color: var(--accent);
}

.badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 8px;
  border: 1px solid transparent;
  border-radius: 0;
  background: var(--surface-subtle);
  color: var(--muted);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.04em;
  white-space: nowrap;
}

.badge::before {
  content: "";
  width: 6px;
  height: 6px;
  flex: none;
  border-radius: 0;
  background: currentColor;
}

.badge.no-dot::before {
  display: none;
}

.badge.status-operational {
  background: var(--status-ok-soft);
  color: var(--status-ok);
}

.badge.status-degraded {
  background: var(--status-warn-soft);
  color: var(--status-warn);
}

.badge.status-outage {
  background: var(--status-down-soft);
  color: var(--status-down);
}

.badge.status-unknown {
  background: var(--surface-subtle);
  color: var(--muted);
}

.metrics {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 16px;
  margin: 16px 0 0;
}

.metric dt {
  color: var(--muted);
  font-size: 12px;
}

.metric dd {
  margin: 2px 0 0;
  color: var(--fg);
  font-family: var(--font-mono);
  font-size: 13px;
}

.uptime-block {
  margin-top: 16px;
}

.uptime-label {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 6px;
  color: var(--muted);
  font-size: 12px;
}

.uptime-bar {
  display: grid;
  grid-template-columns: repeat(90, minmax(0, 1fr));
  gap: 1px;
  height: 22px;
  padding: 2px;
  border: 1px solid var(--rule);
  border-radius: 0;
  background: var(--surface-subtle);
}

.bar-cell {
  border-radius: 0;
  background: transparent;
}

.bar-cell.up {
  background: var(--status-ok);
}

.bar-cell.partial {
  background: var(--status-warn);
}

.bar-cell.down {
  background: var(--status-down);
}

.bar-cell.empty {
  background: var(--rule);
}

.incident-list {
  display: grid;
  gap: 16px;
}

.incident-card:hover {
  border-color: var(--rule);
  background: var(--bg);
}

.incident-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  margin-bottom: 10px;
}

.incident-severity {
  color: var(--muted);
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.incident-head time {
  margin-left: auto;
  color: var(--muted);
  font-family: var(--font-mono);
  font-size: 12px;
}

.incident-card h3 {
  font-size: 18px;
}

.incident-desc {
  margin-top: 8px;
  color: var(--muted);
  font-size: 14px;
  white-space: pre-line;
}

.incident-meta {
  margin-top: 10px;
  color: var(--muted);
  font-size: 13px;
}

.incident-link {
  margin-top: 10px;
  font-size: 13px;
  font-weight: 700;
}

.empty-state {
  padding: 20px;
  border: 1px solid var(--rule);
  border-radius: 0;
  color: var(--muted);
  font-size: 14px;
}

.site-footer {
  border-top: 1px solid var(--rule);
  background: var(--bg);
}

.footer-inner {
  width: 100%;
  max-width: var(--page-width);
  margin: 0 auto;
  padding: 14px var(--gutter);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 11px 16px;
}

.footer-mark {
  display: inline-flex;
  flex: none;
  color: var(--fg);
}

.footer-mark:hover {
  color: var(--fg);
  text-decoration: none;
}

.footer-mark svg {
  width: 20px;
  height: 20px;
}

.footer-copy {
  margin: 0;
  flex: none;
  color: var(--fg);
  font-size: 13px;
  font-weight: 400;
  line-height: 1.4;
  white-space: nowrap;
}

.footer-nav {
  display: contents;
}

.footer-nav a {
  color: var(--fg);
  font-size: 13px;
  font-weight: 400;
  line-height: 1.4;
  white-space: nowrap;
  transition: color 200ms ease;
}

.footer-nav a:hover,
.footer-nav a[aria-current="page"] {
  color: var(--accent);
  text-decoration: none;
}

@media (max-width: 900px) {
  .services-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 720px) {
  .header-inner {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    padding: 10px 16px;
    gap: 8px 12px;
  }

  .brand {
    grid-column: 1;
    grid-row: 1;
    min-width: 0;
    gap: 8px;
  }

  .site-nav {
    grid-column: 1 / -1;
    grid-row: 2;
    width: 100%;
    min-width: 0;
    margin-left: 0;
    gap: 2px;
    overflow-x: auto;
    scrollbar-width: none;
  }

  .site-nav::-webkit-scrollbar {
    display: none;
  }

  .site-nav a {
    white-space: nowrap;
    padding: 6px 6px;
    font-size: 13px;
  }

  .header-controls {
    grid-column: 2;
    grid-row: 1;
    margin-left: 0;
    gap: 6px;
  }

  main {
    padding: 0 16px 64px;
  }

  section {
    padding-top: 48px;
  }

  .hero {
    padding-top: 40px;
  }

  .status-banner-updated {
    white-space: normal;
  }

  .footer-inner {
    padding: 14px 16px;
  }
}

@media (max-width: 420px) {
  .brand-title {
    font-size: 14px;
  }

  .brand-badge {
    display: none;
  }

  .brand-mark {
    width: 24px;
    height: 24px;
  }

  .lang-select,
  .theme-toggle {
    height: 2rem;
  }

  .lang-select {
    padding: 0 6px;
    font-size: 12px;
  }

  .theme-toggle {
    width: 2rem;
  }

  .metrics {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (prefers-reduced-motion: reduce) {
  html {
    scroll-behavior: auto;
  }

  *,
  *::before,
  *::after {
    transition-duration: 0.01ms !important;
    animation-duration: 0.01ms !important;
  }
}
`;

// renderStatusPage 渲染完整状态页 HTML / render the complete status page HTML
export function renderStatusPage({ state = null, incidents = [], nowIso } = {}) {
  const now =
    typeof nowIso === "string" && Number.isFinite(Date.parse(nowIso))
      ? nowIso
      : new Date().toISOString();
  const safeState = state && typeof state === "object" ? state : null;
  const targets =
    safeState && safeState.targets && typeof safeState.targets === "object"
      ? safeState.targets
      : {};
  const overall = computeOverallStatus(safeState);
  const updatedAt =
    typeof safeState?.updatedAt === "string" ? safeState.updatedAt : null;
  const updatedHtml = updatedAt
    ? `<time datetime="${escapeHtml(updatedAt)}">${escapeHtml(formatUtc(updatedAt))}</time>`
    : `<span data-i18n="banner.never">${escapeHtml(t("banner.never"))}</span>`;

  const serviceCards = TARGETS.map((target) =>
    renderServiceCard(target, targets[target.id] || null, now)
  ).join("");

  const normalizedIncidents = normalizeIncidents(incidents);
  const incidentsHtml =
    normalizedIncidents.length === 0
      ? `<p class="empty-state" data-i18n="incidents.empty">${escapeHtml(t("incidents.empty"))}</p>`
      : `<div class="incident-list">${normalizedIncidents
          .map((incident) => renderIncident(incident))
          .join("")}</div>`;

  const translationsJson = safeJsonForScript(TRANSLATIONS);

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(t("meta.title"))}</title>
<meta name="description" content="${escapeHtml(t("meta.description"))}">
<meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0a0a0a" media="(prefers-color-scheme: dark)">
<link rel="icon" type="image/svg+xml" href="${FAVICON_DATA_URI}">
<script defer src="https://stats.ofqfw.org/script.js" data-website-id="90f251c2-b157-4a75-9b37-d1485bef8d38" data-domains="status.ofqfw.org"></script>
<script>
(function () {
  try {
    var saved = localStorage.getItem("of_theme");
    if (saved === "light" || saved === "dark") {
      document.documentElement.setAttribute("data-theme", saved);
    }
  } catch (e) {}
})();
</script>
<style>${PAGE_STYLES}</style>
</head>
<body>
<a class="skip-link" href="#main" data-i18n="skip">${escapeHtml(t("skip"))}</a>

<header class="site-header">
  <div class="header-inner">
    <a class="brand" href="https://www.ofqfw.org/" aria-label="Omnidirectional Foundation">
      ${BRAND_MARK_SVG}
      <span class="brand-title">Omnidirectional Foundation</span>
    </a>

    <nav class="site-nav" aria-label="Status">
      <a href="#services" data-i18n="nav.services">${escapeHtml(t("nav.services"))}</a>
      <a href="#incidents" data-i18n="nav.incidents">${escapeHtml(t("nav.incidents"))}</a>
      <a href="/status.json">status.json</a>
    </nav>

    <div class="header-controls">
      <select id="lang-select" class="lang-select" aria-label="${escapeHtml(t("lang.label"))}" data-i18n-aria="lang.label">
        <option value="en">English</option>
        <option value="zh-CN">简体中文</option>
      </select>
      <button id="theme-toggle" class="theme-toggle" type="button" aria-label="${escapeHtml(t("theme.label"))}" data-i18n-aria="theme.label">
        <svg class="icon-moon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11Z"></path>
        </svg>
        <svg class="icon-sun" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <circle cx="12" cy="12" r="4"></circle>
          <path d="M12 2v2.5M12 19.5V22M4.93 4.93l1.77 1.77M17.3 17.3l1.77 1.77M2 12h2.5M19.5 12H22M4.93 19.07l1.77-1.77M17.3 6.7l1.77-1.77"></path>
        </svg>
      </button>
    </div>
  </div>
</header>

<main id="main">
  <section class="hero" aria-labelledby="status-title">
    <p class="eyebrow" data-i18n="hero.kicker">${escapeHtml(t("hero.kicker"))}</p>
    <h1 id="status-title" data-i18n="hero.title">${escapeHtml(t("hero.title"))}</h1>
    <p class="lead" data-i18n="hero.lead">${escapeHtml(t("hero.lead"))}</p>

    <div class="status-banner status-${overall}" role="status">
      <span class="status-dot" aria-hidden="true"></span>
      <div class="status-banner-copy">
        <p class="status-banner-title" data-i18n="banner.${overall}.title">${escapeHtml(t(`banner.${overall}.title`))}</p>
        <p class="status-banner-desc" data-i18n="banner.${overall}.desc">${escapeHtml(t(`banner.${overall}.desc`))}</p>
      </div>
      <p class="status-banner-updated"><span data-i18n="banner.updated">${escapeHtml(t("banner.updated"))}</span>: ${updatedHtml}</p>
    </div>
  </section>

  <section id="services" aria-labelledby="services-heading">
    <div class="section-head">
      <span class="section-kicker" data-i18n="services.kicker">${escapeHtml(t("services.kicker"))}</span>
      <h2 id="services-heading" data-i18n="services.heading">${escapeHtml(t("services.heading"))}</h2>
      <p class="section-desc" data-i18n="services.desc">${escapeHtml(t("services.desc"))}</p>
    </div>
    <div class="services-grid">
      ${serviceCards}
    </div>
  </section>

  <section id="incidents" aria-labelledby="incidents-heading">
    <div class="section-head">
      <span class="section-kicker" data-i18n="incidents.kicker">${escapeHtml(t("incidents.kicker"))}</span>
      <h2 id="incidents-heading" data-i18n="incidents.heading">${escapeHtml(t("incidents.heading"))}</h2>
      <p class="section-desc" data-i18n="incidents.desc">${escapeHtml(t("incidents.desc"))}</p>
    </div>
    ${incidentsHtml}
  </section>
</main>

<footer class="site-footer">
  <div class="footer-inner">
    <a class="footer-mark" href="https://www.ofqfw.org/" aria-label="Omnidirectional Foundation home">
      ${FOOTER_MARK_SVG}
    </a>
    <p class="footer-copy">&copy; 2027 Omnidirectional Foundation</p>
    <nav class="footer-nav" aria-label="Sites" data-i18n-aria="footer.nav">
      <a href="https://www.ofqfw.org/" data-i18n="nav.portal">${escapeHtml(t("nav.portal"))}</a>
      <a href="https://docs.ofqfw.org/" data-i18n="nav.docs">${escapeHtml(t("nav.docs"))}</a>
      <a href="https://code.ofqfw.org/" data-i18n="nav.code">${escapeHtml(t("nav.code"))}</a>
      <a href="https://dl.ofqfw.org/" data-i18n="nav.downloads">${escapeHtml(t("nav.downloads"))}</a>
      <a href="https://play.ofqfw.org/" data-i18n="nav.playground">${escapeHtml(t("nav.playground"))}</a>
      <a href="https://blog.ofqfw.org/" data-i18n="nav.blog">${escapeHtml(t("nav.blog"))}</a>
      <a href="https://changelog.ofqfw.org/" data-i18n="nav.changelog">${escapeHtml(t("nav.changelog"))}</a>
      <a href="https://discuss.ofqfw.org/" data-i18n="footer.discussions">${escapeHtml(t("footer.discussions"))}</a>
      <a href="https://status.ofqfw.org/" data-i18n="nav.status" aria-current="page">${escapeHtml(t("nav.status"))}</a>
      <a href="https://security.ofqfw.org/" data-i18n="nav.security">${escapeHtml(t("nav.security"))}</a>
      <a href="https://burryn.ofqfw.org/" data-i18n="nav.burryn">${escapeHtml(t("nav.burryn"))}</a>
      <a href="https://t.me/omnidirect_org" target="_blank" rel="noopener noreferrer" data-i18n="footer.telegram">${escapeHtml(t("footer.telegram"))}</a>
      <a href="/status.json">/status.json</a>
    </nav>
  </div>
</footer>

<script>
(function () {
  "use strict";
  var TRANSLATIONS = ${translationsJson};

  function preferredLang() {
    try {
      var saved = localStorage.getItem("of_lang");
      if (saved === "en" || saved === "zh-CN") {
        return saved;
      }
    } catch (e) {}
    var candidates = [];
    if (typeof navigator !== "undefined") {
      var languages = navigator.languages;
      if (languages && languages.length) {
        for (var i = 0; i < languages.length; i += 1) {
          candidates.push(languages[i]);
        }
      }
      if (navigator.language) {
        candidates.push(navigator.language);
      }
    }
    for (var j = 0; j < candidates.length; j += 1) {
      var tag = String(candidates[j] || "").toLowerCase();
      if (tag.indexOf("zh") === 0) {
        return "zh-CN";
      }
    }
    return "en";
  }

  function applyLang(lang) {
    var dict = TRANSLATIONS[lang] || TRANSLATIONS.en;
    document.documentElement.lang = lang;
    document.title = dict["meta.title"];
    var desc = document.querySelector('meta[name="description"]');
    if (desc) {
      desc.setAttribute("content", dict["meta.description"]);
    }
    var nodes = document.querySelectorAll("[data-i18n]");
    for (var i = 0; i < nodes.length; i += 1) {
      var key = nodes[i].getAttribute("data-i18n");
      if (Object.prototype.hasOwnProperty.call(dict, key)) {
        nodes[i].textContent = dict[key];
      }
    }
    var localized = document.querySelectorAll("[data-en][data-zh]");
    for (var j = 0; j < localized.length; j += 1) {
      localized[j].textContent = lang === "zh-CN"
        ? localized[j].getAttribute("data-zh")
        : localized[j].getAttribute("data-en");
    }
    var ariaNodes = document.querySelectorAll("[data-i18n-aria]");
    for (var k = 0; k < ariaNodes.length; k += 1) {
      var ariaKey = ariaNodes[k].getAttribute("data-i18n-aria");
      if (Object.prototype.hasOwnProperty.call(dict, ariaKey)) {
        ariaNodes[k].setAttribute("aria-label", dict[ariaKey]);
      }
    }
    var select = document.getElementById("lang-select");
    if (select) {
      select.value = lang;
    }
  }

  var select = document.getElementById("lang-select");
  if (select) {
    select.addEventListener("change", function () {
      try {
        localStorage.setItem("of_lang", select.value);
      } catch (e) {}
      applyLang(select.value);
    });
  }
  applyLang(preferredLang());

  var toggle = document.getElementById("theme-toggle");
  if (toggle) {
    toggle.addEventListener("click", function () {
      var current = document.documentElement.getAttribute("data-theme");
      if (current !== "light" && current !== "dark") {
        var prefersDark = window.matchMedia &&
          window.matchMedia("(prefers-color-scheme: dark)").matches;
        current = prefersDark ? "dark" : "light";
      }
      var next = current === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      try {
        localStorage.setItem("of_theme", next);
      } catch (e) {}
    });
  }
})();
</script>
</body>
</html>
`;
}
