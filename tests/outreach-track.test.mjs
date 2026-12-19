import assert from "node:assert/strict";
import test from "node:test";
import { buildRedirectTarget, createTrackHandler } from "../web/outreach-track.mjs";

test("outreach click route builds safe UTM + hardware preset redirects and never allows open redirects", async () => {
  const sent = [];
  const handler = createTrackHandler({
    apiSecret: "test-secret",
    fetchImpl: async (url, init) => {
      sent.push({ url, body: JSON.parse(init.body) });
      return { ok: true, status: 204 };
    },
  });

  const res = await handler.fetch(
    new Request("https://lowspecgames.com/r/day2/arpan?p=uhd620-i3", {
      headers: { "user-agent": "Mozilla/5.0 Chrome/125.0" },
    })
  );
  assert.equal(res.status, 302);
  assert.equal(res.headers.get("x-robots-tag"), "noindex, nofollow");
  assert.match(res.headers.get("cache-control"), /no-store/);
  const loc = new URL(res.headers.get("location"));
  assert.equal(loc.origin, "https://lowspecgames.com");
  assert.equal(loc.pathname, "/");
  assert.equal(loc.searchParams.get("cpu"), "intel core i3-8130u");
  assert.equal(loc.searchParams.get("gpu"), "intel uhd graphics 620");
  assert.equal(loc.searchParams.get("ram"), "8");
  assert.equal(loc.searchParams.get("utm_source"), "yt_outreach");
  assert.equal(loc.searchParams.get("utm_medium"), "email");
  assert.equal(loc.searchParams.get("utm_campaign"), "day2");
  assert.equal(loc.searchParams.get("utm_content"), "arpan");

  assert.equal(sent.length, 1);
  assert.equal(sent[0].body.events[0].name, "outreach_link_clicked");
  assert.equal(sent[0].body.events[0].params.creator, "arpan");

  // Unknown or malicious guide paths must fall back safely to "/"
  const evil = buildRedirectTarget({
    campaign: "day2",
    creator: "evil",
    preset: "",
    guide: "https://evil.example/phish",
    source: "yt_outreach",
  });
  assert.ok(evil.startsWith("https://lowspecgames.com/?"));
});

test("outreach open pixel returns a 42-byte transparent GIF, fires GA4 event, and skips preview bots", async () => {
  const sent = [];
  const handler = createTrackHandler({
    apiSecret: "test-secret",
    fetchImpl: async (url, init) => {
      sent.push(JSON.parse(init.body));
      return { ok: true, status: 204 };
    },
  });

  const openRes = await handler.fetch(
    new Request("https://lowspecgames.com/t/day2/joplays.gif", {
      headers: { "user-agent": "Mozilla/5.0 GoogleImageProxy" },
    })
  );
  assert.equal(openRes.status, 200);
  assert.equal(openRes.headers.get("content-type"), "image/gif");
  assert.equal(openRes.headers.get("x-robots-tag"), "noindex, nofollow");
  const buf = Buffer.from(await openRes.arrayBuffer());
  assert.equal(buf.length, 42);
  assert.equal(buf.subarray(0, 6).toString("ascii"), "GIF89a");
  assert.equal(sent.length, 1);
  assert.equal(sent[0].events[0].name, "email_opened");
  assert.equal(sent[0].events[0].params.client_hint, "gmail_proxy");

  // Social preview bots should receive the GIF without polluting analytics
  const botRes = await handler.fetch(
    new Request("https://lowspecgames.com/t/day2/joplays.gif", {
      headers: { "user-agent": "Discordbot/2.0" },
    })
  );
  assert.equal(botRes.status, 200);
  assert.equal(sent.length, 1);
});
