// Shared by the hardware form, the DxDiag import and the catalogue API.
// A CPU link can disambiguate a generic family name, never replace a SKU.
export function hostGraphics(name, cpu) {
  const gpu = cpu?.integratedGpu;
  if (!gpu || typeof name !== "string") return null;
  const family = name.replace(/[®™]/g, "").normalize("NFKC").toLowerCase()
    .replace(/\((?:r|tm)\)/g, "").replace(/\s+/g, " ").trim();
  if (/^intel iris xe(?: graphics)?$/.test(family) && gpu.startsWith("intel iris xe ")) return gpu;
  if (family === "intel uhd graphics" && gpu.startsWith("intel uhd graphics ")) return gpu;
  if (/^(?:amd )?radeon graphics$/.test(family) && gpu.startsWith("amd radeon ")) return gpu;
  if (/^(?:amd )?radeon vega graphics$/.test(family) && gpu.startsWith("amd radeon vega ")) return gpu;
  return null;
}
