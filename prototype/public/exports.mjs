import { csvText } from "./csv.mjs";

export function saveCsv(parts, filename) {
  const url = URL.createObjectURL(new Blob(["\ufeff", ...parts], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  // A modal makes the rest of the document inert, including download links.
  (document.querySelector("dialog[open]") ?? document.body).append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function hardwareCsv(kind, options) {
  if (kind === "ram") return csvText(["memory_gib", "memory_mib", "snapshot"],
    options.ram.map((ram) => [ram, ram * 1024, options.snapshot]));
  return csvText(["id", "name", "aliases", "requires_variant", "integrated_gpu", "snapshot", "performance_model"],
    options[kind].map((model) => [model.id, model.label, JSON.stringify(model.aliases ?? []),
      Boolean(model.requiresVariant), model.integratedGpu, options.snapshot, options.performanceModel]));
}

export function wireHardwareExports(root, options) {
  for (const button of root.querySelectorAll("[data-hardware-export]")) {
    const kind = button.dataset.hardwareExport;
    button.disabled = false;
    button.onclick = () => {
      const select = kind === "ram" && document.getElementById(button.closest(".field-heading").querySelector("label").htmlFor);
      const available = select ? { ...options, ram: [...select.options].map(({ value }) => Number(value)).filter((value) => value > 0) } : options;
      saveCsv([hardwareCsv(kind, available)], `lowspec-${kind === "ram" ? "memory" : kind}.csv`);
    };
  }
}

// Fetch bounded batches sequentially, so a large export doesn't fan out into
// thousands of catalogue-page requests or exceed a server response budget.
export async function collectGameCsv(query, { signal, onProgress = () => {}, expectedRows, fetcher = fetch } = {}) {
  const parts = [];
  const params = new URLSearchParams(query);
  params.set("format", "csv");
  let identity;
  let pages = 1;
  let completed = 0;
  let rows;
  for (let page = 1; page <= Math.max(1, pages); page++) {
    signal?.throwIfAborted();
    params.set("page", String(page));
    const response = await fetcher(`/api/games?${params}`, { signal });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error.error || "Export failed. Please try again.");
    }
    if (!response.headers.get("Content-Type")?.startsWith("text/csv")) throw new Error("The export response could not be read. Please try again.");
    const actualPage = Number(response.headers.get("X-Export-Page"));
    const actualPages = Number(response.headers.get("X-Export-Pages"));
    const actualRows = Number(response.headers.get("X-Export-Rows"));
    const count = Number(response.headers.get("X-Export-Count"));
    const snapshot = response.headers.get("X-Catalogue-Snapshot");
    const stamp = JSON.stringify([snapshot, actualPages, actualRows]);
    if (actualPage !== page || !snapshot || !Number.isSafeInteger(actualPages) || actualPages < 0 ||
        !Number.isSafeInteger(actualRows) || actualRows < 0 || !Number.isSafeInteger(count) || count < 0 ||
        (identity && identity !== stamp) || (expectedRows != null && actualRows !== expectedRows)) {
      throw new Error("The results changed during export. Run the search again and retry.");
    }
    identity = stamp;
    pages = actualPages;
    rows = actualRows;
    parts.push(await response.text());
    signal?.throwIfAborted();
    completed += count;
    onProgress(completed, rows);
  }
  signal?.throwIfAborted();
  if (completed !== rows) throw new Error("The export is incomplete. Please try again.");
  return { parts, rows };
}
