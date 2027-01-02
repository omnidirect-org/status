// Telegram 通知构造与发送：纯文本英文消息，缺失凭证时优雅跳过。
// Telegram notification builders and sender: plain English text, graceful skip.

import { STATUS_PAGE_URL, TARGETS } from "./config.js";
import { computeOverallStatus, computeUptime } from "./probe.js";

const TELEGRAM_API_BASE = "https://api.telegram.org";

// buildTransitionMessage 生成状态切换通知文本 / build text for a transition notice
export function buildTransitionMessage(transition, checkedAt) {
  const target = TARGETS.find((item) => item.id === transition?.id);
  const name = transition?.name || target?.name || transition?.id || "Unknown service";
  const url = transition?.url || target?.url || "unknown";
  const isRecovered = String(transition?.type || "").toLowerCase() === "recovered";
  const label = isRecovered ? "RECOVERED" : "OUTAGE";
  const detail = describeProbe(transition);
  const timestamp = checkedAt || transition?.checkedAt || new Date().toISOString();

  return [
    `[${label}] ${name}`,
    `URL: ${url}`,
    `Status: ${label}`,
    `Detail: ${detail}`,
    `Checked at: ${timestamp}`,
    `Status page: ${STATUS_PAGE_URL}`,
  ].join("\n");
}

// describeProbe 将探测字段转为简短说明 / summarize probe fields into one detail
function describeProbe(transition) {
  if (typeof transition?.statusCode === "number") {
    return `HTTP ${transition.statusCode}`;
  }
  if (transition?.error === "timeout") {
    return "timeout";
  }
  if (transition?.error === "network_error") {
    return "network error";
  }
  if (typeof transition?.error === "string" && transition.error !== "") {
    return transition.error;
  }
  return transition?.ok === true ? "probe succeeded" : "probe failed";
}

// buildDailyDigestMessage 生成每日汇总消息 / build the optional daily digest text
export function buildDailyDigestMessage(state, nowIso) {
  const nowMs = Date.parse(nowIso);
  const safeNowMs = Number.isFinite(nowMs) ? nowMs : Date.now();
  const date = new Date(safeNowMs).toISOString().slice(0, 10);
  const overall = computeOverallStatus(state);
  const targets =
    state && state.targets && typeof state.targets === "object"
      ? state.targets
      : {};

  const lines = [
    "Omnidirectional Foundation daily status digest",
    `Date: ${date} (UTC)`,
    `Overall: ${overall}`,
    "",
  ];

  for (const target of TARGETS) {
    const targetState = targets[target.id] || null;
    const status = targetState?.status || "unknown";
    const latency =
      typeof targetState?.latencyMs === "number"
        ? `${Math.round(targetState.latencyMs)} ms`
        : "n/a";
    const uptime = computeUptime(targetState, nowIso);
    const uptime24 =
      uptime.uptime24h === null ? "n/a" : `${uptime.uptime24h}%`;
    const uptime90 =
      uptime.uptime90d === null ? "n/a" : `${uptime.uptime90d}%`;
    lines.push(
      `- ${target.name} (${target.url}): ${status}, ` +
        `latency ${latency}, 24h ${uptime24}, 90d ${uptime90}`
    );
  }

  lines.push("", `Status page: ${STATUS_PAGE_URL}`);
  return lines.join("\n");
}

// shouldSendDailyDigest 判断是否应发送当日汇总 / decide whether to send today's digest
export function shouldSendDailyDigest(env, state, nowIso) {
  const raw = env?.DAILY_DIGEST_HOUR_UTC;
  if (raw === undefined || raw === null) {
    return false;
  }
  const text = String(raw).trim();
  if (!/^\d{1,2}$/.test(text)) {
    return false;
  }
  const hour = Number(text);
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) {
    return false;
  }
  const nowMs = Date.parse(nowIso);
  if (!Number.isFinite(nowMs)) {
    return false;
  }
  const date = new Date(nowMs);
  if (date.getUTCHours() !== hour) {
    return false;
  }
  const todayUtc = date.toISOString().slice(0, 10);
  const lastDigestDate =
    state && typeof state === "object" ? state.lastDigestDate : null;
  return lastDigestDate !== todayUtc;
}

// sendTelegramMessage 通过 Bot API 发送纯文本消息 / send a plain-text Bot API message
export async function sendTelegramMessage(
  env,
  text,
  fetchImpl = globalThis.fetch,
  chatIdOverride
) {
  const token =
    typeof env?.TELEGRAM_BOT_TOKEN === "string"
      ? env.TELEGRAM_BOT_TOKEN.trim()
      : "";
  const chatRaw =
    chatIdOverride !== undefined ? chatIdOverride : env?.TELEGRAM_CHAT_ID;
  const chatId =
    typeof chatRaw === "number"
      ? String(chatRaw)
      : typeof chatRaw === "string"
        ? chatRaw.trim()
        : "";

  if (token === "" || chatId === "") {
    console.warn(
      "Telegram notification skipped: TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID is not configured."
    );
    return { sent: false, skipped: true };
  }

  try {
    const response = await fetchImpl(
      `${TELEGRAM_API_BASE}/bot${token}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text,
          disable_web_page_preview: true,
        }),
      }
    );

    if (!response || !response.ok) {
      console.warn(
        `Telegram notification failed with HTTP status ${response?.status ?? "unknown"}.`
      );
      return {
        sent: false,
        skipped: false,
        status: typeof response?.status === "number" ? response.status : null,
      };
    }

    return { sent: true, skipped: false, status: response.status };
  } catch {
    // 通知失败不向外抛错，避免影响状态保存 / never throw, state save must continue
    console.warn("Telegram notification failed: network error.");
    return { sent: false, skipped: false, error: "network_error" };
  }
}
