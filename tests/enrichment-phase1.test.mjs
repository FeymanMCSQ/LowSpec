import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { assessmentFor } from "../prototype/performance/assessment.mjs";
import { HARDWARE_REFERENCE } from "../prototype/performance/model.mjs";
import { LOCAL_CATALOGUE } from "../web/catalogue.mjs";
import { searchCatalogue } from "../web/full-discovery.mjs";
import { sqliteBinding } from "../web/sqlite-binding.mjs";
import worker from "../web/worker.mjs";

function parseViaPython(text, mode = "scoped") {
  const fn = mode === "primary" ? "parse_primary" : "parse_requirements";
  const out = execFileSync("python", [
    "-c",
    `import json, sys; from steam_pipeline.normalize import ${fn}; print(json.dumps(${fn}(sys.stdin.read())))`,
  ], { input: text, encoding: "utf8" });
  return JSON.parse(out);
}

function servingRow(parsed, era = 2) {
  return {
    source_id: "steam-full-market",
    cpu: parsed.cpu ? JSON.stringify(parsed.cpu) : null,
    gpu: parsed.gpu ? JSON.stringify(parsed.gpu) : null,
    ram_mib: parsed.ram_mib,
    gpu_vram_condition: Number(Boolean(parsed.gpu_vram_condition)),
    extra_hardware_conditions: Number(Boolean(parsed.extra_hardware_conditions)),
    era,
  };
}

test("Phase 1 per-model GPU capabilities enforce documented OpenGL and Vulkan ceilings strictly", () => {
  const uhd620 = assessmentFor({ cpu: "intel core i5-8250u", gpu: "intel uhd graphics 620", ram: 8, modernDirectX: true });
  const hd4000 = assessmentFor({ cpu: "intel core i5-3317u", gpu: "intel hd graphics 4000", ram: 4, modernDirectX: true });

  const ogl45Game = {
    source_id: "steam-full-market",
    cpu: JSON.stringify(["intel core 2 duo e8400"]),
    gpu: JSON.stringify({ options: [{ opengl: "4.5" }], unparsed_alternative: false }),
    ram_mib: 2048,
    gpu_vram_condition: 0,
    extra_hardware_conditions: 0,
    era: 2,
  };
  const uhdOgl = uhd620(ogl45Game);
  const hd4Ogl = hd4000(ogl45Game);
  assert.equal(uhdOgl.tier.components.gpu.state, "meets");
  assert.equal(uhdOgl.tier.components.gpu.evidence, "listed_opengl_support");
  // HD 4000 max Windows OpenGL is 4.0 -> OpenGL 4.5 MUST fail hard as below!
  assert.equal(hd4Ogl.type, "below");
  assert.equal(hd4Ogl.tier.components.gpu.evidence, "insufficient_opengl");

  const vulkanGame = {
    source_id: "steam-full-market",
    cpu: JSON.stringify(["intel core 2 duo e8400"]),
    gpu: JSON.stringify({ options: [{ vulkan: "1.2" }], unparsed_alternative: false }),
    ram_mib: 2048,
    gpu_vram_condition: 0,
    extra_hardware_conditions: 0,
    era: 2,
  };
  assert.equal(uhd620(vulkanGame).tier.components.gpu.evidence, "listed_vulkan_support");
  // HD 4000 has no Windows Vulkan support -> MUST fail hard as below!
  assert.equal(hd4000(vulkanGame).type, "below");
  assert.equal(hd4000(vulkanGame).tier.components.gpu.evidence, "unsupported_vulkan");
});

test("Phase 1 required-model hardware references include top P0/P1 missing GPUs and CPUs", () => {
  for (const gpu of ["intel arc a580", "amd radeon hd 3850", "amd radeon hd 4870", "amd radeon hd 2600", "nvidia geforce 8800 gts", "intel uhd graphics 730"]) {
    assert.ok(HARDWARE_REFERENCE.gpu[gpu], `Missing GPU reference: ${gpu}`);
  }
  for (const cpu of ["amd phenom x3 8750", "intel core i3-2100t", "intel core 2 duo e8200", "intel core i3-6300", "intel core i3-4150"]) {
    assert.ok(HARDWARE_REFERENCE.cpu[cpu], `Missing CPU reference: ${cpu}`);
  }
});

