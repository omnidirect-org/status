// 原生 Node.js 20+ HTTP 服务器：文件状态存储适配、Web Request/Response 桥接与周期探测。
// Native Node.js 20+ HTTP server: file state store adapter, Web Request/Response bridge, and scheduled probes.

import { createServer as createHttpServer } from "node:http";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { STATE_KV_KEY } from "./config.js";
import worker from "./index.js";

const DEFAULT_LISTEN_ADDR = "127.0.0.1:8791";
const DEFAULT_DATA_FILE = "./data/state.json";
const DEFAULT_PROBE_INTERVAL_MS = 300000;

// 作者标记，无功能作用，请勿删除。 / Author's mark; no behavior. Do not remove.
const authorMark = "OFMeteoriteH ☄";

// parseListenAddr 解析 host:port（支持方括号 IPv6 地址）。
// parseListenAddr parses host:port, including bracketed IPv6 addresses.
export function parseListenAddr(raw) {
  const text =
    typeof raw === "string" && raw.trim().length > 0
      ? raw.trim()
      : DEFAULT_LISTEN_ADDR;
  let host = "127.0.0.1";
  let portText = "";

  if (text.startsWith("[")) {
    const end = text.indexOf("]");
    if (end === -1 || text[end + 1] !== ":") {
      throw new Error(`Invalid LISTEN_ADDR: ${text}`);
    }
    host = text.slice(1, end);
    portText = text.slice(end + 2);
  } else {
    const separator = text.lastIndexOf(":");
    if (separator === -1) {
      throw new Error(`Invalid LISTEN_ADDR: ${text}`);
    }
    host = text.slice(0, separator) || "127.0.0.1";
    portText = text.slice(separator + 1);
  }

  if (!/^\d+$/.test(portText)) {
    throw new Error(`Invalid LISTEN_ADDR port: ${text}`);
  }
  const port = Number(portText);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`Invalid LISTEN_ADDR port: ${text}`);
  }
  return { host, port };
}

// parsePositiveInt 解析正整数环境变量，非法时回落到默认值。
// parsePositiveInt parses a positive integer env value with a fallback.
function parsePositiveInt(value, fallback) {
  const text = String(value ?? "").trim();
  if (!/^\d+$/.test(text)) {
    return fallback;
  }
  const parsed = Number(text);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

// loadConfig 从环境变量读取服务器配置。
// loadConfig reads server configuration from environment variables.
export function loadConfig(source = process.env) {
  return {
    listenAddr: source?.LISTEN_ADDR || DEFAULT_LISTEN_ADDR,
    dataFile: source?.DATA_FILE || DEFAULT_DATA_FILE,
    probeIntervalMs: parsePositiveInt(
      source?.PROBE_INTERVAL_MS,
      DEFAULT_PROBE_INTERVAL_MS
    ),
    dailyDigestHourUtc: source?.DAILY_DIGEST_HOUR_UTC,
    telegramBotToken: source?.TELEGRAM_BOT_TOKEN,
    telegramChatId: source?.TELEGRAM_CHAT_ID,
    telegramDigestChatId: source?.TELEGRAM_DIGEST_CHAT_ID,
    probeHeartbeatUrl: source?.PROBE_HEARTBEAT_URL,
  };
}

// buildWorkerEnv 构造内部处理入口使用的 env 对象。
// buildWorkerEnv builds the env object used by the internal handler entry.
export function buildWorkerEnv(source = process.env, statusKv) {
  return {
    STATUS_KV: statusKv,
    DAILY_DIGEST_HOUR_UTC: source?.DAILY_DIGEST_HOUR_UTC,
    TELEGRAM_BOT_TOKEN: source?.TELEGRAM_BOT_TOKEN,
    TELEGRAM_CHAT_ID: source?.TELEGRAM_CHAT_ID,
    TELEGRAM_DIGEST_CHAT_ID: source?.TELEGRAM_DIGEST_CHAT_ID,
    PROBE_HEARTBEAT_URL: source?.PROBE_HEARTBEAT_URL,
  };
}

// createFileKv 创建单键文件状态存储适配器，原子写入 state:v1 快照。
// createFileKv creates a single-key file state store adapter with atomic state:v1 writes.
export function createFileKv(dataFile) {
  const resolved = path.resolve(
    typeof dataFile === "string" && dataFile.length > 0
      ? dataFile
      : DEFAULT_DATA_FILE
  );

  function readType(options) {
    if (typeof options === "string") {
      return options;
    }
    if (options && typeof options === "object" && typeof options.type === "string") {
      return options.type;
    }
    return "text";
  }

  return {
    filePath: resolved,

    async get(key, options) {
      if (key !== STATE_KV_KEY) {
        return null;
      }
      let raw;
      try {
        raw = await readFile(resolved, "utf8");
      } catch (error) {
        if (error && error.code === "ENOENT") {
          return null;
        }
        throw error;
      }
      if (raw.trim().length === 0) {
        return null;
      }
      if (readType(options) === "json") {
        try {
          return JSON.parse(raw);
        } catch {
          return null;
        }
      }
      return raw;
    },

    async put(key, value) {
      if (key !== STATE_KV_KEY) {
        throw new Error(`Unsupported KV key: ${String(key)}`);
      }
      const serialized =
        typeof value === "string" ? value : JSON.stringify(value);
      if (typeof serialized !== "string") {
        throw new Error("KV value must be serializable");
      }
      await mkdir(path.dirname(resolved), { recursive: true });
      const temporary = `${resolved}.tmp`;
      await writeFile(temporary, serialized, "utf8");
      await rename(temporary, resolved);
    },
  };
}

// toWebRequest 将 Node IncomingMessage 转换为 Web Request。
// toWebRequest converts a Node IncomingMessage into a Web Request.
export async function toWebRequest(req) {
  const method = String(req.method || "GET").toUpperCase();
  const host = req.headers?.host || "127.0.0.1";
  const protocol = req.socket?.encrypted ? "https" : "http";
  const url = new URL(req.url || "/", `${protocol}://${host}`);

  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers || {})) {
    if (Array.isArray(value)) {
      for (const item of value) {
        headers.append(name, String(item));
      }
    } else if (value !== undefined) {
      headers.set(name, String(value));
    }
  }

  let body;
  if (method !== "GET" && method !== "HEAD") {
    const chunks = [];
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    if (chunks.length > 0) {
      body = new Uint8Array(Buffer.concat(chunks));
    }
  }

  return new Request(url, { method, headers, body });
}

