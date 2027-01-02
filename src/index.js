// 状态与探测处理入口：状态页、JSON 快照、健康检查与定时探测。
// Status and probe handler entry: status page, JSON snapshot, healthz, and scheduled probes.

import { STATE_KV_KEY, TARGETS } from "./config.js";
import {
  applyProbeResults,
  computeOverallStatus,
  computeUptime,
  normalizeStatus,
  probeTarget,
} from "./probe.js";
import {
  buildDailyDigestMessage,
  buildTransitionMessage,
  sendTelegramMessage,
  shouldSendDailyDigest,
} from "./notify.js";
import { normalizeIncidents, renderStatusPage } from "./render.js";
import incidentData from "../data/incidents.json" with { type: "json" };

const HTML_CACHE_CONTROL = "public, max-age=30";
const JSON_CACHE_CONTROL = "public, max-age=30";
const HEALTH_CACHE_CONTROL = "no-store";

const SECURITY_HEADERS = Object.freeze({
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Content-Security-Policy":
    "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline' https://static.cloudflareinsights.com https://stats.ofqfw.org; img-src 'self' data:; connect-src https://cloudflareinsights.com https://stats.ofqfw.org; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
});

// loadState 从状态存储读取快照 / read the state snapshot from the state store
async function loadState(env) {
  if (!env || !env.STATUS_KV || typeof env.STATUS_KV.get !== "function") {
    return null;
  }
  try {
    let value = await env.STATUS_KV.get(STATE_KV_KEY, "json");
    if (typeof value === "string") {
      try {
        value = JSON.parse(value);
      } catch {
        return null;
      }
    }
    return value && typeof value === "object" ? value : null;
  } catch {
    console.warn("Failed to read status state from STATUS_KV.");
    return null;
  }
}

// buildStatusSnapshot 构造只含公开字段的 JSON 快照 / build the public JSON snapshot
export function buildStatusSnapshot(state, nowIso) {
  const safeState = state && typeof state === "object" ? state : null;
  const targets =
    safeState && safeState.targets && typeof safeState.targets === "object"
      ? safeState.targets
      : {};
  const services = TARGETS.map((target) => {
    const targetState = targets[target.id] || null;
    const uptime = computeUptime(targetState, nowIso);
    return {
      id: target.id,
      name: target.name,
      url: target.url,
      status: normalizeStatus(targetState?.status),
      latencyMs:
        typeof targetState?.latencyMs === "number"
          ? Math.round(targetState.latencyMs)
          : null,
      uptime24h: uptime.uptime24h,
      uptime90d: uptime.uptime90d,
      lastChecked:
        typeof targetState?.checkedAt === "string"
          ? targetState.checkedAt
          : null,
    };
  });

  return {
    generatedAt: nowIso,
    overall: computeOverallStatus(safeState),
    services,
    incidents: normalizeIncidents(incidentData),
  };
}

// plainHeaders 生成带安全头的响应头 / build response headers with security headers
function plainHeaders(extra) {
  return { ...SECURITY_HEADERS, ...extra };
}

// notFoundResponse 返回 404 响应 / return the 404 response
function notFoundResponse() {
  return new Response("Not Found", {
    status: 404,
    headers: plainHeaders({
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    }),
  });
}

// methodNotAllowedResponse 返回 405 响应 / return the 405 response
function methodNotAllowedResponse() {
  return new Response("Method Not Allowed", {
    status: 405,
    headers: plainHeaders({
      Allow: "GET",
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    }),
  });
}

