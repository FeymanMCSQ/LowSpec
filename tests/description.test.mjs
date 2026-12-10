import assert from "node:assert/strict";
import test from "node:test";
import { descriptionSupplement } from "../web/steam-description.mjs";

test("a pinned Steam description repairs the media-only Cyberpunk source", async () => {
  const result = await descriptionSupplement(1091500);
  assert.match(result.description, /Night City/);
  assert.match(result.source, /^https:\/\/store.steampowered.com\//);
});

test("a missing description uses readable Steam text and coalesces concurrent lookups", async (t) => {
  let requests = 0;
  t.mock.method(globalThis, "fetch", async () => {
    requests++;
    return Response.json({ 987654321: { success: true, data: {
      about_the_game: '<img src="cover.png">',
      detailed_description: "<p>A game &amp; a story.</p>",
    } } });
  });
  const results = await Promise.all([descriptionSupplement(987654321), descriptionSupplement(987654321)]);
  assert.equal(requests, 1);
  assert.equal(results[0].description, "A game & a story.");
  assert.deepEqual(results[0], results[1]);
});

test("upstream failure leaves the catalogue available and caches the miss", async (t) => {
  let requests = 0;
  t.mock.method(globalThis, "fetch", async () => { requests++; throw new Error("Offline"); });
  assert.equal(await descriptionSupplement(987654322), null);
  assert.equal(await descriptionSupplement(987654322), null);
  assert.equal(requests, 1);
});
