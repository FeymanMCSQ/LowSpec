import hardwareRules from "./hardware-rules.json" with { type: "json" };

const rules = Object.fromEntries(Object.entries(hardwareRules).map(([kind, entries]) => [
  kind, entries.map(([pattern, replacement]) => [new RegExp(`^(?:${pattern})$`), replacement]),
]));

export function normalizeModel(name, kind) {
  if (typeof name !== "string" || !Object.hasOwn(rules, kind)) return null;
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
  return null;
}