// fetch 处理所有 HTTP 请求 / handle every incoming HTTP request
export async function fetch(request, env = {}) {
  let pathname = "/";
  try {
    pathname = new URL(request.url).pathname;
  } catch {
    return notFoundResponse();
  }

  const method = String(request.method || "GET").toUpperCase();
  const isKnownPath =
    pathname === "/" || pathname === "/status.json" || pathname === "/healthz";

  if (method !== "GET") {
    return isKnownPath ? methodNotAllowedResponse() : notFoundResponse();
  }

  if (pathname === "/healthz") {
    return new Response(JSON.stringify({ status: "ok" }), {
      status: 200,
      headers: plainHeaders({
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": HEALTH_CACHE_CONTROL,
      }),
    });
  }

  if (pathname === "/") {
    const state = await loadState(env);
    const nowIso = new Date().toISOString();
    const html = renderStatusPage({
      state,
      incidents: incidentData,
      nowIso,
    });
    return new Response(html, {
      status: 200,
      headers: plainHeaders({
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": HTML_CACHE_CONTROL,
      }),
    });
  }

  if (pathname === "/status.json") {
    const state = await loadState(env);
    const nowIso = new Date().toISOString();
    const snapshot = buildStatusSnapshot(state, nowIso);
    return new Response(JSON.stringify(snapshot, null, 2), {
      status: 200,
      headers: plainHeaders({
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": JSON_CACHE_CONTROL,
        "Access-Control-Allow-Origin": "*",
      }),
    });
  }

  return notFoundResponse();
}

async function sendProbeHeartbeat(env) {
  const url =
    typeof env?.PROBE_HEARTBEAT_URL === "string"
      ? env.PROBE_HEARTBEAT_URL.trim()
      : "";
  if (!url) {
    return;
  }
  try {
    const response = await globalThis.fetch(url, {
      method: "GET",
      signal:
        typeof AbortSignal !== "undefined" &&
        typeof AbortSignal.timeout === "function"
          ? AbortSignal.timeout(10000)
          : undefined,
    });
    if (response && response.ok === false) {
      console.warn(`Probe heartbeat returned HTTP ${response.status}.`);
    }
  } catch {
    console.warn("Failed to send probe heartbeat.");
  }
}

// scheduled 执行探测、发送通知并写入一次状态 / run probes, notify, save state once
export async function scheduled(event, env = {}) {
  const scheduledMs =
    typeof event?.scheduledTime === "number" && Number.isFinite(event.scheduledTime)
      ? event.scheduledTime
      : Date.now();
  const nowIso = new Date(scheduledMs).toISOString();

  if (
    !env ||
    !env.STATUS_KV ||
    typeof env.STATUS_KV.get !== "function" ||
    typeof env.STATUS_KV.put !== "function"
  ) {
    console.warn("STATUS_KV binding is not configured; skipping probe cycle.");
    return;
  }

  const prevState = await loadState(env);

  // 并行探测所有目标 / probe all targets in parallel
  const results = await Promise.all(
    TARGETS.map(async (target) => {
      const result = await probeTarget(target);
      return { id: target.id, ...result };
    })
  );

  const { state, transitions } = applyProbeResults(prevState, results, nowIso);

  for (const transition of transitions) {
    await sendTelegramMessage(
      env,
      buildTransitionMessage(transition, nowIso)
    );
  }

  // 每日汇总只发送到 TELEGRAM_DIGEST_CHAT_ID，绝不回落到公开频道。
  // Daily digest sends only to TELEGRAM_DIGEST_CHAT_ID and never falls back to the public channel.
  if (shouldSendDailyDigest(env, state, nowIso)) {
    const outcome = await sendTelegramMessage(
      env,
      buildDailyDigestMessage(state, nowIso),
      undefined,
      env?.TELEGRAM_DIGEST_CHAT_ID ?? ""
    );
    if (outcome.sent) {
      state.lastDigestDate = nowIso.slice(0, 10);
    }
  }

  // 每次探测周期只写入一次 state:v1 / write state:v1 exactly once per probe run
  let stateWritten = false;
  try {
    await env.STATUS_KV.put(STATE_KV_KEY, JSON.stringify(state));
    stateWritten = true;
  } catch {
    console.error("Failed to write status state to STATUS_KV.");
  }
  if (stateWritten) {
    await sendProbeHeartbeat(env);
  }
}

export default { fetch, scheduled };