test("Audit synthetic controls end-to-end (real scoped parser -> assessmentFor on i5-8250U, GTX 980, 8 GiB, era 2)", () => {
  const evalControl = assessmentFor({
    cpu: "intel core i5-8250u",
    gpu: "nvidia gtx 980",
    ram: 8,
    modernDirectX: true,
  });

  // Control 1: Leading clock threshold must remain enforced as below / insufficient_clock_mhz.
  const c1 = evalControl(servingRow(parseViaPython(
    "CPU: 4.0 GHz Intel Core i5-750\nGraphics: GTX 460\nMemory: 4 GB RAM\n"
  )));
  assert.equal(c1.type, "below");
  assert.equal(c1.tier.evidence, "insufficient_clock_mhz");

  // Control 1b: Trailing clock alongside core annotation must also remain enforced.
  const c1b = evalControl(servingRow(parseViaPython(
    "CPU: Intel Core i5-750 (4 cores) @ 4.0 GHz\nGraphics: GTX 460\nMemory: 4 GB RAM\n"
  )));
  assert.equal(c1b.type, "below");
  assert.equal(c1b.tier.evidence, "insufficient_clock_mhz");

  // Control 1c: Trailing "or faster" clock exceeding documented stock baseMHz must also remain enforced.
  const c1c = evalControl(servingRow(parseViaPython(
    "CPU: Intel Core i5-750 @ 4.0 GHz or faster\nGraphics: GTX 460\nMemory: 4 GB RAM\n"
  )));
  assert.equal(c1c.type, "below");
  assert.equal(c1c.tier.evidence, "insufficient_clock_mhz");

  // Control 1d: Documented stock SKU clock (i5-7400 base = 3.00 GHz) stays descriptive.
  const c1dParsed = parseViaPython(
    "CPU: Intel Core i5-7400 CPU @ 3.00GHz\nGraphics: GTX 460\nMemory: 4 GB RAM\n"
  );
  assert.deepEqual(c1dParsed.cpu, ["intel core i5-7400"]);

  // Control 2: Shared VRAM tail must not weaken 6 GB branch in either branch order.
  const c2a = evalControl(servingRow(parseViaPython(
    "CPU: Intel Core i5-750\nGraphics: GTX 1060 (6GB VRAM) or RTX 3080, with a minimum of 4GB of VRAM\nMemory: 4 GB RAM\n"
  )));
  const c2b = evalControl(servingRow(parseViaPython(
    "CPU: Intel Core i5-750\nGraphics: RTX 3080 or GTX 1060 (6GB VRAM), with a minimum of 4GB of VRAM\nMemory: 4 GB RAM\n"
  )));
  assert.equal(c2a.type, "estimated");
  assert.equal(c2b.type, "estimated");

  // Control 3: Shader Model 5 must never be weakened to 3 in either order.
  const c3aParsed = parseViaPython(
    "CPU: Intel Core i5-750; Shader Model 3\nGraphics: GTX 460 Shader Model 5\nMemory: 4 GB RAM\n"
  );
  const c3bParsed = parseViaPython(
    "CPU: Intel Core i5-750; Shader Model 5\nGraphics: GTX 460 Shader Model 3\nMemory: 4 GB RAM\n"
  );
  assert.equal(c3aParsed.gpu.options[0].shader_model, "5");
  assert.equal(c3bParsed.gpu.options[0].shader_model, "5");
  const c3aVerdict = evalControl(servingRow(c3aParsed)).type;
  const c3bVerdict = evalControl(servingRow(c3bParsed)).type;
  assert.equal(c3aVerdict, c3bVerdict);
  assert.ok(["likely", "borderline"].includes(c3aVerdict));

  // Control 4: Real SQLite DB reconciliation rejects conflicting secondary 16 GB RAM and avoids false hard rejection.
  const c4Row = JSON.parse(execFileSync("python", [
    "-c",
    `import json, sqlite3
from pathlib import Path
from steam_pipeline.normalize import analyse
from steam_pipeline.reconcile import data_row, reconcile
db = sqlite3.connect(":memory:")
db.executescript(Path("steam_pipeline/schema.sql").read_text(encoding="utf-8"))
db.executescript(Path("steam_pipeline/requirement-text.sql").read_text(encoding="utf-8"))
db.execute("INSERT INTO snapshot VALUES ('test', 0)")
db.execute("INSERT INTO sources VALUES ('steam-primary', 'r1', 'sha1', 'https://example.invalid/1', 'unknown', 'unverified')")
db.execute("INSERT INTO sources VALUES ('backup-nik', 'r2', 'sha2', 'https://example.invalid/2', 'unknown', 'unverified')")
db.execute("INSERT INTO games VALUES (999999, 'Synthetic Control', 1, 0, 0, 'steam-primary')")
p_parsed, p_ev = analyse("CPU: Intel Core i5-750\\nGraphics: GTX 460\\n")
b_parsed, b_ev = analyse("CPU: Intel Core i7-8700\\nGraphics: GTX 1080\\nMemory: 16 GB RAM\\n")
db.execute("INSERT INTO requirement_analysis VALUES (?,?,?,?,?,?)", (999999, "windows", "minimum", "steam-primary", json.dumps(p_parsed), json.dumps(p_ev)))
db.execute("INSERT INTO requirement_analysis VALUES (?,?,?,?,?,?)", (999999, "windows", "minimum", "backup-nik", json.dumps(b_parsed), json.dumps(b_ev)))
db.execute("INSERT INTO requirements VALUES (?,?,?,?,?,?,?,?,?)", (999999, "windows", "minimum", *data_row("steam-primary", p_parsed)))
reconcile(db, [{"id": "steam-primary", "adapter": "steam_full_market"}, {"id": "backup-nik", "adapter": "nik_davis"}], {"steam-primary": {"selected_records": {"windows_minimum": 1}}, "backup-nik": {"selected_records": {}}})
row = db.execute("SELECT source_id, cpu, gpu, ram_mib, gpu_vram_condition, extra_hardware_conditions FROM requirements WHERE appid=999999").fetchone()
res = db.execute("SELECT selected_source, reason, conflicts FROM requirement_resolution WHERE appid=999999").fetchone()
print(json.dumps({"row": {"source_id": row[0], "cpu": row[1], "gpu": row[2], "ram_mib": row[3], "gpu_vram_condition": row[4], "extra_hardware_conditions": row[5], "era": 2}, "resolution": {"selected_source": res[0], "reason": res[1], "conflicts": json.loads(res[2])}}))`,
  ], { encoding: "utf8" }));
  assert.equal(c4Row.resolution.reason, "conflict");
  assert.deepEqual(c4Row.resolution.conflicts, ["cpu", "gpu"]);
  assert.equal(c4Row.row.ram_mib, null);
  const c4 = evalControl(c4Row.row);
  assert.equal(c4.type, "borderline");

  // Control 5: Frozen parse_primary leaves GForce GTX 1050 and Ryzen3 1200 unresolved.
  const c5 = parseViaPython("CPU: Ryzen3 1200\nGraphics: GForce GTX 1050\nMemory: 4 GB RAM\n", "primary");
  assert.equal(c5.cpu, null);
  assert.equal(c5.gpu, null);
});

