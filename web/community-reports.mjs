import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const SECURITY = {
  "Cache-Control": "private, no-store",
  "Content-Security-Policy": "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow",
};

const OUTCOMES = new Set(["playable", "tweaks", "unplayable"]);
const RESOLUTIONS = new Set(["720p", "900p", "1080p", "other"]);
const PRESETS = new Set(["low", "medium", "high", "custom"]);
const RAM_CHANNELS = new Set(["dual", "single", "unknown"]);
const URL_PATTERN = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|gg|xyz|ru|cn|me|co|ly|be)\b)/i;
const MAX_BODY_BYTES = 2048;
const MAX_REPORTS_PER_GAME = 50;
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_WRITES = 5;

const rateBuckets = new Map();
const memoryStore = new Map();

function jsonResponse(request, status, payload, extra = {}) {
  return new Response(request.method === "HEAD" ? null : JSON.stringify(payload), {
    status,
    headers: { ...SECURITY, "Content-Type": "application/json; charset=utf-8", ...extra },
  });
}

function normalizeGpuKey(gpu) {
  return String(gpu || "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function gpuRoughMatch(selectedGpu, reportGpu) {
  const a = normalizeGpuKey(selectedGpu);
  const b = normalizeGpuKey(reportGpu);
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.includes(b) || b.includes(a)) return true;
  return false;
}

