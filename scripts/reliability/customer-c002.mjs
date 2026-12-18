// Exposed customer regression. Only the selectable inputs enter the local Worker.
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { verifyBundle } from "../release-bundle.mjs";
import { discoveryProfile } from "../../prototype/hardware.mjs";
import { decodeTier } from "../../runtime/compatibility.mjs";
import { searchParams } from "../../web/catalogue.mjs";
import { openReleaseDatabase } from "../../web/release-database.mjs";
import { sqliteBinding } from "../../web/sqlite-binding.mjs";
import worker from "../../web/worker.mjs";

const input = { cpu: "Intel Core i5-8265U", gpu: "Intel UHD Graphics 620", ram: 16, modernDirectX: "1" };
const targets = [
  { appid: 238320, name: "Outlast", reportedGameplay: "smooth", reportedAssessment: "uncertain" },
  { appid: 414700, name: "Outlast 2", reportedGameplay: "smooth", reportedAssessment: "uncertain" },
  { appid: 1304930, name: "The Outlast Trials", reportedGameplay: null, reportedAssessment: "no useful answer" },
];
const output = fileURLToPath(new URL("../../docs/reliability/g1a/customer-c002.json", import.meta.url));

function component({ state, evidence, incomplete, capabilityOnly, checks }) {
  return { state, evidence, incomplete, capabilityOnly, checks: checks?.map(component) };
}

export async function replayCustomer() {
  const directory = process.env.LOWSPEC_RELEASE_DIR;
  const bundle = await verifyBundle(directory);
  const db = await openReleaseDatabase(true, directory);
  try {
    const env = { READ_ONLY: true, DB: sqliteBinding(() => db) };
    async function get(path, params) {
      const url = new URL("/api/" + path, "https://lowspec.test");
      url.search = new URLSearchParams({ ...input, ...params });
      const response = await worker.fetch(new Request(url), env);
      assert.equal(response.status, 200);
      return response.json();
    }
    const config = searchParams(new URLSearchParams(input), {});
    const profile = discoveryProfile(config, { extended: true });
    const [adapter] = profile.gpuAdapters;
    const lookup = db.prepare("SELECT * FROM titles WHERE appid=?");
    const games = [];
    for (const target of targets) {
      const { appid, name } = target;
      const { items, total, view, requestedView } = await get("games", { title: name, view: "best", fallback: "1" });
      const exact = await get("games", { title: name, view: "all" });
      const game = await get("game", { appid });
      assert.equal(exact.items[0]?.appid, appid);
      assert.equal(game.name, name);
      assert.equal(exact.items[0].type, game.type);
      assert.deepEqual(exact.items[0].tier, game.tier);
      const { confidence, components } = game.tier;
      games.push({
        ...target, windowsMinimum: decodeTier(lookup.get(appid)),
        search: { requestedView, view, titleMatches: total, firstAppId: items[0]?.appid ?? null,
          exactFirstInAllAndDetailAgrees: true },
        type: game.type, classification: game.classification, actionable: game.actionable,
        matchingObservation: Boolean(game.observation), confidence,
        components: components && Object.fromEntries(Object.entries(components).map(([key, value]) => [key, component(value)])),
      });
    }
    return {
      caseId: "C002", version: 1, split: "development", bundle,
      source: "Customer report relayed by owner. Qualitative outcomes only. Version, settings and resolution unknown.",
      measurementSuite: false, input,
      reportedOutsideForm: { os: "Windows 11 64-bit", memory: "dual-channel DDR4",
        dedicatedGraphicsMB: 128, maximumSharedGraphicsGB: 8 },
      assumptions: "16 GB entered as 16 GiB. Modern Windows runtime enabled. Reported memory limits do not override the model.",
      resolved: { cpu: profile.cpu, gpu: adapter.model, memoryChannels: profile.memoryChannels,
        dedicatedMiB: adapter.vram_mib, sharedMiB: adapter.shared_memory_mib },
      games,
    };
  } finally { db.close(); }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const flag = process.argv[2];
  assert.ok([undefined, "--write", "--check"].includes(flag) && process.argv.length <= 3);
  const report = JSON.stringify(await replayCustomer(), null, 2) + "\n";
  if (flag === "--check") {
    assert.equal(report, (await readFile(output, "utf8")).replaceAll("\r\n", "\n"));
    console.log("C002 replay matches frozen evidence.");
  } else if (flag === "--write") {
    await mkdir(dirname(output), { recursive: true });
    await writeFile(output, report, { flag: "wx" });
  } else process.stdout.write(report);
}