test("catalogue_classifications excludes confirmed non-games from standalone recommendations while keeping them searchable", async (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  for (const file of ["schema.sql", "full-discovery.sql"]) {
    db.exec(readFileSync(new URL(`../web/${file}`, import.meta.url), "utf8"));
  }
  db.exec(`
    INSERT INTO catalogue VALUES (1, 'cls-fixture', 'private', '["Action","Utilities"]');
    INSERT INTO requirement_groups VALUES (1, 'steam-full-market', '["intel core 2 duo e8400"]', '["nvidia gt 640"]', 2048, 0, 0, 2);
    CREATE TABLE catalogue_classifications (
      appid INTEGER PRIMARY KEY REFERENCES titles(appid),
      classification TEXT NOT NULL,
      steam_type TEXT,
      parent_appid INTEGER,
      exclude_from_recommendations INTEGER NOT NULL,
      source_type TEXT NOT NULL,
      source_url TEXT NOT NULL,
      retrieved_at TEXT NOT NULL,
      evidence_note TEXT NOT NULL
    );
    INSERT INTO titles VALUES (1001, 'Standalone Action Game', 999, '["Action"]', 'steam-full-market', '["intel core 2 duo e8400"]', '["nvidia gt 640"]', 2048, 0, 0);
    INSERT INTO discovery_titles VALUES (1001, 1, 1, 'standalone action game', 999, '["Action"]');
    INSERT INTO titles VALUES (431960, 'Wallpaper Engine', 399, '["Utilities"]', 'steam-full-market', '["intel core 2 duo e8400"]', '["nvidia gt 640"]', 2048, 0, 0);
    INSERT INTO discovery_titles VALUES (431960, 1, 2, 'wallpaper engine', 399, '["Utilities"]');
    INSERT INTO titles VALUES (488821, 'Rainbow Six Siege DLC Redirect', 0, '["Action"]', 'steam-full-market', '["intel core 2 duo e8400"]', '["nvidia gt 640"]', 2048, 0, 0);
    INSERT INTO discovery_titles VALUES (488821, 1, 3, 'rainbow six siege dlc redirect', 0, '["Action"]');
    INSERT INTO catalogue_classifications VALUES (431960, 'software', 'game', NULL, 1, 'official_steam_appdetails', 'https://store.steampowered.com/api/appdetails?appids=431960&l=english', '2026-12-19T00:00:00Z', 'Desktop wallpaper utility');
    INSERT INTO catalogue_classifications VALUES (488821, 'dlc_or_redirect_alias', 'game', 359550, 1, 'official_steam_appdetails', 'https://store.steampowered.com/api/appdetails?appids=488821&l=english', '2026-12-19T00:00:00Z', 'Redirects to 359550');
  `);
  const d1 = sqliteBinding(() => db);
  const info = { revision: "cls-fixture", mode: "private", genres: ["Action", "Utilities"] };
  const baseCfg = {
    cpu: "intel core i5-1240p", gpu: "intel iris xe 80 eu", ram: 16, modernDirectX: true,
    genre: "", budget: "any", prefer: [], sort: "best", fromYear: "", toYear: "",
    view: "best", page: 1, title: "", browseFallback: false, ranked: false,
  };

  // Standalone recommendations exclude Wallpaper Engine (431960) and DLC redirect (488821)
  const rec = await searchCatalogue(d1, info, baseCfg, null, 24);
  assert.deepEqual(rec.items.map((x) => x.appid), [1001]);
  assert.equal(rec.total, 3);
  assert.equal(rec.shown, 1);

  // Title AND numeric AppID searches MUST apply exclusions to recommendation views and counts,
  // while keeping non-games discoverable under "all".
  for (const target of [
    { appid: 431960, query: "Wallpaper Engine" },
    { appid: 431960, query: "431960" },
    { appid: 488821, query: "Rainbow Six Siege DLC Redirect" },
    { appid: 488821, query: "488821" },
  ]) {
    for (const view of ["best", "borderline"]) {
      const res = await searchCatalogue(d1, info, { ...baseCfg, view, title: target.query }, null, 24);
      assert.deepEqual(res.items, [], `Expected excluded item ${target.appid} (${target.query}) to be omitted from view=${view}`);
      assert.equal(res.shown, 0);
      assert.equal(res.counts.borderline, 0);
      assert.equal(res.actionable, 0);
      assert.equal(res.total, 1, "Underlying catalogue record remains intact");
    }
    const allRes = await searchCatalogue(d1, info, { ...baseCfg, view: "all", title: target.query }, null, 24);
    assert.deepEqual(allRes.items.map((x) => x.appid), [target.appid]);
    assert.equal(allRes.shown, 1);
    assert.equal(allRes.total, 1);
    assert.equal(allRes.counts.borderline, 0);
    assert.equal(allRes.actionable, 0);
  }

  // Worker CSV and JSON exports honor the same exclusions during title/AppID searches
  const env = { DB: d1, READ_ONLY: true, [LOCAL_CATALOGUE]: true };
  const ctx = { waitUntil() {} };
  for (const target of [
    { appid: 431960, query: "Wallpaper Engine" },
    { appid: 431960, query: "431960" },
    { appid: 488821, query: "Rainbow Six Siege DLC Redirect" },
    { appid: 488821, query: "488821" },
  ]) {
    for (const format of ["csv", "json"]) {
      for (const view of ["best", "borderline"]) {
        const params = new URLSearchParams({
          cpu: baseCfg.cpu, gpu: baseCfg.gpu, ram: String(baseCfg.ram),
          modernDirectX: "1", view, title: target.query, format,
        });
        const resp = await worker.fetch(new Request(`https://lowspec.test/api/games?${params}`), env, ctx);
        assert.equal(resp.status, 200);
        assert.equal(resp.headers.get("X-Export-Count"), "0");
        assert.equal(resp.headers.get("X-Export-Rows"), "0");
        const body = await resp.text();
        if (format === "json") {
          assert.deepEqual(JSON.parse(body).games, []);
        } else {
          assert.ok(!body.includes(String(target.appid)), `CSV export under view=${view} should not include ${target.appid}`);
        }
      }
      const allParams = new URLSearchParams({
        cpu: baseCfg.cpu, gpu: baseCfg.gpu, ram: String(baseCfg.ram),
        modernDirectX: "1", view: "all", title: target.query, format,
      });
      const allResp = await worker.fetch(new Request(`https://lowspec.test/api/games?${allParams}`), env, ctx);
      assert.equal(allResp.status, 200);
      assert.equal(allResp.headers.get("X-Export-Count"), "1");
      const allBody = await allResp.text();
      if (format === "json") {
        assert.deepEqual(JSON.parse(allBody).games.map((g) => g.appid), [target.appid]);
      } else {
        assert.ok(allBody.includes(String(target.appid)), `CSV export under view=all should include ${target.appid}`);
      }
    }
  }
});