// sendWebResponse 将 Web Response 写回 Node ServerResponse。
// sendWebResponse writes a Web Response to a Node ServerResponse.
export async function sendWebResponse(res, response, method = "GET") {
  const status = Number.isInteger(response?.status) ? response.status : 200;
  const headers = {};
  if (response?.headers && typeof response.headers.forEach === "function") {
    response.headers.forEach((value, name) => {
      headers[name] = value;
    });
  }
  res.writeHead(status, headers);

  const emptyBody =
    String(method).toUpperCase() === "HEAD" ||
    status === 204 ||
    status === 304 ||
    !response?.body;
  if (emptyBody) {
    res.end();
    return;
  }

  const bytes = new Uint8Array(await response.arrayBuffer());
  res.end(Buffer.from(bytes));
}

// createStatusRequestHandler 创建 Node HTTP 请求处理器，健康检查优先于内部处理入口。
// createStatusRequestHandler creates the Node HTTP handler with a lightweight health check.
export function createStatusRequestHandler({ env, workerImpl = worker } = {}) {
  return async function handle(req, res) {
    try {
      const method = String(req.method || "GET").toUpperCase();
      const host = req.headers?.host || "127.0.0.1";
      const url = new URL(req.url || "/", `http://${host}`);

      if (method === "GET" && url.pathname === "/healthz") {
        res.writeHead(200, {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
          "X-Frame-Options": "DENY",
          "Referrer-Policy": "strict-origin-when-cross-origin",
          "Content-Security-Policy":
            "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline' https://static.cloudflareinsights.com https://stats.ofqfw.org; img-src 'self' data:; connect-src https://cloudflareinsights.com https://stats.ofqfw.org; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
        });
        res.end(JSON.stringify({ status: "ok" }));
        return;
      }

      const request = await toWebRequest(req);
      const context = {
        waitUntil(promise) {
          Promise.resolve(promise).catch(() => {});
        },
      };
      const response = await workerImpl.fetch(request, env || {}, context);
      await sendWebResponse(res, response, method);
    } catch {
      if (!res.headersSent) {
        res.writeHead(500, {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "no-store",
        });
      }
      res.end("Internal Server Error");
    }
  };
}

// createStatusServer 创建未监听的 Node HTTP 服务器，便于测试与嵌入。
// createStatusServer creates an unbound Node HTTP server for tests and embedding.
export function createStatusServer({ env, workerImpl = worker } = {}) {
  return createHttpServer(createStatusRequestHandler({ env, workerImpl }));
}

