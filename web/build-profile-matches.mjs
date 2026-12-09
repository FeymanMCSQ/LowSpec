import { DatabaseSync } from "node:sqlite";
import { evidenceFor } from "./catalogue.mjs";
import { CPU_SPECS, LOW_END_CONFIGS, discoveryProfile } from "../prototype/hardware.mjs";
import { gpuCapabilities, modelComparator } from "../prototype/performance/model.mjs";

const file = process.argv[2];
if (!file) throw new Error("Provide the staged serving database path.");
const db = new DatabaseSync(file);

const supported = [
  ...LOW_END_CONFIGS.filter(({ gpu, cpu }) => gpuCapabilities(gpu, { cpu }).memory === "shared"),
  ...[...CPU_SPECS].filter(([, part]) => part.integratedGpu)
    .map(([cpu, part]) => ({ cpu, gpu: part.integratedGpu })),
];
const profiles = new Map(supported.map(({ cpu, gpu }) => [JSON.stringify([cpu, gpu]), { cpu, gpu }]));
const grades = { minimum: 0, likely: 1, borderline: 2 };

try {
  const titles = db.prepare(`
    SELECT t.* FROM titles t JOIN release_popularity p USING (appid)
    WHERE t.cpu IS NOT NULL AND t.gpu IS NOT NULL AND t.ram_mib IS NOT NULL
      AND t.extra_hardware_conditions = 0 AND t.gpu_vram_condition = 0
    ORDER BY p.review_rank DESC, p.review_count DESC, t.appid
  `).all();
  const insert = db.prepare("INSERT INTO profile_matches VALUES (?, ?, ?, ?, ?)");
  db.exec("BEGIN");
  for (const { cpu, gpu } of profiles.values()) {
    // Apply each game's installed-memory requirement at request time.
    const profile = discoveryProfile({ cpu, gpu, ram: 1024, modernDirectX: true });
    const compare = modelComparator(profile);
    const matches = [[], [], []];
    for (const title of titles) {
      const { type, tier } = evidenceFor(title, profile, compare);
      const grade = grades[type];
      if (grade === undefined) continue;
      const lower = Math.min(
        tier.components.cpu.comparison?.ratio?.lower ?? 1,
        tier.components.gpu.comparison?.ratio?.lower ?? 1,
      );
      matches[grade].push({ appid: title.appid, lower });
    }
    // Put borderline games with the best conservative margin first. Stable
    // sorting leaves review order intact when two estimates have the same margin.
    matches[2].sort((a, b) => b.lower - a.lower);
    matches.forEach((list, grade) => list.forEach(({ appid }, index) => insert.run(cpu, gpu, grade, index + 1, appid)));
    console.log(`${cpu} / ${gpu}: ${matches[0].length + matches[1].length} stronger, ${matches[2].length} borderline`);
  }
  db.exec("COMMIT");
} finally {
  db.close();
}
