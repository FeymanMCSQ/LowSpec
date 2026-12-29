import assert from "node:assert/strict";
import test from "node:test";
import { clearMemoryReportsForTest, createReportsHandler, validateReportPayload } from "../web/community-reports.mjs";
import { compatibilityReason } from "../prototype/public/verdict.mjs";

test("community reports validate schema, reject URLs, and honor honeypot", async () => {
  clearMemoryReportsForTest();
  const handler = createReportsHandler({ REPORTS_MEMORY_ONLY: "1", VERCEL: "1" });
  const post = (body, origin = "https://lowspec.test") =>
    handler.fetch(
      new Request("https://lowspec.test/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: origin },
        body: JSON.stringify(body),
      })
    );

  // Cross-origin rejected
  assert.equal((await post({ appid: 271590 }, "https://evil.test")).status, 403);

  // Missing required fields rejected
  assert.equal((await post({ appid: 271590, cpu: "i5-8265U", gpu: "Intel UHD 620", ramGb: 8 })).status, 400);

  // Links inside notes blocked to stop spam
  const linkAttempt = await post({
    appid: 271590,
    cpu: "Intel Core i5-8265U",
    gpu: "Intel UHD Graphics 620",
    ramGb: 8,
    outcome: "playable",
    note: "Check https://spam.example.com for more",
  });
  assert.equal(linkAttempt.status, 400);

  // Honeypot returns 201 silently without storing
  const botAttempt = await post({
    appid: 271590,
    cpu: "Intel Core i5-8265U",
    gpu: "Intel UHD Graphics 620",
    ramGb: 8,
    outcome: "playable",
    website: "https://bot.example",
  });
  assert.equal(botAttempt.status, 201);
  const afterBot = await (await handler.fetch(new Request("https://lowspec.test/api/reports?appid=271590"))).json();
  assert.equal(afterBot.summary.total, 0);

  // Valid submissions persist, aggregate, and sort matching GPU first
  const ok1 = await post({
    appid: 1174180,
    cpu: "Intel Core i5-1235U",
    gpu: "Intel Iris Xe (80 EU)",
    ramGb: 16,
    ramChannel: "dual",
    outcome: "playable",
    resolution: "720p",
    preset: "low",
    note: "Runs around 30 FPS with FSR Balanced.",
  });
  assert.equal(ok1.status, 201);

  const ok2 = await post({
    appid: 1174180,
    cpu: "Intel Core i5-8265U",
    gpu: "Intel UHD Graphics 620",
    ramGb: 8,
    ramChannel: "single",
    outcome: "unplayable",
    resolution: "720p",
    preset: "low",
    note: "Stutters heavily on single-channel 8 GB.",
  });
  assert.equal(ok2.status, 201);

  const getRes = await handler.fetch(
    new Request("https://lowspec.test/api/reports?appid=1174180&gpu=Intel%20UHD%20Graphics%20620")
  );
  assert.equal(getRes.status, 200);
  const data = await getRes.json();
  assert.equal(data.writable, true);
  assert.equal(data.summary.total, 2);
  assert.equal(data.summary.playable, 1);
  assert.equal(data.summary.unplayable, 1);
  assert.equal(data.gpuSummary.total, 1);
  assert.equal(data.gpuSummary.unplayable, 1);
  assert.equal(data.reports[0].gpu, "Intel UHD Graphics 620");

  // Unconfigured Vercel env degrades gracefully
  const unconfigured = createReportsHandler({
    VERCEL: "1",
    UPSTASH_REDIS_REST_URL: "",
    UPSTASH_REDIS_REST_TOKEN: "",
    KV_REST_API_URL: "",
    KV_REST_API_TOKEN: "",
    SUPABASE_URL: "",
    SUPABASE_SERVICE_ROLE_KEY: "",
    REPORTS_MEMORY_ONLY: "",
  });
  const unconfGet = await (await unconfigured.fetch(new Request("https://lowspec.test/api/reports?appid=1174180"))).json();
  assert.equal(unconfGet.writable, false);
  assert.equal(unconfGet.summary.total, 0);
});

test("sharper borderline and estimated reasons name exact bottlenecks without inventing FPS", () => {
  const borderlineGpu = {
    type: "borderline",
    tier: {
      components: {
        cpu: { state: "meets", evidence: "hardware_estimate" },
        gpu: { state: "borderline", evidence: "hardware_estimate" },
        ram: { state: "meets", evidence: "listed_ram" },
      },
    },
  };
  assert.match(compatibilityReason(borderlineGpu), /processor and memory meet.*graphics sits right near.*720p Low/i);

  const estimatedBelowGpu = {
    type: "estimated",
    tier: {
      components: {
        cpu: { state: "meets", evidence: "hardware_estimate" },
        gpu: { state: "estimated_below", evidence: "hardware_estimate" },
        ram: { state: "meets", evidence: "listed_ram" },
      },
    },
  };
  assert.match(compatibilityReason(estimatedBelowGpu), /processor and memory meet.*graphics falls below/i);
  assert.equal(validateReportPayload({ appid: 1, cpu: "i5", gpu: "UHD", ramGb: 8, outcome: "tweaks", note: "<b>hi</b>" }).report.note, "bhi/b");
});
