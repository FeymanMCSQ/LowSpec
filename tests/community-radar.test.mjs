import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import {
  buildLowSpecReplyUrl,
  detectHardware,
  evaluateMatch,
  parseAtomFeed,
  parseSteamForumHtml,
} from "../scripts/community-radar.mjs";

const config = JSON.parse(fs.readFileSync("scripts/radar-config.json", "utf8"));

test("detectHardware maps common low-spec GPUs and RAM tiers to LowSpec preset slugs", () => {
  assert.deepEqual(detectHardware("My laptop has Intel UHD Graphics 620 and 8GB RAM"), {
    label: "Intel UHD 620",
    preset: "uhd620",
  });
  assert.deepEqual(detectHardware("Can Intel Iris Xe run Subnautica?"), {
    label: "Intel Iris Xe",
    preset: "irisxe",
  });
  assert.deepEqual(detectHardware("Best Steam games for 4GB RAM laptop"), {
    label: "4GB RAM",
    preset: "4gb",
  });
  assert.deepEqual(detectHardware("Ryzen 5 3500U with Vega 8"), {
    label: "AMD Radeon Vega",
    preset: "vega8",
  });
});

test("evaluateMatch accepts high-intent low-spec gaming posts and rejects tech-support/buying noise", () => {
  const good = evaluateMatch(
    {
      source: "reddit",
      sub: "lowendgaming",
      title: "What Steam games can my Intel UHD 620 laptop run?",
      snippet: "Looking for RPG or action games on 8GB RAM",
    },
    config
  );
  assert.ok(good);
  assert.equal(good.hardware.preset, "uhd620");

  const steamGood = evaluateMatch(
    {
      source: "steam",
      sub: "GTA V Legacy Discussions",
      title: "Can my laptop with integrated graphics run GTA V?",
      snippet: "",
    },
    config
  );
  assert.ok(steamGood);
  assert.equal(steamGood.hardware.preset, "uhd620");

  const noise1 = evaluateMatch(
    {
      source: "reddit",
      sub: "laptops",
      title: "Black screen flickering on my Intel UHD 620 HP laptop",
      snippet: "Need help fixing display driver",
    },
    config
  );
  assert.equal(noise1, null);

  const noise2 = evaluateMatch(
    {
      source: "reddit",
      sub: "SuggestALaptop",
      title: "Which laptop should I buy for college under $500?",
      snippet: "Looking for buying advice",
    },
    config
  );
  assert.equal(noise2, null);
});

test("Atom RSS and Steam HTML parsers extract titles, links, and tracked LowSpec URLs", () => {
  const atom = `
    <feed>
      <entry>
        <id>t3_abc123</id>
        <title>What games can my Intel HD 4000 laptop run?</title>
        <link href="https://www.reddit.com/r/lowendgaming/comments/abc123/test/"/>
        <updated>2026-12-19T17:00:00+00:00</updated>
        <content>I have 4GB RAM and no graphics card.</content>
      </entry>
    </feed>`;
  const rItems = parseAtomFeed(atom, { source: "reddit", sub: "lowendgaming" });
  assert.equal(rItems.length, 1);
  assert.equal(rItems[0].id, "t3_abc123");
  assert.equal(
    buildLowSpecReplyUrl(rItems[0], { preset: "hd4000" }),
    "https://lowspecgames.com/r/radar/reddit_t3abc123?p=hd4000"
  );

  const steamHtml = `
    <div class="forum_topic">
      <a class="forum_topic_overlay" href="https://steamcommunity.com/discussions/forum/11/555111/"></a>
      <div class="forum_topic_name">Can my 8GB RAM laptop run Subnautica?</div>
    </div>`;
  const sItems = parseSteamForumHtml(steamHtml, "Steam Hardware & OS");
  assert.equal(sItems.length, 1);
  assert.equal(sItems[0].id, "steam:555111");
  assert.equal(sItems[0].title, "Can my 8GB RAM laptop run Subnautica?");
});