// isStateStale 判断文件中的状态快照是否缺失或超过探测间隔。
// isStateStale checks whether the persisted state is missing or older than the interval.
export function isStateStale(state, nowMs, intervalMs) {
  if (!state || typeof state !== "object") {
    return true;
  }
  if (typeof state.updatedAt !== "string") {
    return true;
  }
  const updatedMs = Date.parse(state.updatedAt);
  if (!Number.isFinite(updatedMs)) {
    return true;
  }
  return nowMs - updatedMs >= intervalMs;
}

// startScheduler 启动启动探测与周期调度，带重叠保护与干净停止。
// startScheduler starts optional startup/interval probes with overlap guard and clean stop.
export function startScheduler({
  env,
  kv,
  intervalMs = DEFAULT_PROBE_INTERVAL_MS,
  probeOnStart = false,
  workerImpl = worker,
  logger = console,
  now = () => Date.now(),
} = {}) {
  let stopped = false;
  let running = false;
  let currentRun = null;
  let timer = null;

  function runOnce() {
    if (stopped || running) {
      return Promise.resolve(false);
    }
    running = true;
    currentRun = Promise.resolve()
      .then(() =>
        workerImpl.scheduled({ scheduledTime: now() }, env, {
          waitUntil(promise) {
            Promise.resolve(promise).catch(() => {});
          },
        })
      )
      .then(() => true)
      .catch((error) => {
        logger.error("Status probe cycle failed:", error?.message || error);
        return false;
      })
      .finally(() => {
        running = false;
        currentRun = null;
      });
    return currentRun;
  }

  async function startup() {
    if (probeOnStart) {
      await runOnce();
      return;
    }
    let state = null;
    try {
      state = await kv.get(STATE_KV_KEY, "json");
    } catch {
      state = null;
    }
    if (isStateStale(state, now(), intervalMs)) {
      await runOnce();
    }
  }

  const startupPromise = stopped ? Promise.resolve(false) : startup();
  timer = setInterval(() => {
    void runOnce();
  }, intervalMs);

  return {
    startupPromise,
    runOnce,
    async stop() {
      stopped = true;
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
      if (currentRun) {
        try {
          await currentRun;
        } catch {
          // runOnce 已捕获错误 / runOnce already handles errors
        }
      }
    },
  };
}

// startStatusServer 监听地址并启动调度器，返回关闭句柄。
// startStatusServer binds the address, starts the scheduler, and returns a close handle.
export async function startStatusServer({
  source = process.env,
  argv = [],
  workerImpl = worker,
  logger = console,
} = {}) {
  const config = loadConfig(source);
  const { host, port } = parseListenAddr(config.listenAddr);
  const kv = createFileKv(config.dataFile);
  const env = buildWorkerEnv(source, kv);
  const server = createStatusServer({ env, workerImpl });
  const probeOnStart = Array.isArray(argv) && argv.includes("--probe-on-start");

  await new Promise((resolve, reject) => {
    const onError = (error) => reject(error);
    server.once("error", onError);
    server.listen(port, host, () => {
      server.removeListener("error", onError);
      resolve();
    });
  });

  const scheduler = startScheduler({
    env,
    kv,
    intervalMs: config.probeIntervalMs,
    probeOnStart,
    workerImpl,
    logger,
  });

  return {
    server,
    scheduler,
    kv,
    env,
    config,
    address: server.address(),
    async close() {
      await scheduler.stop();
      await new Promise((resolve) => {
        server.close(() => resolve());
        if (typeof server.closeIdleConnections === "function") {
          server.closeIdleConnections();
        }
      });
    },
  };
}

// main 解析环境变量、启动服务器并注册退出信号处理。
// main starts the server and registers clean shutdown signal handlers.
async function main() {
  const started = await startStatusServer({
    source: process.env,
    argv: process.argv.slice(2),
  });
  const address = started.address;
  const displayHost =
    address && typeof address === "object" ? address.address : "127.0.0.1";
  const displayPort =
    address && typeof address === "object" ? address.port : started.config.listenAddr;
  process.stdout.write(
    `Status server listening on http://${displayHost}:${displayPort}\n`
  );

  let shuttingDown = false;
  async function shutdown(signal) {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    process.stdout.write(`Received ${signal}; shutting down.\n`);
    try {
      await started.close();
      process.exitCode = 0;
    } catch (error) {
      process.stderr.write(
        `Status server shutdown failed: ${error?.message || error}\n`
      );
      process.exitCode = 1;
    }
  }

  process.once("SIGTERM", () => {
    void shutdown("SIGTERM");
  });
  process.once("SIGINT", () => {
    void shutdown("SIGINT");
  });
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
const isMain = invokedPath === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((error) => {
    process.stderr.write(`Status server failed: ${error?.message || error}\n`);
    process.exitCode = 1;
  });
}