test("Audit Finding 1: GPU pipe mandatory wording and branch-scoped VRAM regressions on HD 4000", () => {
  const assess = assessmentFor({
    cpu: "intel core i5-3317u",
    gpu: "intel hd graphics 4000",
    ram: 4,
    modernDirectX: true,
  });
  const probe = (graphics) => {
    const parsed = parseViaPython(`CPU: Intel Core 2 Duo E8400\nGraphics: ${graphics}\nMemory: 2 GB RAM\n`);
    return { parsed, result: assess(servingRow(parsed, 2)) };
  };

  // Pipe with mandatory API requirements enforces known incompatibilities (never positive on HD 4000)
  const bareVk = probe("Intel HD 4000 | Vulkan required");
  assert.equal(bareVk.result.type, "below");
  assert.equal(bareVk.result.tier.evidence, "unsupported_vulkan");

  const verVk = probe("Intel HD 4000 | Vulkan 1.2 required");
  assert.equal(verVk.result.type, "below");
  assert.equal(verVk.result.tier.evidence, "unsupported_vulkan");

  const verGl = probe("Intel HD 4000 | OpenGL 4.5 required");
  assert.equal(verGl.result.type, "below");
  assert.equal(verGl.result.tier.evidence, "insufficient_opengl");

  // Unrepresentable mandatory wording after pipe abstains (unknown), never positive
  const dedPipe = probe("Intel HD 4000 | dedicated GPU required");
  assert.equal(dedPipe.result.type, "unknown");

  // True alternative pipe list continues to work
  const altPipe = probe("GTX 660 | Intel HD 4000");
  assert.equal(altPipe.result.type, "borderline");

  // Bare-space "with 2 GB dedicated VRAM" stays branch-scoped; both orders produce the same verdict
  const fwdDed = probe("Intel HD 4000 or GTX 660 with 2 GB dedicated VRAM");
  const revDed = probe("GTX 660 with 2 GB dedicated VRAM or Intel HD 4000");
  assert.equal(fwdDed.result.type, "borderline");
  assert.equal(revDed.result.type, "borderline");

  // Branch-specific VRAM values are preserved without overwriting in either order
  const bFwd = probe("GTX 460 with 1 GB VRAM or GTX 660 with 2 GB VRAM");
  const bRev = probe("GTX 660 with 2 GB VRAM or GTX 460 with 1 GB VRAM");
  assert.deepEqual(bFwd.parsed.gpu.options, [
    { model: "nvidia gtx 460", vram_mib: 1024 },
    { model: "nvidia gtx 660", vram_mib: 2048 },
  ]);
  assert.deepEqual(bRev.parsed.gpu.options, [
    { model: "nvidia gtx 660", vram_mib: 2048 },
    { model: "nvidia gtx 460", vram_mib: 1024 },
  ]);
  assert.equal(bFwd.result.type, "estimated");
  assert.equal(bRev.result.type, "estimated");

  // Comma-separated global minimum remains effective without weakening 6 GB branch
  const gFwd = probe("GTX 1060 (6GB VRAM) or RTX 3080, with a minimum of 4GB of VRAM");
  const gRev = probe("RTX 3080 or GTX 1060 (6GB VRAM), with a minimum of 4GB of VRAM");
  assert.deepEqual(gFwd.parsed.gpu.options, [
    { model: "nvidia gtx 1060", vram_mib: 6144 },
    { model: "nvidia rtx 3080", vram_mib: 4096 },
  ]);
  assert.deepEqual(gRev.parsed.gpu.options, [
    { model: "nvidia rtx 3080", vram_mib: 4096 },
    { model: "nvidia gtx 1060", vram_mib: 6144 },
  ]);
  assert.equal(gFwd.result.type, "estimated");
  assert.equal(gRev.result.type, "estimated");
});

