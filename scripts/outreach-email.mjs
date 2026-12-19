/**
 * Helper to format outreach emails with clean tracked redirect links and optional open-tracking pixel.
 *
 * Usage:
 *   node scripts/outreach-email.mjs --campaign day2 --creator arpan --preset uhd620-i3 --input body.txt --out body.html [--track-opens]
 */
import fs from "node:fs";

const args = process.argv.slice(2);
function getFlag(name, fallback = "") {
  const idx = args.indexOf(name);
  return idx >= 0 && idx + 1 < args.length ? args[idx + 1] : fallback;
}
const hasFlag = (name) => args.includes(name);

const campaign = getFlag("--campaign", "day2").replace(/[^a-zA-Z0-9_-]/g, "").toLowerCase();
const creator = getFlag("--creator", "lead").replace(/[^a-zA-Z0-9_-]/g, "").toLowerCase();
const preset = getFlag("--preset", "").replace(/[^a-zA-Z0-9_-]/g, "").toLowerCase();
const inputPath = getFlag("--input");
const outPath = getFlag("--out");
const trackOpens = hasFlag("--track-opens");

if (!inputPath || !outPath) {
  console.error("Required: --input <file.txt> --out <file.html|txt>");
  process.exit(1);
}

const trackedUrl = `https://lowspecgames.com/r/${campaign}/${creator}${preset ? `?p=${preset}` : ""}`;
const pixelUrl = `https://lowspecgames.com/t/${campaign}/${creator}.gif`;
const raw = fs.readFileSync(inputPath, "utf8").trim();

const escapeHtml = (s) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

if (!trackOpens) {
  const textOut = raw.replaceAll("https://lowspecgames.com", trackedUrl);
  fs.writeFileSync(outPath, `${textOut}\n`, "utf8");
  console.log(JSON.stringify({ mode: "plain_text", trackedUrl, outPath }));
} else {
  const paragraphs = raw
    .split(/\r?\n\r?\n+/)
    .map((p) => {
      const escaped = escapeHtml(p).replace(/\r?\n/g, "<br>");
      const linked = escaped.replaceAll(
        "https://lowspecgames.com",
        `<a href="${trackedUrl}">lowspecgames.com</a>`
      );
      return `<p style="margin:0 0 12px 0;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#222;">${linked}</p>`;
    })
    .join("\n");
  const html = `<!doctype html><html><body>\n${paragraphs}\n<img src="${pixelUrl}" width="1" height="1" alt="" style="display:block;border:0;width:1px;height:1px;opacity:0;">\n</body></html>\n`;
  fs.writeFileSync(outPath, html, "utf8");
  console.log(JSON.stringify({ mode: "html_with_pixel", trackedUrl, pixelUrl, outPath }));
}
