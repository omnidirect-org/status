// 监控配置与共享常量，定义所有被探测的公开端点。
// Monitoring configuration and shared constants for all probed public endpoints.

export const PROBE_TIMEOUT_MS = 8000;
export const OUTAGE_FAILURE_THRESHOLD = 2;
export const MAX_RECENT_SAMPLES = 288;
export const MAX_DAILY_DAYS = 90;
export const STATE_KV_KEY = "state:v1";

export const STATUS_PAGE_URL = "https://status.ofqfw.org/";
export const PROBE_USER_AGENT = "Omnidirectional-Status/1.0 (+https://status.ofqfw.org)";

// TARGETS 列出所有被监控的公开端点 / TARGETS lists every monitored public endpoint
export const TARGETS = Object.freeze([
  Object.freeze({
    id: "portal",
    name: "Portal",
    nameZh: "门户",
    url: "https://www.ofqfw.org/",
  }),
  Object.freeze({
    id: "docs",
    name: "Docs",
    nameZh: "文档中心",
    url: "https://docs.ofqfw.org/",
  }),
  Object.freeze({
    id: "code",
    name: "Code Search & Git Mirror",
    nameZh: "代码搜索与 Git 镜像",
    url: "https://code.ofqfw.org/",
  }),
  Object.freeze({
    id: "dl",
    name: "Distribution",
    nameZh: "软件分发",
    url: "https://dl.ofqfw.org/",
  }),
  Object.freeze({
    id: "play",
    name: "Playground",
    nameZh: "在线沙箱",
    url: "https://play.ofqfw.org/",
  }),
  Object.freeze({
    id: "blog",
    name: "Blog",
    nameZh: "博客",
    url: "https://blog.ofqfw.org/",
  }),
  Object.freeze({
    id: "changelog",
    name: "Changelog",
    nameZh: "更新日志",
    url: "https://changelog.ofqfw.org/",
  }),
  Object.freeze({
    id: "discuss",
    name: "Discussions",
    nameZh: "讨论",
    url: "https://discuss.ofqfw.org/",
  }),
  Object.freeze({
    id: "security",
    name: "Security Advisories",
    nameZh: "安全公告",
    url: "https://security.ofqfw.org/",
  }),
  Object.freeze({
    id: "security-spare",
    name: "Security Mirror",
    nameZh: "安全公告备站",
    url: "https://security-spare.ofqfw.org/",
  }),
  Object.freeze({
    id: "burryn",
    name: "Burryn Showcase",
    nameZh: "Burryn 展示",
    url: "https://burryn.ofqfw.org/",
  }),
]);

// VALID_STATUSES 是所有对外暴露的状态取值 / VALID_STATUSES lists every public status value
export const VALID_STATUSES = Object.freeze([
  "operational",
  "degraded",
  "outage",
  "unknown",
]);