function sanitizeText(value, maxLen) {
  return String(value ?? "")
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/[<>]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

export function validateReportPayload(body) {
  if (!body || typeof body !== "object") return { error: "Invalid JSON payload." };
  if (typeof body.website === "string" && body.website.trim().length > 0) {
    return { honeypot: true };
  }
  const appid = Number(body.appid);
  if (!Number.isSafeInteger(appid) || appid < 1 || appid > 99_999_999) {
    return { error: "Choose a valid Steam AppID." };
  }
  const cpu = sanitizeText(body.cpu, 80);
  const gpu = sanitizeText(body.gpu, 80);
  if (cpu.length < 2 || gpu.length < 2) {
    return { error: "Enter both your processor (CPU) and graphics card (GPU)." };
  }
  const ramGb = Number(body.ramGb);
  if (!Number.isInteger(ramGb) || ramGb < 1 || ramGb > 256) {
    return { error: "System memory must be a whole number between 1 and 256 GB." };
  }
  const outcome = String(body.outcome || "").trim().toLowerCase();
  if (!OUTCOMES.has(outcome)) {
    return { error: "Select how the game ran (Runs well, Playable with tweaks, or Unplayable)." };
  }
  const resolution = RESOLUTIONS.has(String(body.resolution || "").toLowerCase())
    ? String(body.resolution).toLowerCase()
    : "720p";
  const preset = PRESETS.has(String(body.preset || "").toLowerCase())
    ? String(body.preset).toLowerCase()
    : "low";
  const ramChannel = RAM_CHANNELS.has(String(body.ramChannel || "").toLowerCase())
    ? String(body.ramChannel).toLowerCase()
    : "unknown";
  const rawNote = String(body.note ?? "");
  if (URL_PATTERN.test(rawNote)) {
    return { error: "Links are not allowed in playability notes." };
  }
  const note = sanitizeText(rawNote, 240);

  return {
    report: {
      id: randomUUID(),
      appid,
      cpu,
      gpu,
      gpuKey: normalizeGpuKey(gpu),
      ramGb,
      ramChannel,
      outcome,
      resolution,
      preset,
      note,
      createdAt: new Date().toISOString(),
    },
  };
}

function summarize(reports) {
  const summary = { total: reports.length, playable: 0, tweaks: 0, unplayable: 0 };
  for (const r of reports) {
    if (r.outcome === "playable") summary.playable++;
    else if (r.outcome === "tweaks") summary.tweaks++;
    else if (r.outcome === "unplayable") summary.unplayable++;
  }
  return summary;
}

function clientRateKey(request) {
  const rawIp =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("cf-connecting-ip")?.trim() ||
    request.headers.get("x-real-ip")?.trim() ||
    "local";
  return createHash("sha256").update(rawIp).digest("hex").slice(0, 16);
}

function checkRateLimit(request) {
  const key = clientRateKey(request);
  const now = Date.now();
  const recent = (rateBuckets.get(key) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (recent.length >= RATE_MAX_WRITES) {
    rateBuckets.set(key, recent);
    return false;
  }
  recent.push(now);
  rateBuckets.set(key, recent);
  if (rateBuckets.size > 500) {
    for (const [k, list] of rateBuckets.entries()) {
      if (!list.some((ts) => now - ts < RATE_WINDOW_MS)) rateBuckets.delete(k);
    }
  }
  return true;
}

function detectStorage(env = process.env) {
  const upstashUrl = env.UPSTASH_REDIS_REST_URL || env.KV_REST_API_URL;
  const upstashToken = env.UPSTASH_REDIS_REST_TOKEN || env.KV_REST_API_TOKEN;
  if (upstashUrl && upstashToken) {
    return { kind: "upstash", url: upstashUrl.replace(/\/+$/, ""), token: upstashToken };
  }
  if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
    return {
      kind: "supabase",
      url: env.SUPABASE_URL.replace(/\/+$/, ""),
      key: env.SUPABASE_SERVICE_ROLE_KEY,
    };
  }
  if (env.REPORTS_MEMORY_ONLY === "1") {
    return { kind: "memory" };
  }
  if (env.VERCEL !== "1") {
    const file = env.LOWSPEC_REPORTS_FILE || resolve(process.cwd(), ".dist/community-reports.json");
    return { kind: "local", file };
  }
  return { kind: "unconfigured" };
}

function loadLocalFile(file) {
  try {
    if (!existsSync(file)) return {};
    const parsed = JSON.parse(readFileSync(file, "utf8"));
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function saveLocalFile(file, data) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(data, null, 2), "utf8");
}

async function readReports(appid, storage) {
  if (storage.kind === "unconfigured") return [];
  if (storage.kind === "memory") {
    return [...(memoryStore.get(String(appid)) || [])];
  }
  if (storage.kind === "local") {
    const all = loadLocalFile(storage.file);
    return Array.isArray(all[String(appid)]) ? all[String(appid)] : [];
  }
  if (storage.kind === "upstash") {
    const key = `lowspec:reports:${appid}`;
    const res = await fetch(`${storage.url}/lrange/${encodeURIComponent(key)}/0/${MAX_REPORTS_PER_GAME - 1}`, {
      headers: { Authorization: `Bearer ${storage.token}` },
    });
    if (!res.ok) throw new Error(`Upstash read failed (${res.status})`);
    const data = await res.json();
    const list = Array.isArray(data?.result) ? data.result : [];
    return list
      .map((item) => {
        try {
          return typeof item === "string" ? JSON.parse(item) : item;
        } catch {
          return null;
        }
      })
      .filter(Boolean);
  }
  if (storage.kind === "supabase") {
    const endpoint = `${storage.url}/rest/v1/community_reports?appid=eq.${appid}&order=created_at.desc&limit=${MAX_REPORTS_PER_GAME}`;
    const res = await fetch(endpoint, {
      headers: {
        apikey: storage.key,
        Authorization: `Bearer ${storage.key}`,
      },
    });
    if (!res.ok) throw new Error(`Supabase read failed (${res.status})`);
    const rows = await res.json();
    return (Array.isArray(rows) ? rows : []).map((r) => ({
      id: r.id,
      appid: Number(r.appid),
      cpu: r.cpu,
      gpu: r.gpu,
      gpuKey: normalizeGpuKey(r.gpu),
      ramGb: Number(r.ram_gb),
      ramChannel: r.ram_channel || "unknown",
      outcome: r.outcome,
      resolution: r.resolution || "720p",
      preset: r.preset || "low",
      note: r.note || "",
      createdAt: r.created_at,
    }));
  }
  return [];
}

async function writeReport(report, storage) {
  if (storage.kind === "unconfigured") {
    throw new Error("Community report storage is not configured.");
  }
  if (storage.kind === "memory") {
    const key = String(report.appid);
    const list = [report, ...(memoryStore.get(key) || [])].slice(0, MAX_REPORTS_PER_GAME);
    memoryStore.set(key, list);
    return;
  }
  if (storage.kind === "local") {
    const all = loadLocalFile(storage.file);
    const key = String(report.appid);
    const prev = Array.isArray(all[key]) ? all[key] : [];
    all[key] = [report, ...prev].slice(0, MAX_REPORTS_PER_GAME);
    saveLocalFile(storage.file, all);
    return;
  }
  if (storage.kind === "upstash") {
    const key = `lowspec:reports:${report.appid}`;
    const pipeline = [
      ["LPUSH", key, JSON.stringify(report)],
      ["LTRIM", key, 0, MAX_REPORTS_PER_GAME - 1],
    ];
    const res = await fetch(`${storage.url}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${storage.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(pipeline),
    });
    if (!res.ok) throw new Error(`Upstash write failed (${res.status})`);
    return;
  }
  if (storage.kind === "supabase") {
    const res = await fetch(`${storage.url}/rest/v1/community_reports`, {
      method: "POST",
      headers: {
        apikey: storage.key,
        Authorization: `Bearer ${storage.key}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify({
        id: report.id,
        appid: report.appid,
        cpu: report.cpu,
        gpu: report.gpu,
        ram_gb: report.ramGb,
        ram_channel: report.ramChannel,
        outcome: report.outcome,
        resolution: report.resolution,
        preset: report.preset,
        note: report.note,
        created_at: report.createdAt,
      }),
    });
    if (!res.ok) throw new Error(`Supabase write failed (${res.status})`);
  }
}

