import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const HOST = "lowspecgames.com";
const KEY = "7e4c9a1b8f2d4065a3e1c9d7b5f2084a";
const KEY_LOCATION = `https://${HOST}/${KEY}.txt`;
const SITEMAP_GUIDES = path.join(ROOT, "prototype/public/sitemap-guides.xml");

const xml = fs.readFileSync(SITEMAP_GUIDES, "utf8");
const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
const urlList = [...new Set([...urls, `https://${HOST}/llms.txt`])];

const payload = {
  host: HOST,
  key: KEY,
  keyLocation: KEY_LOCATION,
  urlList,
};

const response = await fetch("https://api.indexnow.org/indexnow", {
  method: "POST",
  headers: { "Content-Type": "application/json; charset=utf-8" },
  body: JSON.stringify(payload),
});
const bodyText = await response.text();
console.log(JSON.stringify({ status: response.status, submittedUrls: urlList.length, response: bodyText.slice(0, 300) }, null, 2));
if (response.status < 200 || response.status >= 300) {
  process.exitCode = 1;
}
