// 探测执行与状态机：发起 HTTP 探测，并按连续失败阈值计算状态变化。
// Probe execution and state machine: run HTTP probes and derive status transitions.

import {
  MAX_DAILY_DAYS,
  MAX_RECENT_SAMPLES,
  OUTAGE_FAILURE_THRESHOLD,
  PROBE_TIMEOUT_MS,
  PROBE_USER_AGENT,
  TARGETS,
  VALID_STATUSES,
} from "./config.js";

const DAY_MS = 24 * 60 * 60 * 1000;

// probeTarget 探测单个目标，2xx/3xx 视为可用 / probe one target, up on 2xx/3xx
export async function probeTarget(
  target,
  fetchImpl = globalThis.fetch,
  timeoutMs = PROBE_TIMEOUT_MS
) {
  const startedAt = Date.now();
  const checkedAt = new Date().toISOString();
  const controller = new AbortController();
  let timer;

  // 超时后主动中止请求，并保证竞速一定结束 / abort on timeout and unblock the race
  const timeoutPromise = new Promise((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve({ timedOut: true });
    }, timeoutMs);
  });

  try {
    const fetchPromise = Promise.resolve()
      .then(() =>
        fetchImpl(target.url, {
          method: "GET",
          redirect: "follow",
          signal: controller.signal,
          headers: {
            "User-Agent": PROBE_USER_AGENT,
            Accept: "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
          },
        })
      )
      .then((response) => ({ response }));

    const outcome = await Promise.race([fetchPromise, timeoutPromise]);
    clearTimeout(timer);

    if (outcome.timedOut) {
      return {
        ok: false,
        statusCode: null,
        latencyMs: Math.max(0, Date.now() - startedAt),
        checkedAt,
        error: "timeout",
      };
    }

    const { response } = outcome;
    const statusCode = typeof response?.status === "number" ? response.status : null;
    const ok = statusCode !== null && statusCode >= 200 && statusCode <= 399;

    // 丢弃响应体以释放连接 / discard the body to release the connection
    if (response?.body && typeof response.body.cancel === "function") {
      try {
        await response.body.cancel();
      } catch {
        // 取消失败不影响探测判定 / cancel failure does not change the verdict
      }
    }

    return {
      ok,
      statusCode,
      latencyMs: Math.max(0, Date.now() - startedAt),
      checkedAt,
      error: ok ? null : `HTTP ${statusCode ?? "unknown"}`,
    };
  } catch (err) {
    const aborted =
      controller.signal.aborted ||
      err?.name === "AbortError" ||
      err?.name === "TimeoutError";
    return {
      ok: false,
      statusCode: null,
      latencyMs: Math.max(0, Date.now() - startedAt),
      checkedAt,
      error: aborted ? "timeout" : "network_error",
    };
  } finally {
    clearTimeout(timer);
  }
}

// normalizeStatus 将任意状态值收敛到公开枚举 / normalize any value to a public status
export function normalizeStatus(status) {
  return VALID_STATUSES.includes(status) ? status : "unknown";
}

// createEmptyState 构造全部目标为 unknown 的初始状态 / build an all-unknown initial state
export function createEmptyState(nowIso = null) {
  const targets = {};
  for (const target of TARGETS) {
    targets[target.id] = {
      status: "unknown",
      ok: null,
      consecutiveFailures: 0,
      statusCode: null,
      latencyMs: null,
      error: null,
      checkedAt: null,
      recent: [],
      daily: {},
    };
  }
  return {
    version: 1,
    updatedAt: nowIso,
    targets,
    lastDigestDate: null,
  };
}

