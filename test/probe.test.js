// 探测与状态机单元测试 / unit tests for probing and the state machine

import test from "node:test";
import assert from "node:assert/strict";

import {
  MAX_DAILY_DAYS,
  MAX_RECENT_SAMPLES,
  OUTAGE_FAILURE_THRESHOLD,
  PROBE_TIMEOUT_MS,
  PROBE_USER_AGENT,
  STATE_KV_KEY,
  TARGETS,
} from "../src/config.js";
import {
  applyProbeResults,
  computeOverallStatus,
  computeUptime,
  createEmptyState,
  normalizeStatus,
  probeTarget,
} from "../src/probe.js";

const DAY_MS = 24 * 60 * 60 * 1000;

function fakeResponse(status) {
  return {
    status,
    body: {
      cancel: async () => {},
    },
  };
}

function okResult(id, overrides = {}) {
  return {
    id,
    ok: true,
    statusCode: 200,
    latencyMs: 120,
    error: null,
    ...overrides,
  };
}

function failResult(id, overrides = {}) {
  return {
    id,
    ok: false,
    statusCode: 500,
    latencyMs: 300,
    error: "HTTP 500",
    ...overrides,
  };
}

test("config exposes the documented endpoints and constants", () => {
  assert.equal(PROBE_TIMEOUT_MS, 8000);
  assert.equal(OUTAGE_FAILURE_THRESHOLD, 2);
  assert.equal(MAX_RECENT_SAMPLES, 288);
  assert.equal(MAX_DAILY_DAYS, 90);
  assert.equal(STATE_KV_KEY, "state:v1");
  assert.equal(
    PROBE_USER_AGENT,
    "Omnidirectional-Status/1.0 (+https://status.ofqfw.org)"
  );

  assert.deepEqual(
    TARGETS.map((target) => [target.id, target.url]),
    [
      ["portal", "https://www.ofqfw.org/"],
      ["docs", "https://docs.ofqfw.org/"],
      ["code", "https://code.ofqfw.org/"],
      ["dl", "https://dl.ofqfw.org/"],
      ["play", "https://play.ofqfw.org/"],
      ["blog", "https://blog.ofqfw.org/"],
      ["changelog", "https://changelog.ofqfw.org/"],
      ["discuss", "https://discuss.ofqfw.org/"],
      ["security", "https://security.ofqfw.org/"],
      ["security-spare", "https://security-spare.ofqfw.org/"],
      ["burryn", "https://burryn.ofqfw.org/"],
    ]
  );
});

test("probeTarget treats HTTP 200 as up and sends required headers", async () => {
  let capturedUrl = null;
  let capturedOptions = null;
  const fetchImpl = async (url, options) => {
    capturedUrl = url;
    capturedOptions = options;
    return fakeResponse(200);
  };

  const result = await probeTarget(
    { id: "portal", url: "https://www.ofqfw.org/" },
    fetchImpl,
    1000
  );

  assert.equal(capturedUrl, "https://www.ofqfw.org/");
  assert.equal(capturedOptions.method, "GET");
  assert.equal(capturedOptions.redirect, "follow");
  assert.equal(capturedOptions.headers["User-Agent"], PROBE_USER_AGENT);
  assert.ok(capturedOptions.signal instanceof AbortSignal);

  assert.equal(result.ok, true);
  assert.equal(result.statusCode, 200);
  assert.equal(result.error, null);
  assert.equal(typeof result.latencyMs, "number");
  assert.ok(result.latencyMs >= 0);
  assert.ok(Number.isFinite(Date.parse(result.checkedAt)));
});

test("probeTarget treats HTTP 302 redirect responses as up", async () => {
  const result = await probeTarget(
    { id: "blog", url: "https://blog.ofqfw.org/" },
    async () => fakeResponse(302)
  );

  assert.equal(result.ok, true);
  assert.equal(result.statusCode, 302);
});

test("probeTarget treats 399 as up and 400 as down", async () => {
  const up = await probeTarget(
    { id: "code", url: "https://code.ofqfw.org/" },
    async () => fakeResponse(399)
  );
  const down = await probeTarget(
    { id: "code", url: "https://code.ofqfw.org/" },
    async () => fakeResponse(400)
  );

  assert.equal(up.ok, true);
  assert.equal(up.statusCode, 399);
  assert.equal(down.ok, false);
  assert.equal(down.statusCode, 400);
  assert.equal(down.error, "HTTP 400");
});

