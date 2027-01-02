// 原生 Node 服务器单元测试：文件状态存储原子写入与 HTTP 路由。
// Unit tests for the native Node server: file state store atomic writes and HTTP routes.

import test, { after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { TARGETS } from "../src/config.js";
import { applyProbeResults, createEmptyState } from "../src/probe.js";
import { createFileKv, createStatusServer } from "../src/server.mjs";

const tempDirs = [];

async function makeTempDir(label) {
  const dir = await mkdtemp(path.join(os.tmpdir(), `ofqfw-status-${label}-`));
  tempDirs.push(dir);
  return dir;
}

after(async () => {
  for (const dir of tempDirs) {
    await rm(dir, { recursive: true, force: true });
  }
});

function buildState(nowIso) {
  const results = TARGETS.map((target) => ({
    id: target.id,
    ok: true,
    statusCode: 200,
    latencyMs: 90,
    error: null,
  }));
  return applyProbeResults(createEmptyState(nowIso), results, nowIso).state;
}

async function withServer(env, run) {
  const server = createStatusServer({ env });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  try {
    return await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test("createFileKv reads and writes state:v1 atomically and loads snapshots", async () => {
  const dir = await makeTempDir("kv");
  const dataFile = path.join(dir, "nested", "state.json");
  const kv = createFileKv(dataFile);

  assert.equal(await kv.get("state:v1", "json"), null);
  assert.equal(await kv.get("other:key", "json"), null);

  const state = buildState("2026-01-15T12:00:00.000Z");
  await kv.put("state:v1", JSON.stringify(state));

  const raw = await readFile(dataFile, "utf8");
  assert.deepEqual(JSON.parse(raw), state);
  assert.deepEqual(await kv.get("state:v1", "json"), state);
  assert.equal(await kv.get("state:v1"), raw);

  await assert.rejects(() => stat(`${dataFile}.tmp`), { code: "ENOENT" });
  await assert.rejects(() => kv.put("state:v2", "{}"), /Unsupported KV key/);

  const exported = buildState("2026-01-15T12:05:00.000Z");
  await writeFile(dataFile, JSON.stringify(exported), "utf8");
  assert.deepEqual(await kv.get("state:v1", "json"), exported);
});

test("HTTP GET / renders the status page and GET /healthz returns ok JSON", async () => {
  const dir = await makeTempDir("http");
  const dataFile = path.join(dir, "state.json");
  const kv = createFileKv(dataFile);
  const state = buildState(new Date().toISOString());
  await kv.put("state:v1", JSON.stringify(state));

  await withServer({ STATUS_KV: kv }, async (baseUrl) => {
    const health = await fetch(`${baseUrl}/healthz`);
    assert.equal(health.status, 200);
    assert.equal(health.headers.get("cache-control"), "no-store");
    assert.match(health.headers.get("content-type"), /^application\/json/);
    assert.deepEqual(await health.json(), { status: "ok" });

    const page = await fetch(`${baseUrl}/`);
    assert.equal(page.status, 200);
    assert.match(page.headers.get("content-type"), /^text\/html/);
    assert.equal(page.headers.get("cache-control"), "public, max-age=30");
    const html = await page.text();
    assert.match(html, /Omnidirectional Foundation status/);
    assert.match(html, /All systems operational/);
    assert.match(html, /运行正常/);

    const snapshot = await fetch(`${baseUrl}/status.json`);
    assert.equal(snapshot.status, 200);
    const body = await snapshot.json();
    assert.equal(body.overall, "operational");
    assert.equal(body.services.length, TARGETS.length);

    const missing = await fetch(`${baseUrl}/missing`);
    assert.equal(missing.status, 404);
  });
});
