const MAX_NAME_LENGTH = 200;
const MAX_GRAPHICS_ADAPTERS = 8;

export function parseDxDiag(data) {
  const bytes = new Uint8Array(data);
  const utf16LE = (bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] !== 0xfe && bytes[1] === 0);
  const utf16BE = bytes[0] === 0xfe && bytes[1] === 0xff;
  const text = new TextDecoder(utf16LE ? "utf-16le" : utf16BE ? "utf-16be" : "utf-8").decode(bytes);
  let cpu = "";
  let ram = 0;
  const gpus = new Set();
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*(Processor|Memory|Card name):[ \t]*(.+)$/i.exec(line);
    if (!match) continue;
    const label = match[1].toLowerCase();
    const value = match[2].trim();
    if (label === "processor" && !cpu) {
      cpu = value.replace(/\s*\(\d+\s+CPUs?\).*$/i, "").trim().slice(0, MAX_NAME_LENGTH);
    } else if (label === "memory" && !ram) {
      const memory = /^(\d[\d,]*)\s*(MB|GB)(?:\s+RAM)?$/i.exec(value);
      if (memory) ram = Number(memory[1].replaceAll(",", "")) / (memory[2].toLowerCase() === "mb" ? 1024 : 1);
    } else if (label === "card name" && value && gpus.size < MAX_GRAPHICS_ADAPTERS &&
      !/^microsoft (?:basic|remote display)/i.test(value)) {
      gpus.add(value.slice(0, MAX_NAME_LENGTH));
    }
  }
  if (!cpu && !ram && !gpus.size) return null;
  return { cpu, ram, gpus: [...gpus] };
}