test("probeTarget treats HTTP 500 as down", async () => {
  const result = await probeTarget(
    { id: "security", url: "https://security.ofqfw.org/" },
    async () => fakeResponse(500)
  );

  assert.equal(result.ok, false);
  assert.equal(result.statusCode, 500);
  assert.equal(result.error, "HTTP 500");
  assert.ok(Number.isFinite(Date.parse(result.checkedAt)));
});

test("probeTarget handles network rejection as down", async () => {
  const result = await probeTarget(
    { id: "portal", url: "https://www.ofqfw.org/" },
    async () => {
      throw new Error("connect ECONNREFUSED");
    }
  );

  assert.equal(result.ok, false);
  assert.equal(result.statusCode, null);
  assert.equal(result.error, "network_error");
});

test("probeTarget aborts on timeout and reports timeout", async () => {
  let signalAborted = false;
  const fetchImpl = (url, options) =>
    new Promise((resolve, reject) => {
      options.signal.addEventListener("abort", () => {
        signalAborted = true;
        const error = new Error("aborted");
        error.name = "AbortError";
        reject(error);
      });
    });

  const startedAt = Date.now();
  const result = await probeTarget(
    { id: "portal", url: "https://www.ofqfw.org/" },
    fetchImpl,
    20
  );
  const elapsed = Date.now() - startedAt;

  assert.equal(signalAborted, true);
  assert.equal(result.ok, false);
  assert.equal(result.statusCode, null);
  assert.equal(result.error, "timeout");
  assert.ok(elapsed < 1000);
});

test("probeTarget still resolves when fetch ignores the abort signal", async () => {
  const result = await probeTarget(
    { id: "portal", url: "https://www.ofqfw.org/" },
    () => new Promise(() => {}),
    20
  );

  assert.equal(result.ok, false);
  assert.equal(result.statusCode, null);
  assert.equal(result.error, "timeout");
});

test("applyProbeResults marks a single failure as degraded without transition", () => {
  const now = "2026-01-15T12:00:00.000Z";
  const { state, transitions } = applyProbeResults(
    { targets: {} },
    [failResult("portal")],
    now
  );

  const portal = state.targets.portal;
  assert.equal(portal.status, "degraded");
  assert.equal(portal.consecutiveFailures, 1);
  assert.equal(portal.ok, false);
  assert.equal(portal.statusCode, 500);
  assert.equal(portal.checkedAt, now);
  assert.equal(portal.recent.length, 1);
  assert.deepEqual(portal.daily["2026-01-15"], { up: 0, total: 1 });
  assert.deepEqual(transitions, []);
});

test("applyProbeResults promotes second consecutive failure to outage with transition", () => {
  const first = "2026-01-15T11:55:00.000Z";
  const second = "2026-01-15T12:00:00.000Z";

  const stepOne = applyProbeResults(
    { targets: {} },
    [failResult("portal")],
    first
  );
  const stepTwo = applyProbeResults(
    stepOne.state,
    [failResult("portal")],
    second
  );

  const portal = stepTwo.state.targets.portal;
  assert.equal(portal.status, "outage");
  assert.equal(portal.consecutiveFailures, 2);
  assert.equal(stepTwo.transitions.length, 1);
  assert.deepEqual(stepTwo.transitions[0], {
    id: "portal",
    name: "Portal",
    nameZh: "门户",
    url: "https://www.ofqfw.org/",
    type: "outage",
    previousStatus: "degraded",
    status: "outage",
    ok: false,
    statusCode: 500,
    latencyMs: 300,
    error: "HTTP 500",
    checkedAt: second,
  });
});

test("applyProbeResults keeps outage without duplicate transition on third failure", () => {
  const times = [
    "2026-01-15T11:50:00.000Z",
    "2026-01-15T11:55:00.000Z",
    "2026-01-15T12:00:00.000Z",
  ];

  let state = { targets: {} };
  let transitions = [];
  for (const time of times) {
    const step = applyProbeResults(state, [failResult("portal")], time);
    state = step.state;
    transitions = step.transitions;
  }

  assert.equal(state.targets.portal.status, "outage");
  assert.equal(state.targets.portal.consecutiveFailures, 3);
  assert.deepEqual(transitions, []);
  assert.equal(state.targets.portal.recent.length, 3);
  assert.deepEqual(state.targets.portal.daily["2026-01-15"], {
    up: 0,
    total: 3,
  });
});

