import hardwareRules from "./hardware-rules.json" with { type: "json" };
import identities from "./device-identities.json" with { type: "json" };

export const HARDWARE_IDENTITIES = { cpu: identities.cpu, gpu: identities.gpu };

const rules = Object.fromEntries(Object.entries(hardwareRules).map(([kind, entries]) => [
  kind, entries.map(([pattern, replacement]) => [new RegExp(`^(?:${pattern})$`), replacement]),
]));

const aliasKey = (name) => name.normalize("NFKC").toLowerCase()
  .replace(/\((?:r|tm)\)|[®™]/g, "").replace(/[^a-z0-9+]/g, "");
const aliases = { cpu: new Map(), gpu: new Map() };
for (const kind of ["cpu", "gpu"]) {
  for (const [id, entry] of Object.entries(HARDWARE_IDENTITIES[kind])) {
    for (const name of [id, entry.label, ...(entry.aliases ?? [])]) {
      const key = aliasKey(name);
      const prior = aliases[kind].get(key);
      aliases[kind].set(key, prior === undefined || prior === id ? id : null);
    }
  }
}

export function readHardwareName(value) {
  if (typeof value !== "string") return null;
  const clean = value.trim().normalize("NFKC");
  return clean.length <= 100 && /[\p{L}\p{N}]/u.test(clean)
    && /^[\p{L}\p{N}\p{M} ._()@+&/™®:·–-]+$/u.test(clean) ? clean : null;
}

export function normalizeModel(name, kind) {
  if (typeof name !== "string" || !Object.hasOwn(rules, kind)) return null;
  if (name.startsWith("unlisted:")) return null;
  const canonical = name.normalize("NFKC").toLowerCase().trim();
  if (Object.hasOwn(HARDWARE_IDENTITIES[kind], canonical)) return canonical;
  let value = name.replace(/[®™]/g, "").normalize("NFKC").toLowerCase()
    .replace(/\((?:r|tm)\)|[®™]/g, "").replace(/[–‑]/g, "-").replace(/\s+/g, " ").trim();
  if (kind === "cpu") {
    value = value.replace(/^\d{1,2}(?:st|nd|rd|th) gen /, "")
      .replace(/^intel cpu /, "intel ")
      .replace(/\bcore\s*2\s*(duo|quad)\b/, "core 2 $1")
      .replace(/\s+(?:intel|amd)$/, "")
      .replace(/ @ \d+(?:\.\d+)?\s*(?:ghz|mhz)$/, "")
      .replace(/ (?:(?:with|w\/) (?:amd )?radeon(?: [a-z0-9]+)? graphics|(?:(?:\d+|six|eight|twelve|sixteen)[ -]core )?processor|cpu)$/, "");
  } else {
    value = value.replace(/^(nvidia|amd|intel) gpu /, "$1 ")
      .replace(/(?: \/pcie\/sse2|\/pcie\/sse2| \(display\))$/, "")
      .replace(/ (?:mobile|notebook|laptop|\((?:mobile|notebook|laptop)\))$/, " laptop gpu");
  }
  for (const [pattern, replacement] of rules[kind]) {
    if (pattern.test(value)) return value.replace(pattern, replacement).replace(/\s+/g, " ").trim();
  }
  return aliases[kind].get(aliasKey(value)) ?? aliases[kind].get(aliasKey(name)) ?? null;
}
