import { openDiscovery } from "./discovery.mjs";
import { LOW_END_CONFIGS, hardwareLabel } from "./hardware.mjs";

const app = openDiscovery();
try {
  const profiles = LOW_END_CONFIGS.map((config) => {
    const result = app.search({ ...config, modernDirectX: true });
    return {
      cpu: hardwareLabel(config.cpu, "cpu"), gpu: hardwareLabel(config.gpu, "gpu"),
      ramGiB: config.ram, ...result.counts, actionable: result.actionable, total: result.total,
      firstPage: result.items.map(({ appid, name, type }) => ({ appid, name, type })),
    };
  });
  console.log(JSON.stringify({ snapshot: app.options.snapshot, profiles }, null, 2));
} finally {
  app.close();
}