// applyProbeResults 纯函数：合并探测结果并返回新状态与切换事件 / pure state-machine step
export function applyProbeResults(prevState, results, nowIso) {
  const base = prevState && typeof prevState === "object" ? prevState : {};
  const prevTargets =
    base.targets && typeof base.targets === "object" ? base.targets : {};
  const nextTargets = {};

  // 浅拷贝本次未探测的目标，保持对象不可变 / copy untouched targets, keep purity
  for (const [id, targetState] of Object.entries(prevTargets)) {
    nextTargets[id] = targetState;
  }

  const nowMs = Date.parse(nowIso);
  const safeNowMs = Number.isFinite(nowMs) ? nowMs : Date.now();
  const todayUtc = new Date(safeNowMs).toISOString().slice(0, 10);
  const cutoffUtc = new Date(
    safeNowMs - (MAX_DAILY_DAYS - 1) * DAY_MS
  )
    .toISOString()
    .slice(0, 10);

  const transitions = [];

  for (const result of Array.isArray(results) ? results : []) {
    if (!result || typeof result.id !== "string") {
      continue;
    }

    const id = result.id;
    const target = TARGETS.find((item) => item.id === id);
    const prev =
      nextTargets[id] && typeof nextTargets[id] === "object"
        ? nextTargets[id]
        : {};
    const previousStatus = normalizeStatus(prev.status);
    const ok = result.ok === true;
    const prevFailures = Number.isFinite(prev.consecutiveFailures)
      ? prev.consecutiveFailures
      : 0;
    const consecutiveFailures = ok ? 0 : prevFailures + 1;
    const status = ok
      ? "operational"
      : consecutiveFailures < OUTAGE_FAILURE_THRESHOLD
        ? "degraded"
        : "outage";

    // 追加滚动样本窗口，仅保留最近 288 条 / append sample, keep last 288 entries
    const recent =
      Array.isArray(prev.recent) ? [...prev.recent] : [];
    recent.push({
      ok,
      statusCode: typeof result.statusCode === "number" ? result.statusCode : null,
      latencyMs: typeof result.latencyMs === "number" ? result.latencyMs : null,
      checkedAt: nowIso,
    });
    const boundedRecent = recent.slice(-MAX_RECENT_SAMPLES);

    // 累计当日统计并清理窗口外的旧日期 / accumulate today and prune old days
    const daily = {
      ...(prev.daily && typeof prev.daily === "object" ? prev.daily : {}),
    };
    const bucket =
      daily[todayUtc] && typeof daily[todayUtc] === "object"
        ? daily[todayUtc]
        : { up: 0, total: 0 };
    daily[todayUtc] = {
      up: (Number.isFinite(bucket.up) ? bucket.up : 0) + (ok ? 1 : 0),
      total: (Number.isFinite(bucket.total) ? bucket.total : 0) + 1,
    };
    const prunedDaily = pruneDaily(daily, cutoffUtc);

    const statusCode =
      typeof result.statusCode === "number" ? result.statusCode : null;
    const latencyMs =
      typeof result.latencyMs === "number" ? result.latencyMs : null;
    const error =
      typeof result.error === "string"
        ? result.error
        : ok
          ? null
          : statusCode !== null
            ? `HTTP ${statusCode}`
            : "network_error";

    nextTargets[id] = {
      status,
      ok,
      consecutiveFailures,
      statusCode,
      latencyMs,
      error,
      checkedAt: nowIso,
      recent: boundedRecent,
      daily: prunedDaily,
    };

    // 只为进入 outage 或从 outage 恢复生成切换事件 / emit only outage/recovery
    if (previousStatus !== "outage" && status === "outage") {
      transitions.push({
        id,
        name: target?.name || id,
        nameZh: target?.nameZh || target?.name || id,
        url: target?.url || null,
        type: "outage",
        previousStatus,
        status,
        ok,
        statusCode,
        latencyMs,
        error,
        checkedAt: nowIso,
      });
    } else if (previousStatus === "outage" && status === "operational") {
      transitions.push({
        id,
        name: target?.name || id,
        nameZh: target?.nameZh || target?.name || id,
        url: target?.url || null,
        type: "recovered",
        previousStatus,
        status,
        ok,
        statusCode,
        latencyMs,
        error,
        checkedAt: nowIso,
      });
    }
  }

  const nextState = {
    version: 1,
    updatedAt: nowIso,
    targets: nextTargets,
    lastDigestDate:
      typeof base.lastDigestDate === "string" ? base.lastDigestDate : null,
  };

  return { state: nextState, transitions };
}

// pruneDaily 删除早于保留窗口的每日统计键 / drop daily buckets outside the window
function pruneDaily(daily, cutoffUtc) {
  const pruned = {};
  for (const [date, bucket] of Object.entries(daily)) {
    if (date < cutoffUtc) {
      continue;
    }
    if (bucket && typeof bucket === "object") {
      pruned[date] = bucket;
    }
  }
  return pruned;
}

// computeUptime 根据样本与每日统计计算 24 小时/90 天可用率
// computeUptime derives 24h and 90-day uptime from samples and daily buckets
export function computeUptime(targetState, nowIso) {
  const nowMs = Date.parse(nowIso);
  const safeNowMs = Number.isFinite(nowMs) ? nowMs : Date.now();
  const target = targetState && typeof targetState === "object" ? targetState : {};
  const dayCutoffMs = safeNowMs - DAY_MS;
  const dayCutoffUtc = new Date(
    safeNowMs - (MAX_DAILY_DAYS - 1) * DAY_MS
  )
    .toISOString()
    .slice(0, 10);

  let recentTotal = 0;
  let recentUp = 0;
  for (const sample of Array.isArray(target.recent) ? target.recent : []) {
    const sampleMs = Date.parse(sample?.checkedAt);
    if (!Number.isFinite(sampleMs) || sampleMs < dayCutoffMs) {
      continue;
    }
    recentTotal += 1;
    if (sample?.ok === true) {
      recentUp += 1;
    }
  }

  let dailyTotal = 0;
  let dailyUp = 0;
  for (const [date, bucket] of Object.entries(
    target.daily && typeof target.daily === "object" ? target.daily : {}
  )) {
    if (date < dayCutoffUtc) {
      continue;
    }
    const up = Number.isFinite(bucket?.up) ? bucket.up : 0;
    const total = Number.isFinite(bucket?.total) ? bucket.total : 0;
    if (total <= 0) {
      continue;
    }
    dailyTotal += total;
    dailyUp += up;
  }

  return {
    uptime24h: recentTotal > 0 ? roundPercent(recentUp / recentTotal) : null,
    uptime90d: dailyTotal > 0 ? roundPercent(dailyUp / dailyTotal) : null,
    samples24h: recentTotal,
    days90d: Object.keys(
      target.daily && typeof target.daily === "object" ? target.daily : {}
    ).filter((date) => date >= dayCutoffUtc).length,
  };
}

// roundPercent 将 0..1 比例转为保留两位的百分数 / convert ratio to 2-decimal percent
function roundPercent(ratio) {
  return Math.round(ratio * 10000) / 100;
}

// computeOverallStatus 汇总所有目标的整体状态 / aggregate per-target statuses
export function computeOverallStatus(state) {
  const targets =
    state && state.targets && typeof state.targets === "object"
      ? state.targets
      : {};
  const statuses = TARGETS.map((target) => normalizeStatus(targets[target.id]?.status));

  if (statuses.some((status) => status === "outage")) {
    return "outage";
  }
  if (statuses.some((status) => status === "degraded")) {
    return "degraded";
  }
  if (statuses.every((status) => status === "operational")) {
    return "operational";
  }
  return "unknown";
}