test("applyProbeResults emits recovered transition when outage recovers", () => {
  const t1 = "2026-01-15T11:45:00.000Z";
  const t2 = "2026-01-15T11:50:00.000Z";
  const t3 = "2026-01-15T11:55:00.000Z";
  const t4 = "2026-01-15T12:00:00.000Z";

  let state = { targets: {} };
  state = applyProbeResults(state, [failResult("blog")], t1).state;
  const outageStep = applyProbeResults(
    state,
    [failResult("blog")],
    t2
  );
  assert.equal(outageStep.transitions.length, 1);
  assert.equal(outageStep.transitions[0].type, "outage");

  const stay = applyProbeResults(
    outageStep.state,
    [okResult("blog", { statusCode: 204 })],
    t3
  );
  // 204 is a success; recovery should already happen here
  assert.equal(stay.state.targets.blog.status, "operational");
  assert.equal(stay.state.targets.blog.consecutiveFailures, 0);
  assert.equal(stay.transitions.length, 1);
  assert.equal(stay.transitions[0].type, "recovered");
  assert.equal(stay.transitions[0].previousStatus, "outage");
  assert.equal(stay.transitions[0].status, "operational");
  assert.equal(stay.transitions[0].statusCode, 204);
  assert.equal(stay.transitions[0].url, "https://blog.ofqfw.org/");

  const stable = applyProbeResults(
    stay.state,
    [okResult("blog")],
    t4
  );
  assert.equal(stable.state.targets.blog.status, "operational");
  assert.deepEqual(stable.transitions, []);
});

test("applyProbeResults emits no transition for degraded to operational", () => {
  const first = applyProbeResults(
    { targets: {} },
    [failResult("code")],
    "2026-01-15T11:55:00.000Z"
  );
  assert.equal(first.state.targets.code.status, "degraded");

  const second = applyProbeResults(
    first.state,
    [okResult("code", { statusCode: 200, latencyMs: 88 })],
    "2026-01-15T12:00:00.000Z"
  );

  assert.equal(second.state.targets.code.status, "operational");
  assert.equal(second.state.targets.code.consecutiveFailures, 0);
  assert.equal(second.state.targets.code.latencyMs, 88);
  assert.deepEqual(second.transitions, []);
});

test("applyProbeResults caps the recent rolling window at 288 samples", () => {
  const base = Date.parse("2026-01-15T00:00:00.000Z");
  let state = { targets: {} };
  let lastIso = null;

  for (let i = 0; i < 300; i += 1) {
    lastIso = new Date(base + i * 5 * 60 * 1000).toISOString();
    state = applyProbeResults(state, [okResult("portal")], lastIso).state;
  }

  const portal = state.targets.portal;
  assert.equal(portal.recent.length, MAX_RECENT_SAMPLES);
  assert.equal(portal.recent.length, 288);
  const firstExpected = new Date(base + 12 * 5 * 60 * 1000).toISOString();
  assert.equal(portal.recent[0].checkedAt, firstExpected);
  assert.equal(portal.recent[287].checkedAt, lastIso);

  const totalSamples = Object.values(portal.daily).reduce(
    (sum, bucket) => sum + bucket.total,
    0
  );
  assert.equal(totalSamples, 300);
});

test("applyProbeResults prunes daily buckets older than 90 days", () => {
  const start = Date.UTC(2026, 0, 1, 12, 0, 0);
  let state = { targets: {} };

  for (let i = 0; i < 120; i += 1) {
    const iso = new Date(start + i * DAY_MS).toISOString();
    const result =
      i % 10 === 0 ? failResult("portal") : okResult("portal");
    state = applyProbeResults(state, [result], iso).state;
  }

  const daily = state.targets.portal.daily;
  const keys = Object.keys(daily).sort();
  assert.equal(keys.length, MAX_DAILY_DAYS);
  assert.equal(keys.length, 90);

  const firstKeptDate = new Date(start + 30 * DAY_MS)
    .toISOString()
    .slice(0, 10);
  const lastDate = new Date(start + 119 * DAY_MS).toISOString().slice(0, 10);
  const failureDate = new Date(start + 110 * DAY_MS)
    .toISOString()
    .slice(0, 10);

  assert.equal(keys[0], firstKeptDate);
  assert.equal(keys[keys.length - 1], lastDate);
  assert.equal(daily["2026-01-01"], undefined);
  assert.deepEqual(daily[failureDate], { up: 0, total: 1 });
  assert.deepEqual(daily[lastDate], { up: 1, total: 1 });
});

