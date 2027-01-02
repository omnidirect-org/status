// 渲染器、HTTP 路由与定时探测测试 / tests for renderer, routes, and scheduled probes

import test from "node:test";
import assert from "node:assert/strict";

import { MAX_DAILY_DAYS, TARGETS } from "../src/config.js";
import { applyProbeResults, createEmptyState } from "../src/probe.js";
import {
  TRANSLATIONS,
  escapeHtml,
  normalizeIncidents,
  renderStatusPage,
} from "../src/render.js";
import {
  buildStatusSnapshot,
  fetch as workerFetch,
  scheduled,
} from "../src/index.js";

const NOW = "2026-01-15T12:00:00.000Z";
const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Content-Security-Policy":
    "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline' https://static.cloudflareinsights.com https://stats.ofqfw.org; img-src 'self' data:; connect-src https://cloudflareinsights.com https://stats.ofqfw.org; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};

function assertSecurityHeaders(response) {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    assert.equal(response.headers.get(name), value, `header ${name}`);
  }
}

function assertLinkPolicy(html) {
  const anchors = [...html.matchAll(/<a\b([^>]*)>/g)];
  assert.ok(anchors.length > 0);
  for (const match of anchors) {
    const attrs = match[1];
    const hrefMatch = attrs.match(/href="([^"]*)"/);
    assert.ok(hrefMatch, `anchor missing href: ${attrs}`);
    const href = hrefMatch[1].replace(/&amp;/g, "&");
    if (/^https?:\/\//i.test(href)) {
      const host = new URL(href).hostname.toLowerCase();
      const internal = host === "ofqfw.org" || host.endsWith(".ofqfw.org");
      if (internal) {
        assert.equal(
          /target="_blank"/.test(attrs),
          false,
          `ofqfw link must not open a new tab: ${href}`
        );
      } else {
        assert.match(attrs, /target="_blank"/, `external link missing target: ${href}`);
        assert.match(
          attrs,
          /rel="noopener noreferrer"/,
          `external link missing rel: ${href}`
        );
      }
    } else {
      assert.equal(
        /target="_blank"/.test(attrs),
        false,
        `site link must not open a new tab: ${href}`
      );
    }
  }
}

