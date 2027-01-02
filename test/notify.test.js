// Telegram 通知单元测试 / unit tests for Telegram notifications

import test from "node:test";
import assert from "node:assert/strict";

import { TARGETS } from "../src/config.js";
import {
  buildDailyDigestMessage,
  buildTransitionMessage,
  sendTelegramMessage,
  shouldSendDailyDigest,
} from "../src/notify.js";
import { applyProbeResults, createEmptyState } from "../src/probe.js";

function assertNoEmoji(text) {
  assert.equal(/\p{Extended_Pictographic}/u.test(text), false);
  // 通知为纯英文 ASCII 文本 / notifications are plain ASCII English
  assert.equal(/^[\x00-\x7F]*$/.test(text), true);
}

test("buildTransitionMessage formats an outage notice without emoji", () => {
  const message = buildTransitionMessage(
    {
      id: "portal",
      name: "Portal",
      url: "https://www.ofqfw.org/",
      type: "outage",
      status: "outage",
      ok: false,
      statusCode: 500,
      latencyMs: 300,
      error: "HTTP 500",
      checkedAt: "2026-01-15T12:00:00.000Z",
    },
    "2026-01-15T12:00:00.000Z"
  );

  assert.match(message, /\[OUTAGE\] Portal/);
  assert.match(message, /URL: https:\/\/www\.ofqfw\.org\//);
  assert.match(message, /Status: OUTAGE/);
  assert.match(message, /Detail: HTTP 500/);
  assert.match(message, /Checked at: 2026-01-15T12:00:00\.000Z/);
  assert.match(message, /https:\/\/status\.ofqfw\.org\//);
  assertNoEmoji(message);
});

test("buildTransitionMessage formats recovery and timeout details", () => {
  const recovered = buildTransitionMessage(
    {
      id: "blog",
      type: "recovered",
      status: "operational",
      ok: true,
      statusCode: 200,
      checks: "ignored",
    },
    "2026-01-15T12:05:00.000Z"
  );
  assert.match(recovered, /\[RECOVERED\] Blog/);
  assert.match(recovered, /URL: https:\/\/blog\.ofqfw\.org\//);
  assert.match(recovered, /Status: RECOVERED/);
  assert.match(recovered, /Detail: HTTP 200/);
  assertNoEmoji(recovered);

  const timeout = buildTransitionMessage(
    {
      id: "code",
      type: "outage",
      status: "outage",
      ok: false,
      statusCode: null,
      error: "timeout",
    },
    "2026-01-15T12:05:00.000Z"
  );
  assert.match(timeout, /\[OUTAGE\] Code Search & Git Mirror/);
  assert.match(timeout, /Detail: timeout/);
  assertNoEmoji(timeout);

  const network = buildTransitionMessage(
    {
      id: "burryn",
      type: "outage",
      status: "outage",
      ok: false,
      statusCode: null,
      error: "network_error",
    },
    "2026-01-15T12:05:00.000Z"
  );
  assert.match(network, /Detail: network error/);
  assertNoEmoji(network);
});

test("buildDailyDigestMessage summarizes every target and uptime", () => {
  const now = "2026-01-15T12:00:00.000Z";
  let state = createEmptyState(now);
  const results = TARGETS.map((target, index) => ({
    id: target.id,
    ok: target.id !== "code",
    statusCode: target.id !== "code" ? 200 : 500,
    latencyMs: 100 + index * 10,
    error: target.id !== "code" ? null : "HTTP 500",
  }));
  state = applyProbeResults(state, results, now).state;

  const digest = buildDailyDigestMessage(state, now);

  assert.match(digest, /Omnidirectional Foundation daily status digest/);
  assert.match(digest, /Date: 2026-01-15 \(UTC\)/);
  assert.match(digest, /Overall: degraded/);
  assert.match(digest, /- Portal \(https:\/\/www\.ofqfw\.org\/\): operational/);
  assert.match(digest, /- Code Search & Git Mirror .*: degraded/);
  assert.match(digest, /latency 120 ms/);
  assert.match(digest, /24h 100%, 90d 100%/);
  assert.match(digest, /https:\/\/status\.ofqfw\.org\//);
  assertNoEmoji(digest);

  const emptyDigest = buildDailyDigestMessage(createEmptyState(), now);
  assert.match(emptyDigest, /Overall: unknown/);
  assert.match(emptyDigest, /latency n\/a/);
  assert.match(emptyDigest, /24h n\/a, 90d n\/a/);
  assertNoEmoji(emptyDigest);
});

test("shouldSendDailyDigest only fires once per UTC day when configured", () => {
  const now = "2026-01-15T12:34:56.000Z";
  const state = { lastDigestDate: null };

  assert.equal(shouldSendDailyDigest({}, state, now), false);
  assert.equal(shouldSendDailyDigest({ DAILY_DIGEST_HOUR_UTC: "" }, state, now), false);
  assert.equal(shouldSendDailyDigest({ DAILY_DIGEST_HOUR_UTC: " " }, state, now), false);
  assert.equal(shouldSendDailyDigest({ DAILY_DIGEST_HOUR_UTC: "abc" }, state, now), false);
  assert.equal(shouldSendDailyDigest({ DAILY_DIGEST_HOUR_UTC: "3.5" }, state, now), false);
  assert.equal(shouldSendDailyDigest({ DAILY_DIGEST_HOUR_UTC: "24" }, state, now), false);
  assert.equal(shouldSendDailyDigest({ DAILY_DIGEST_HOUR_UTC: "-1" }, state, now), false);
  assert.equal(shouldSendDailyDigest({ DAILY_DIGEST_HOUR_UTC: "11" }, state, now), false);
  assert.equal(shouldSendDailyDigest({ DAILY_DIGEST_HOUR_UTC: "12" }, state, now), true);
  assert.equal(shouldSendDailyDigest({ DAILY_DIGEST_HOUR_UTC: "12" }, state, "not-a-date"), false);

  assert.equal(
    shouldSendDailyDigest(
      { DAILY_DIGEST_HOUR_UTC: "12" },
      { lastDigestDate: "2026-01-15" },
      now
    ),
    false
  );
  assert.equal(
    shouldSendDailyDigest(
      { DAILY_DIGEST_HOUR_UTC: "12" },
      { lastDigestDate: "2026-01-14" },
      now
    ),
    true
  );
  assert.equal(
    shouldSendDailyDigest(
      { DAILY_DIGEST_HOUR_UTC: "0" },
      state,
      "2026-01-15T00:00:00.000Z"
    ),
    true
  );
  assert.equal(
    shouldSendDailyDigest(
      { DAILY_DIGEST_HOUR_UTC: "23" },
      state,
      "2026-01-15T23:59:59.000Z"
    ),
    true
  );
  assert.equal(
    shouldSendDailyDigest(
      { DAILY_DIGEST_HOUR_UTC: 12 },
      state,
      now
    ),
    true
  );
});

test("sendTelegramMessage skips gracefully when credentials are missing", async () => {
  const originalWarn = console.warn;
  const warnings = [];
  console.warn = (...args) => warnings.push(args.join(" "));
  let fetchCalls = 0;
  const fetchImpl = async () => {
    fetchCalls += 1;
    return { ok: true, status: 200 };
  };

  try {
    const missingAll = await sendTelegramMessage({}, "hello", fetchImpl);
    assert.deepEqual(missingAll, { sent: false, skipped: true });

    const missingToken = await sendTelegramMessage(
      { TELEGRAM_CHAT_ID: "123" },
      "hello",
      fetchImpl
    );
    assert.deepEqual(missingToken, { sent: false, skipped: true });

    const missingChat = await sendTelegramMessage(
      { TELEGRAM_BOT_TOKEN: "token" },
      "hello",
      fetchImpl
    );
    assert.deepEqual(missingChat, { sent: false, skipped: true });

    const blank = await sendTelegramMessage(
      { TELEGRAM_BOT_TOKEN: "   ", TELEGRAM_CHAT_ID: "123" },
      "hello",
      fetchImpl
    );
    assert.deepEqual(blank, { sent: false, skipped: true });

    assert.equal(fetchCalls, 0);
    assert.equal(warnings.length, 4);
    assert.equal(warnings.every((line) => line.includes("skipped")), true);
  } finally {
    console.warn = originalWarn;
  }
});

test("sendTelegramMessage posts JSON to the Bot API with preview disabled", async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    return { ok: true, status: 200 };
  };

  const result = await sendTelegramMessage(
    { TELEGRAM_BOT_TOKEN: "TEST_TOKEN", TELEGRAM_CHAT_ID: "12345" },
    "hello world",
    fetchImpl
  );

  assert.deepEqual(result, { sent: true, skipped: false, status: 200 });
  assert.equal(calls.length, 1);
  assert.equal(
    calls[0].url,
    "https://api.telegram.org/botTEST_TOKEN/sendMessage"
  );
  assert.equal(calls[0].options.method, "POST");
  assert.equal(
    calls[0].options.headers["Content-Type"],
    "application/json"
  );
  assert.deepEqual(JSON.parse(calls[0].options.body), {
    chat_id: "12345",
    text: "hello world",
    disable_web_page_preview: true,
  });
});

test("sendTelegramMessage handles API errors and network failures without throwing", async () => {
  const originalWarn = console.warn;
  const warnings = [];
  console.warn = (...args) => warnings.push(args.join(" "));

  try {
    const failed = await sendTelegramMessage(
      { TELEGRAM_BOT_TOKEN: "SECRET_TOKEN", TELEGRAM_CHAT_ID: "12345" },
      "hello",
      async () => ({ ok: false, status: 500 })
    );
    assert.deepEqual(failed, { sent: false, skipped: false, status: 500 });

    const network = await sendTelegramMessage(
      { TELEGRAM_BOT_TOKEN: "SECRET_TOKEN", TELEGRAM_CHAT_ID: "12345" },
      "hello",
      async () => {
        throw new Error("network down");
      }
    );
    assert.deepEqual(network, {
      sent: false,
      skipped: false,
      error: "network_error",
    });

    assert.equal(warnings.length, 2);
    assert.equal(
      warnings.some((line) => line.includes("SECRET_TOKEN")),
      false
    );
  } finally {
    console.warn = originalWarn;
  }
});
