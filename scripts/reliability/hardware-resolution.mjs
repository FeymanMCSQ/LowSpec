// G0 development controls. Exercise the shipping resolver and the report
// helpers separately. No browser state, measurements or user reports.
import { readFileSync } from "node:fs";
import { parseDxDiag } from "../../prototype/public/dxdiag.mjs";
import { findReportedModel, hostGraphics } from "../../prototype/public/hardware-ui.mjs";
import { discoveryProfile } from "../../prototype/hardware.mjs";
import { HARDWARE_REFERENCE as reference, compareHardware } from "../../prototype/performance/model.mjs";
import { HARDWARE_IDENTITIES as identities, normalizeModel } from "../../runtime/hardware.mjs";
import { options, searchParams } from "../../web/catalogue.mjs";

const info = { mode: "cleared", genres: [] };
const { cpus, gpus } = options(info);
const linked = cpus.filter(row => row.integratedGpu);
const fixture = JSON.parse(readFileSync(new URL("../../tests/hardware-cases.json", import.meta.url), "utf8"));
const tally = (rows, test) => ({ matching: rows.filter(test).length, total: rows.length });

// cpuComparison narrows its bounds in this branch. Probe the point against
// the actual returned bounds for every input pair that takes that branch.
function cpuBounds() {
  const result = { scope: "Ordered distinct CPU references with equal architecture and mobile flag, extended mode",
    pairs: 0, outside: 0, goldenCovePairs: 0, goldenCoveOutside: 0, largestGap: null };
  const rows = Object.entries(reference.cpu);
  let maximum = 0;
  for (const [actual, a] of rows) {
    for (const [required, b] of rows) {
      if (actual === required || a.architecture !== b.architecture || a.mobile !== b.mobile) continue;
      const golden = a.architecture === "golden-cove";
      const { ratio } = compareHardware("cpu", actual, required, null, { extended: true });
      result.pairs++;
      if (golden) result.goldenCovePairs++;
      const gap = Math.max(ratio.lower - ratio.central, ratio.central - ratio.upper);
      if (gap <= 0) continue;
      result.outside++;
      if (golden) result.goldenCoveOutside++;
      if (gap > maximum) {
        maximum = gap;
        result.largestGap = { actual, required, ratio };
      }
    }
  }
  return result;
}

function roundTrips(kind) {
  const rows = Object.entries(identities[kind]);
  const aliases = rows.flatMap(([id, part]) => (part.aliases ?? []).map(alias => [id, alias]));
  const matches = ([id, name]) => normalizeModel(name, kind) === id;
  return {
    canonical: tally(rows, ([id]) => normalizeModel(id, kind) === id),
    label: tally(rows.map(([id, part]) => [id, part.label]), matches),
    aliasRows: tally(aliases, matches),
    mismatches: aliases.filter(row => !matches(row)).map(([id, alias]) => ({
      id, alias, resolved: normalizeModel(alias, kind),
    })),
    normalizationFixture: tally(fixture.filter(([k]) => k === kind),
      ([, name, expected]) => normalizeModel(name, kind) === expected),
  };
}

// Known controls from the customer's explicit pair and existing repository
// mappings. A null target means safe non-resolution. The new link applies only to the verified 9600X host.
const cases = [
  ["AMD Ryzen 5 9600X 6-Core Processor", "AMD Radeon Graphics 128SP", "amd ryzen 5 9600x", "amd radeon graphics 128sp"],
  ["AMD Ryzen 5 9600X 6-Core Processor", "AMD Radeon(TM) Graphics", "amd ryzen 5 9600x", "amd radeon graphics 128sp"],
  ["AMD Ryzen 7 5700U with Radeon Graphics", "AMD Radeon(TM) Graphics", "amd ryzen 7 5700u", "amd radeon vega 8"],
  ["Intel(R) Core(TM) i5-8250U CPU @ 1.60GHz", "Intel(R) UHD Graphics", "intel core i5-8250u", "intel uhd graphics 620"],
  ["Intel(R) Core(TM) i5-1240P", "Intel(R) Iris(R) Xe Graphics", "intel core i5-1240p", "intel iris xe 80 eu"],
  ["Intel Processor N100", "Intel(R) UHD Graphics", "intel n100", "intel uhd graphics 24eu"],
  ["AMD Ryzen 5 5600X", "NVIDIA GeForce RTX 3050 Laptop GPU", "amd ryzen 5 5600x", "nvidia rtx 3050 laptop gpu"],
  // The G1a control assumed desktop for a bare label. Require an explicit
  // platform when the inventory has a distinct laptop board.
  ["AMD Ryzen 5 5600X", "NVIDIA GeForce RTX 3050", "amd ryzen 5 5600x", null],
  ["Intel Core i5", "Intel(R) UHD Graphics", null, null],
  ["Unlisted Processor One", "Unlisted Graphics One", null, null],
];
const listed = id => id.startsWith("unlisted:") ? null : id;
const reports = cases.map(([cpu, gpu, expectedCpu, expectedGpu]) => {
  const text = `Processor: ${cpu}\r\nMemory: 32768MB RAM\r\nCard name: ${gpu}`;
  const report = parseDxDiag(new TextEncoder().encode(text));
  const processor = findReportedModel(report.cpu, cpus);
  const adapter = hostGraphics(report.gpus[0], processor) ?? findReportedModel(report.gpus[0], gpus)?.id;
  const query = searchParams(new URLSearchParams({ cpu, gpu, ram: 32 }), info);
  return {
    cpu, gpu, expected: [expectedCpu, expectedGpu],
    api: [listed(query.cpu), listed(query.gpu)],
    dxDiag: [processor?.id ?? null, adapter ?? null],
    ramGiB: report.ram,
  };
});
const scoring = key => ({
  expectedIdentity: tally(reports.filter(row => row.expected[1]), row =>
    row[key][0] === row.expected[0] && row[key][1] === row.expected[1]),
  expectedNonResolution: tally(reports.filter(row => !row.expected[1]), row =>
    row[key][0] === row.expected[0] && row[key][1] === null),
});
const [cpu, gpu] = reports[0].api;
const customer = discoveryProfile({ cpu, gpu, ram: 32 }, { extended: true });
console.log(JSON.stringify({
  scope: "Base selector excluding measured extras. Regression controls use imported labels and mappings, not independent user accuracy.",
  selector: {
    cpu: cpus.length, gpu: gpus.length, gpuRequiresVariant: gpus.filter(row => row.requiresVariant).length,
    linkedCpu: linked.length,
    linkedGpuInSelector: linked.filter(row => gpus.some(g => g.id === row.integratedGpu)).length,
    linkedGpuInReference: linked.filter(row => reference.gpu[row.integratedGpu]).length,
    linkedHostSpecific: linked.filter(row => reference.gpu[row.integratedGpu]?.hosts?.[row.id]).length,
  },
  normalization: { cpu: roundTrips("cpu"), gpu: roundTrips("gpu") },
  cpuBounds: cpuBounds(),
  syntheticReports: { api: scoring("api"), dxDiagHelpers: scoring("dxDiag"), cases: reports },
  customerExtendedProfile: { cpu: customer.cpuDetails, gpu: customer.gpuAdapters[0] },
}));