function buildState(nowIso = NOW) {
  const fiveMinutesEarlier = new Date(
    Date.parse(nowIso) - 5 * 60 * 1000
  ).toISOString();
  const previousDay = new Date(Date.parse(nowIso) - 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
  const today = nowIso.slice(0, 10);

  let state = createEmptyState(nowIso);
  const results = TARGETS.map((target, index) => ({
    id: target.id,
    ok: true,
    statusCode: 200,
    latencyMs: 80 + index * 10,
    error: null,
  }));
  state = applyProbeResults(state, results, nowIso).state;
  // 追加一次失败样本以产生非 100% 的 24h 可用率 / add one failure sample
  state = applyProbeResults(
    state,
    [
      {
        id: "portal",
        ok: false,
        statusCode: 503,
        latencyMs: 250,
        error: "HTTP 503",
      },
    ],
    fiveMinutesEarlier
  ).state;
  state.updatedAt = nowIso;
  // 统一 daily 日期到传入的 nowIso，便于固定时间测试 / align daily keys to nowIso
  state.targets.portal.daily = {
    [today]: { up: 1, total: 2 },
    [previousDay]: { up: 287, total: 288 },
  };
  state.targets.portal.recent = [
    { ok: false, statusCode: 503, latencyMs: 250, checkedAt: fiveMinutesEarlier },
    { ok: true, statusCode: 200, latencyMs: 80, checkedAt: nowIso },
  ];
  return state;
}

function fakeKv(initial = null) {
  const store = new Map();
  if (initial !== null) {
    store.set("state:v1", initial);
  }
  return {
    store,
    calls: { get: [], put: [] },
    async get(key, type) {
      this.calls.get.push({ key, type });
      if (!store.has(key)) {
        return null;
      }
      const value = store.get(key);
      if (type === "json" && typeof value === "string") {
        return JSON.parse(value);
      }
      return value;
    },
    async put(key, value) {
      this.calls.put.push({ key, value });
      store.set(key, value);
    },
  };
}

test("renderStatusPage contains bilingual copy, theme/lang persistence, visual tokens, and footer links", () => {
  const html = renderStatusPage({
    state: buildState(),
    incidents: [],
    nowIso: NOW,
  });

  assert.match(html, /^<!DOCTYPE html>/);
  assert.match(html, /<html lang="en">/);
  assert.match(html, /English/);
  assert.match(html, /简体中文/);
  assert.match(html, /localStorage\.getItem\("of_lang"\)/);
  assert.match(html, /localStorage\.setItem\("of_lang"/);
  assert.match(html, /localStorage\.getItem\("of_theme"\)/);
  assert.match(html, /localStorage\.setItem\("of_theme"/);
  assert.match(html, /navigator\.languages/);
  assert.match(html, /navigator\.language/);
  assert.match(html, /indexOf\("zh"\) === 0/);
  assert.match(html, /grid-template-columns: minmax\(0, 1fr\) auto/);
  assert.match(html, /"zh-CN":\{/);
  assert.match(html, /所有服务运行正常|运行正常/);

  assert.match(html, /--bg:/);
  assert.match(html, /--surface:/);
  assert.match(html, /--fg:/);
  assert.match(html, /--muted:/);
  assert.match(html, /--border:/);
  assert.match(html, /--accent:/);
  assert.match(html, /linear-gradient\(to right, var\(--grid-line\) 1px, transparent 1px\)/);
  assert.match(html, /class="brand-mark"/);

  assert.match(html, /href="https:\/\/www\.ofqfw\.org\/"/);
  assert.match(html, /href="https:\/\/security\.ofqfw\.org\/"/);
  assert.match(html, /href="https:\/\/t\.me\/omnidirect_org"/);
  assert.match(html, /href="https:\/\/discuss\.ofqfw\.org\/"/);
  assert.match(html, /href="\/status\.json"/);
  assertLinkPolicy(html);

  for (const target of TARGETS) {
    assert.match(html, new RegExp(`data-service="${target.id}"`));
    assert.match(html, new RegExp(target.url.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }

  assert.match(html, /Portal/);
  assert.match(html, /门户/);
  assert.match(html, /90 ms/);
  assert.match(html, /99\.31%/);
  assert.match(html, /2026-01-15 12:00 UTC/);
  assert.match(html, /data-i18n="incidents\.empty"/);
  assert.match(html, /No active or recent incidents\./);
  assert.match(html, /暂无近期事件。/);

  // 每个服务 90 个历史格 / 90 history cells per service
  const barCells = html.match(/class="bar-cell /g) || [];
  assert.equal(barCells.length, TARGETS.length * MAX_DAILY_DAYS);
  assert.match(html, /title="2026-01-15: 50% \(1\/2\)"/);
  assert.match(html, /title="2026-01-14: 100% \(287\/288\)"/);
  assert.match(html, /title="2026-01-13: n\/a"/);

  assert.equal(/\p{Extended_Pictographic}/u.test(html), false);
});

test("renderStatusPage escapes incident content and rejects unsafe links", () => {
  const html = renderStatusPage({
    state: buildState(),
    nowIso: NOW,
    incidents: [
      {
        id: "inc-old",
        date: "2026-01-10T08:00:00Z",
        status: "resolved",
        severity: "minor",
        title: { en: "Older entry", "zh-CN": "较早记录" },
        description: { en: "Resolved earlier.", "zh-CN": "已解决。" },
        affected: ["portal"],
      },
      {
        id: "inc-new",
        date: "2026-01-15T09:00:00Z",
        status: "investigating",
        severity: "major",
        title: {
          en: "Unsafe <script>alert(1)</script>",
          "zh-CN": "危险 <b>标题</b>",
        },
        description: {
          en: "Body <img src=x onerror=alert(1)>",
          "zh-CN": "正文 <i>内容</i>",
        },
        affected: ["portal", "security", "unknown-id"],
        link: "javascript:alert(1)",
      },
    ],
  });

  assert.equal(html.includes("<script>alert(1)</script>"), false);
  assert.equal(html.includes("<img src=x onerror=alert(1)>"), false);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /&lt;b&gt;标题&lt;\/b&gt;/);
  assert.equal(html.includes("javascript:alert"), false);
  assert.match(html, /data-en="Unsafe &lt;script&gt;alert\(1\)&lt;\/script&gt;"/);

  // 最新事件排在前面 / newest incident appears first
  const newerIndex = html.indexOf('data-en="Unsafe');
  const olderIndex = html.indexOf("Older entry");
  assert.ok(newerIndex > 0);
  assert.ok(olderIndex > newerIndex);
  assert.match(html, /data-en="Security Advisories" data-zh="安全公告"/);
  assert.match(html, /unknown-id/);
});

test("renderStatusPage opens third-party incident links safely and keeps ofqfw links in place", () => {
  const html = renderStatusPage({
    state: buildState(),
    nowIso: NOW,
    incidents: [
      {
        id: "inc-ext",
        date: "2026-01-15T09:00:00Z",
        status: "resolved",
        severity: "minor",
        title: "External detail",
        description: "External link",
        link: "https://github.com/omnidirect-org/.github/discussions",
      },
      {
        id: "inc-internal",
        date: "2026-01-14T09:00:00Z",
        status: "resolved",
        severity: "minor",
        title: "Internal detail",
        description: "Internal link",
        link: "https://status.ofqfw.org/",
      },
    ],
  });

  assertLinkPolicy(html);
  assert.match(
    html,
    /<a href="https:\/\/github\.com\/omnidirect-org\/\.github\/discussions" target="_blank" rel="noopener noreferrer">/
  );
  assert.match(
    html,
    /<a href="https:\/\/status\.ofqfw\.org\/">Details<\/a>/
  );
});

test("renderStatusPage tolerates missing state and unsafe link data", () => {
  const html = renderStatusPage({ state: null, incidents: null, nowIso: NOW });

  assert.match(html, /data-i18n="banner\.unknown\.title"/);
  assert.match(html, /data-i18n="status\.unknown"/);
  assert.match(html, /No probe data yet/);
  assert.match(html, /class="bar-cell empty"/);
});

test("normalizeIncidents filters malformed entries and safe URL links", () => {
  assert.deepEqual(normalizeIncidents(null), []);
  assert.deepEqual(normalizeIncidents("not-array"), []);

  const normalized = normalizeIncidents([
    null,
    { title: "string title", link: "https://example.org/a" },
    { id: "bad", link: "javascript:alert(1)", affected: ["portal", 5] },
    { id: "data", link: "data:text/html,hi" },
  ]);

  assert.equal(normalized.length, 3);
  assert.equal(normalized[0].title.en, "string title");
  assert.equal(normalized[0].title["zh-CN"], "string title");
  assert.equal(normalized.some((item) => item.link === "https://example.org/a"), true);
  assert.equal(normalized.some((item) => item.link === "javascript:alert(1)"), false);
  assert.equal(normalized.some((item) => item.link === "data:text/html,hi"), false);
  assert.deepEqual(normalized.find((item) => item.id === "bad").affected, ["portal"]);
});

test("escapeHtml escapes special characters and translation keys match", () => {
  assert.equal(
    escapeHtml(`<a href="x" title='y'>&</a>`),
    "&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;"
  );
  assert.equal(escapeHtml(null), "");
  assert.deepEqual(
    Object.keys(TRANSLATIONS.en).sort(),
    Object.keys(TRANSLATIONS["zh-CN"]).sort()
  );
});

test("GET / returns HTML with security and cache headers", async () => {
  const kv = fakeKv(JSON.stringify(buildState()));
  const response = await workerFetch(
    new Request("https://status.ofqfw.org/"),
    { STATUS_KV: kv }
  );

  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /^text\/html/);
  assert.equal(response.headers.get("cache-control"), "public, max-age=30");
  assertSecurityHeaders(response);

  const body = await response.text();
  assert.match(body, /Omnidirectional Foundation status/);
  assert.match(body, /简体中文/);
  assert.match(body, /运行正常/);
  assert.equal(kv.calls.get[0].key, "state:v1");
});

test("GET / degrades gracefully when KV is missing or fails", async () => {
  const noKv = await workerFetch(new Request("https://status.ofqfw.org/"));
  assert.equal(noKv.status, 200);
  const noKvBody = await noKv.text();
  assert.match(noKvBody, /No probe data yet/);

  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    const brokenKv = {
      async get() {
        throw new Error("kv unavailable");
      },
    };
    const broken = await workerFetch(
      new Request("https://status.ofqfw.org/"),
      { STATUS_KV: brokenKv }
    );
    assert.equal(broken.status, 200);
    assert.match(await broken.text(), /Status data unavailable/);
  } finally {
    console.warn = originalWarn;
  }
});

test("GET /status.json returns valid public JSON with CORS and security headers", async () => {
  const state = buildState(new Date().toISOString());
  const kv = fakeKv(state);
  const response = await workerFetch(
    new Request("https://status.ofqfw.org/status.json"),
    { STATUS_KV: kv }
  );

  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /^application\/json/);
  assert.equal(response.headers.get("cache-control"), "public, max-age=30");
  assert.equal(response.headers.get("access-control-allow-origin"), "*");
  assertSecurityHeaders(response);

  const body = await response.json();
  assert.ok(Number.isFinite(Date.parse(body.generatedAt)));
  assert.equal(body.overall, "degraded");
  assert.equal(body.services.length, TARGETS.length);
  assert.ok(Array.isArray(body.incidents));
  assert.deepEqual(body.incidents, []);

  const expectedKeys = [
    "id",
    "lastChecked",
    "latencyMs",
    "name",
    "status",
    "uptime24h",
    "uptime90d",
    "url",
  ];
  for (const service of body.services) {
    assert.deepEqual(Object.keys(service).sort(), expectedKeys);
    assert.equal(typeof service.name, "string");
    assert.match(service.url, /^https:\/\//);
    assert.ok(["operational", "degraded", "outage", "unknown"].includes(service.status));
    assert.equal(typeof service.lastChecked, "string");
  }

  const portal = body.services.find((service) => service.id === "portal");
  assert.equal(portal.status, "degraded");
  assert.equal(portal.latencyMs, 250);
  assert.equal(portal.uptime24h, 50);
  assert.equal(portal.uptime90d, 99.31);

  const blog = body.services.find((service) => service.id === "blog");
  assert.equal(blog.status, "operational");
  assert.equal(blog.uptime24h, 100);
  assert.equal(blog.uptime90d, 100);

  const serialized = JSON.stringify(body);
  assert.equal(serialized.includes("consecutiveFailures"), false);
  assert.equal(serialized.includes("daily"), false);
  assert.equal(serialized.includes("recent"), false);
  assert.equal(serialized.includes("error"), false);
});

test("buildStatusSnapshot marks missing KV state as unknown", () => {
  const snapshot = buildStatusSnapshot(null, NOW);
  assert.equal(snapshot.generatedAt, NOW);
  assert.equal(snapshot.overall, "unknown");
  assert.equal(snapshot.services.length, TARGETS.length);
  assert.equal(snapshot.services.every((service) => service.status === "unknown"), true);
  assert.equal(snapshot.services.every((service) => service.latencyMs === null), true);
  assert.equal(snapshot.services.every((service) => service.uptime24h === null), true);
  assert.equal(snapshot.services.every((service) => service.lastChecked === null), true);
});

test("GET /healthz returns JSON ok with no-store", async () => {
  const response = await workerFetch(
    new Request("https://status.ofqfw.org/healthz")
  );
  assert.equal(response.status, 200);
  assert.equal(await response.text(), JSON.stringify({ status: "ok" }));
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.match(response.headers.get("content-type"), /^application\/json/);
  assertSecurityHeaders(response);
});

test("unknown paths and non-GET methods return 404 or 405", async () => {
  const notFound = await workerFetch(
    new Request("https://status.ofqfw.org/does-not-exist")
  );
  assert.equal(notFound.status, 404);
  assert.equal(await notFound.text(), "Not Found");

  const trailing = await workerFetch(
    new Request("https://status.ofqfw.org/status.json/")
  );
  assert.equal(trailing.status, 404);

  for (const path of ["/", "/status.json", "/healthz"]) {
    const methodNotAllowed = await workerFetch(
      new Request(`https://status.ofqfw.org${path}`, { method: "POST" })
    );
    assert.equal(methodNotAllowed.status, 405, `POST ${path}`);
    assert.equal(methodNotAllowed.headers.get("allow"), "GET");
  }

  const unknownPost = await workerFetch(
    new Request("https://status.ofqfw.org/missing", { method: "POST" })
  );
  assert.equal(unknownPost.status, 404);

  const head = await workerFetch(
    new Request("https://status.ofqfw.org/", { method: "HEAD" })
  );
  assert.equal(head.status, 405);
});

test("scheduled probes targets, sends transition notices, writes one KV key, and digests once", async () => {
  const originalFetch = globalThis.fetch;
  const originalWarn = console.warn;
  console.warn = () => {};

  let probeStatus = 200;
  const fetchCalls = [];
  globalThis.fetch = async (url, options) => {
    fetchCalls.push({ url, options });
    if (String(url).startsWith("https://api.telegram.org/")) {
      return { ok: true, status: 200 };
    }
    const status =
      String(url) === "https://www.ofqfw.org/" ? probeStatus : 200;
    return {
      status,
      body: { cancel: async () => {} },
    };
  };

  try {
    const kv = fakeKv(null);
    const env = {
      STATUS_KV: kv,
      TELEGRAM_BOT_TOKEN: "TEST_TOKEN",
      TELEGRAM_CHAT_ID: "@omnidirect_org",
      TELEGRAM_DIGEST_CHAT_ID: "99999",
      DAILY_DIGEST_HOUR_UTC: "12",
    };

    // 首次成功探测：仅发送每日汇总到私聊，不发公开频道 / digest goes to personal chat only
    await scheduled(
      { scheduledTime: Date.parse("2026-01-15T12:00:00.000Z") },
      env
    );

    assert.equal(kv.calls.put.length, 1);
    assert.equal(kv.calls.put[0].key, "state:v1");
    const savedFirst = JSON.parse(kv.calls.put[0].value);
    assert.equal(savedFirst.targets.portal.status, "operational");
    assert.equal(savedFirst.lastDigestDate, "2026-01-15");
    const telegramFirst = fetchCalls.filter((call) =>
      String(call.url).startsWith("https://api.telegram.org/")
    );
    assert.equal(telegramFirst.length, 1);
    const digestPayload = JSON.parse(telegramFirst[0].options.body);
    assert.equal(digestPayload.chat_id, "99999");
    assert.match(digestPayload.text, /daily status digest/);

    // 第二次成功探测：同一天不重复汇总 / second success: no duplicate digest
    await scheduled(
      { scheduledTime: Date.parse("2026-01-15T12:05:00.000Z") },
      env
    );
    assert.equal(kv.calls.put.length, 2);
    assert.equal(
      fetchCalls.filter((call) =>
        String(call.url).startsWith("https://api.telegram.org/")
      ).length,
      1
    );

    // 连续两次失败：第二次才产生 outage 通知 / two failures: outage on second
    probeStatus = 500;
    await scheduled(
      { scheduledTime: Date.parse("2026-01-15T12:10:00.000Z") },
      env
    );
    const afterFirstFailure = JSON.parse(kv.calls.put[2].value);
    assert.equal(afterFirstFailure.targets.portal.status, "degraded");
    assert.equal(
      fetchCalls.filter((call) =>
        String(call.url).startsWith("https://api.telegram.org/")
      ).length,
      1
    );

    await scheduled(
      { scheduledTime: Date.parse("2026-01-15T12:15:00.000Z") },
      env
    );
    const afterSecondFailure = JSON.parse(kv.calls.put[3].value);
    assert.equal(afterSecondFailure.targets.portal.status, "outage");
    const outageMessages = fetchCalls
      .filter((call) => String(call.url).startsWith("https://api.telegram.org/"))
      .map((call) => JSON.parse(call.options.body).text);
    assert.equal(outageMessages.length, 2);
    assert.match(outageMessages[1], /\[OUTAGE\] Portal/);
    assert.match(outageMessages[1], /Detail: HTTP 500/);

    // 恢复：产生 recovered 通知 / recovery emits recovered notice
    probeStatus = 200;
    await scheduled(
      { scheduledTime: Date.parse("2026-01-15T12:20:00.000Z") },
      env
    );
    const afterRecovery = JSON.parse(kv.calls.put[4].value);
    assert.equal(afterRecovery.targets.portal.status, "operational");
    const recoveryMessages = fetchCalls
      .filter((call) => String(call.url).startsWith("https://api.telegram.org/"))
      .map((call) => JSON.parse(call.options.body).text);
    assert.equal(recoveryMessages.length, 3);
    assert.match(recoveryMessages[2], /\[RECOVERED\] Portal/);

    // 每次调度只写入一次 state:v1 / exactly one state write per run
    assert.equal(kv.calls.put.length, 5);
    assert.equal(kv.calls.put.every((call) => call.key === "state:v1"), true);
  } finally {
    globalThis.fetch = originalFetch;
    console.warn = originalWarn;
  }
});

test("scheduled skips gracefully without STATUS_KV", async () => {
  const originalWarn = console.warn;
  const warnings = [];
  console.warn = (...args) => warnings.push(args.join(" "));
  try {
    await scheduled({ scheduledTime: Date.parse(NOW) }, {});
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /STATUS_KV/);
  } finally {
    console.warn = originalWarn;
  }
});

test("scheduled pings PROBE_HEARTBEAT_URL after a successful state write", async () => {
  const originalFetch = globalThis.fetch;
  const originalWarn = console.warn;
  const warnings = [];
  console.warn = (...args) => warnings.push(args.join(" "));
  const calls = [];
  globalThis.fetch = async (url, options) => {
    const target = String(url);
    calls.push({ url: target, options });
    if (target === "https://hc-ping.com/test") {
      return { ok: true, status: 200 };
    }
    return { status: 200, body: { cancel: async () => {} } };
  };
  try {
    const kv = fakeKv(null);
    await scheduled(
      { scheduledTime: Date.parse(NOW) },
      { STATUS_KV: kv, PROBE_HEARTBEAT_URL: "https://hc-ping.com/test" }
    );
    const pings = calls.filter((call) => call.url === "https://hc-ping.com/test");
    assert.equal(pings.length, 1);
    assert.equal(pings[0].options.method, "GET");
    assert.equal(kv.calls.put.length, 1);
    assert.equal(warnings.length, 0);

    // 失败的状态写入不发心跳 / failed state write must not ping
    calls.length = 0;
    const failingKv = {
      async get() {
        return null;
      },
      async put() {
        throw new Error("disk full");
      },
    };
    await scheduled(
      { scheduledTime: Date.parse(NOW) },
      { STATUS_KV: failingKv, PROBE_HEARTBEAT_URL: "https://hc-ping.com/test" }
    );
    assert.equal(calls.filter((call) => call.url === "https://hc-ping.com/test").length, 0);

    // 心跳失败不中断探测周期 / heartbeat failure stays best-effort
    globalThis.fetch = async (url) => {
      if (String(url) === "https://hc-ping.com/fail") {
        throw new Error("network down");
      }
      return { status: 200, body: { cancel: async () => {} } };
    };
    await scheduled(
      { scheduledTime: Date.parse(NOW) },
      { STATUS_KV: fakeKv(null), PROBE_HEARTBEAT_URL: "https://hc-ping.com/fail" }
    );
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /heartbeat/i);
  } finally {
    globalThis.fetch = originalFetch;
    console.warn = originalWarn;
  }
});