test("applyProbeResults accumulates same-day samples and stays pure", () => {
  const initial = applyProbeResults(
    { targets: {} },
    [okResult("portal", { latencyMs: 100 })],
    "2026-01-15T11:55:00.000Z"
  ).state;
  const snapshot = structuredClone(initial);
  const results = [failResult("portal", { latencyMs: 500 })];
  const resultsSnapshot = structuredClone(results);

  const next = applyProbeResults(
    initial,
    results,
    "2026-01-15T12:00:00.000Z"
  );

  assert.deepEqual(initial, snapshot);
  assert.deepEqual(results, resultsSnapshot);
  assert.deepEqual(next.state.targets.portal.daily["2026-01-15"], {
    up: 1,
    total: 2,
  });
  assert.equal(next.state.targets.portal.recent.length, 2);
  assert.equal(next.state.targets.portal.status, "degraded");
  assert.equal(next.transitions.length, 0);
  assert.notEqual(next.state, initial);
  assert.notEqual(next.state.targets.portal, initial.targets.portal);
});

test("applyProbeResults handles multiple targets and ignores malformed results", () => {
  const now = "2026-01-15T12:00:00.000Z";
  const { state, transitions } = applyProbeResults(
    null,
    [
      null,
      { ok: true },
      okResult("portal"),
      failResult("blog"),
      failResult("blog", { statusCode: null, error: "timeout" }),
    ],
    now
  );

  assert.equal(state.targets.portal.status, "operational");
  assert.equal(state.targets.blog.status, "outage");
  assert.equal(state.targets.blog.error, "timeout");
  assert.equal(state.targets.blog.statusCode, null);
  assert.equal(transitions.length, 1);
  assert.equal(transitions[0].id, "blog");
  assert.equal(transitions[0].type, "outage");
  assert.equal(state.version, 1);
  assert.equal(state.updatedAt, now);
  assert.equal(state.lastDigestDate, null);
});

test("applyProbeResults preserves unprobed targets and prior digest date", () => {
  const previous = {
    version: 1,
    updatedAt: "2026-01-15T11:55:00.000Z",
    lastDigestDate: "2026-01-15",
    targets: {
      portal: {
        status: "operational",
        consecutiveFailures: 0,
        recent: [],
        daily: {},
      },
    },
  };

  const { state } = applyProbeResults(
    previous,
    [okResult("blog")],
    "2026-01-15T12:00:00.000Z"
  );

  assert.equal(state.targets.portal, previous.targets.portal);
  assert.equal(state.targets.portal.status, "operational");
  assert.equal(state.targets.blog.status, "operational");
  assert.equal(state.lastDigestDate, "2026-01-15");
});

test("computeUptime uses 24h samples and 90-day buckets", () => {
  const now = "2026-01-15T12:00:00.000Z";
  const target = {
    recent: [
      { ok: true, checkedAt: "2026-01-15T11:55:00.000Z" },
      { ok: true, checkedAt: "2026-01-15T11:50:00.000Z" },
      { ok: false, checkedAt: "2026-01-15T11:45:00.000Z" },
      { ok: true, checkedAt: "2026-01-13T11:45:00.000Z" },
    ],
    daily: {
      "2026-01-15": { up: 3, total: 4 },
      "2026-01-14": { up: 287, total: 288 },
      "2025-01-01": { up: 0, total: 5 },
    },
  };

  const uptime = computeUptime(target, now);
  assert.equal(uptime.uptime24h, 66.67);
  assert.equal(uptime.samples24h, 3);
  assert.equal(uptime.uptime90d, 99.32);
  assert.equal(uptime.days90d, 2);
});

test("computeUptime returns null for empty targets and computeOverallStatus aggregates", () => {
  const empty = computeUptime(null, "2026-01-15T12:00:00.000Z");
  assert.equal(empty.uptime24h, null);
  assert.equal(empty.uptime90d, null);

  const initial = createEmptyState();
  assert.equal(computeOverallStatus(initial), "unknown");
  assert.equal(normalizeStatus("bogus"), "unknown");
  assert.equal(normalizeStatus("outage"), "outage");

  const operationalTargets = {};
  for (const target of TARGETS) {
    operationalTargets[target.id] = { status: "operational" };
  }
  assert.equal(computeOverallStatus({ targets: operationalTargets }), "operational");

  operationalTargets.blog = { status: "degraded" };
  assert.equal(computeOverallStatus({ targets: operationalTargets }), "degraded");

  operationalTargets.code = { status: "outage" };
  assert.equal(computeOverallStatus({ targets: operationalTargets }), "outage");
});
