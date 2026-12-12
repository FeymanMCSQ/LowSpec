import { create } from "./game-ui.mjs";

export function makeCombobox(input, list, models) {
  const byId = new Map(models.map((model) => [model.id, model]));
  const searchIndex = models.map((model) => {
    const names = [model.label, model.id, ...(model.aliases ?? [])];
    return { model, keys: names.map(modelKey), text: names.join(" ").toLowerCase() };
  });
  const byName = new Map();
  for (const { model, keys } of searchIndex) {
    for (const key of keys) {
      const previous = byName.get(key);
      byName.set(key, previous === undefined || previous === model ? model : null);
    }
  }
  const matchExactName = (value) => {
    const model = byName.get(modelKey(value));
    return model?.requiresVariant ? null : model;
  };
  let candidates = [];
  let selected = null;
  let focused = -1;
  function close() {
    list.hidden = true;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  }
  function choose(model) {
    selected = model.id;
    input.value = model.label;
    close();
  }
  function show(query) {
    const tokens = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const compact = (text) => text.replace(/[^a-z0-9]/g, "");
    const alias = modelKey(query);
    candidates = searchIndex.filter(({ keys, text }) => (alias && keys.some((key) => key.includes(alias))) ||
      tokens.every((token) => {
        return text.includes(token) || (compact(token).length >= 3 && compact(text).includes(compact(token)));
    })).slice(0, 45).map(({ model }) => model);
    focused = -1;
    list.replaceChildren();
    candidates.forEach((model, i) => {
      const item = create("li", model.label);
      item.id = `${input.id}-option-${i}`;
      item.setAttribute("role", "option");
      item.setAttribute("aria-selected", "false");
      item.addEventListener("pointerdown", (event) => {
        event.preventDefault();
      });
      item.addEventListener("click", () => choose(model));
      list.append(item);
    });
    if (!candidates.length) list.append(create("li", "You can search with the name you entered.", "no-option"));
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
    input.removeAttribute("aria-activedescendant");
  }
  function highlight(index) {
    if (!candidates.length) return;
    focused = Math.min(candidates.length - 1, Math.max(0, index));
    for (let i = 0; i < candidates.length; i++) {
      list.children[i].setAttribute("aria-selected", String(i === focused));
    }
    const item = list.children[focused];
    input.setAttribute("aria-activedescendant", item.id);
    item.scrollIntoView({ block: "nearest" });
  }
  input.addEventListener("focus", () => {
    show(selected ? "" : input.value);
    if (input.value) input.select();
  });
  input.addEventListener("click", () => { if (list.hidden) show(selected ? "" : input.value); });
  input.addEventListener("input", () => {
    const exact = matchExactName(input.value);
    selected = exact?.id ?? null;
    if (exact) close();
    else show(input.value);
  });
  input.addEventListener("blur", close);
  input.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      close();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (list.hidden) show(selected ? "" : input.value);
      highlight(focused + (event.key === "ArrowDown" ? 1 : -1));
    } else if (event.key === "Enter" && !list.hidden && candidates.length) {
      event.preventDefault();
      choose(candidates[Math.max(0, focused)]);
    }
  });
  return {
    set(id) {
      if (byId.has(id)) choose(byId.get(id));
      else this.prefill(id);
    },
    prefill(value) {
      selected = null;
      input.value = value;
      close();
    },
    value() {
      if (selected) return selected;
      const query = input.value.trim().toLowerCase();
      return models.find((model) => model.id === query || model.label.toLowerCase() === query)?.id
        ?? matchExactName(query)?.id ?? null;
    },
  };
}

export function modelKey(name) {
  return name.replace(/[®™]|\((?:r|tm)\)/gi, "").normalize("NFKC").toLowerCase()
    .replace(/^\d{1,2}(?:st|nd|rd|th) gen /, "")
    .replace(/ @ \d+(?:\.\d+)?\s*(?:ghz|mhz)$/, "")
    .replace(/ (?:(?:with|w\/) (?:amd )?radeon(?: [a-z0-9]+)? graphics|\d+-core processor|processor|cpu)$/, "")
    .replace(/\b(?:graphics|geforce)\b/g, "")
    .replace(/[^a-z0-9]/g, "");
}

export function findReportedModel(name, models) {
  const key = modelKey(name);
  if (!key) return null;
  const matches = models.filter(({ id, label, aliases = [] }) => [id, label, ...aliases].some((part) => modelKey(part) === key));
  return matches.length === 1 && !matches[0].requiresVariant ? matches[0] : null;
}

export function hostGraphics(name, cpu) {
  const key = modelKey(name);
  const gpu = cpu?.integratedGpu;
  if (gpu && (key === "intelirisxe" && gpu.startsWith("intel iris xe ") ||
      /^inteluhd(?:24eu)?$/.test(key) && gpu.startsWith("intel uhd graphics ") ||
      /^(?:amd)?radeon(?:rx)?$/.test(key) && gpu.startsWith("amd radeon "))) return gpu;
  return null;
}