async function readJsonBody(request) {
  if (request.headers.get("content-type")?.split(";")[0]?.trim() !== "application/json" || !request.body) {
    return null;
  }
  const reader = request.body.getReader();
  const buffer = new Uint8Array(MAX_BODY_BYTES);
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (size + value.length > buffer.length) {
        await reader.cancel();
        return null;
      }
      buffer.set(value, size);
      size += value.length;
    }
    return JSON.parse(new TextDecoder().decode(buffer.subarray(0, size)));
  } catch {
    return null;
  }
}

export async function handleReportsRequest(request, envOverride) {
  const env = envOverride ? { ...process.env, ...envOverride } : process.env;
  const url = new URL(request.url);
  const storage = detectStorage(env);

  if (request.method === "GET" || request.method === "HEAD") {
    const appid = Number(url.searchParams.get("appid"));
    if (!Number.isSafeInteger(appid) || appid < 1) {
      return jsonResponse(request, 400, { error: "Choose a valid Steam AppID." });
    }
    const selectedGpu = url.searchParams.get("gpu") || "";
    try {
      const rawReports = await readReports(appid, storage);
      const sorted = [...rawReports].sort((a, b) => {
        const aMatch = selectedGpu && gpuRoughMatch(selectedGpu, a.gpu) ? 1 : 0;
        const bMatch = selectedGpu && gpuRoughMatch(selectedGpu, b.gpu) ? 1 : 0;
        if (bMatch !== aMatch) return bMatch - aMatch;
        return String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
      });
      const gpuReports = selectedGpu ? sorted.filter((r) => gpuRoughMatch(selectedGpu, r.gpu)) : [];
      return jsonResponse(request, 200, {
        appid,
        writable: storage.kind !== "unconfigured",
        storage: storage.kind,
        summary: summarize(sorted),
        gpuSummary: selectedGpu ? { gpu: selectedGpu, ...summarize(gpuReports) } : null,
        reports: sorted.slice(0, 30),
      });
    } catch {
      return jsonResponse(request, 503, { error: "Community reports are temporarily unavailable." });
    }
  }

  if (request.method === "POST") {
    const origin = request.headers.get("origin");
    if (origin && origin !== url.origin) {
      return jsonResponse(request, 403, { error: "Same-origin requests only." });
    }
    if (storage.kind === "unconfigured") {
      return jsonResponse(request, 503, {
        error: "Community report storage is being connected. Please check back shortly.",
      });
    }
    if (!checkRateLimit(request)) {
      return jsonResponse(request, 429, { error: "Too many reports submitted recently. Please wait a few minutes." });
    }
    const body = await readJsonBody(request);
    const parsed = validateReportPayload(body);
    if (parsed.honeypot) {
      return jsonResponse(request, 201, { saved: true });
    }
    if (parsed.error) {
      return jsonResponse(request, 400, { error: parsed.error });
    }
    try {
      await writeReport(parsed.report, storage);
      const updated = await readReports(parsed.report.appid, storage);
      return jsonResponse(request, 201, {
        saved: true,
        report: parsed.report,
        summary: summarize(updated),
      });
    } catch {
      return jsonResponse(request, 503, { error: "Could not save your report right now. Please try again." });
    }
  }

  return jsonResponse(request, 405, { error: "Method not allowed." }, { Allow: "GET, HEAD, POST" });
}

export function createReportsHandler(envOverride) {
  return {
    fetch(request) {
      return handleReportsRequest(request, envOverride);
    },
  };
}

export function clearMemoryReportsForTest() {
  memoryStore.clear();
  rateBuckets.clear();
}