test("Audit Finding 2: Project Zomboid (108600) rejects shared-only Iris Xe and World of Warships (552990) omits audio DX11", () => {
  const supplement = JSON.parse(readFileSync(new URL("../web/external-requirements-supplement.json", import.meta.url), "utf8"));
  const byId = new Map(supplement.entries.map((entry) => [entry.appid, entry]));

  // Project Zomboid (108600): dedicated 4 GiB VRAM + OpenGL 2.1 + unparsed GLSL 1.2
  const pzEntry = byId.get(108600);
  assert.ok(pzEntry, "Project Zomboid (108600) must be present in external supplement");
  const pzGpuOpt = pzEntry.parsed.gpu.options[0];
  assert.equal(pzGpuOpt.vram_mib, 4096);
  assert.equal(pzGpuOpt.dedicated_memory, true);
  assert.equal(pzGpuOpt.opengl, "2.1");
  assert.equal(pzGpuOpt.unparsed, true);

  const assessIris = assessmentFor({
    cpu: "intel core i5-1240p",
    gpu: "intel iris xe 80 eu",
    ram: 16,
    modernDirectX: true,
  });
  const pzResult = assessIris(servingRow(pzEntry.parsed, 2));
  assert.equal(pzResult.type, "below");
  assert.equal(pzResult.tier.evidence, "requires_dedicated_video_memory");

  // World of Warships (552990): omits audio-row DirectX 11 from graphics runtime_api
  const wowsEntry = byId.get(552990);
  assert.ok(wowsEntry, "World of Warships (552990) must be present in external supplement");
  assert.equal(wowsEntry.parsed.gpu.runtime_api, undefined);
  assert.deepEqual(wowsEntry.parsed.cpu, ["amd athlon x4 970", "intel core i3-3210"]);
  assert.equal(wowsEntry.parsed.ram_mib, 6144);
  assert.equal(wowsEntry.parsed.gpu.options.length, 3);
});
