import assert from "node:assert/strict";
import test from "node:test";
import { compareReports, summarize, transitions } from "../scripts/reliability/gameplay.mjs";
import { replayCustomer } from "../scripts/reliability/customer-c002.mjs";
import frozen from "../docs/reliability/g1a/gameplay-cases.json" with { type: "json" };
import g0 from "../docs/reliability/evidence/gameplay.json" with { type: "json" };
import customer from "../docs/reliability/g1a/customer-c002.json" with { type: "json" };

test("opaque development cases reproduce all five frozen policy summaries", () => {
  const policies = Object.keys(g0.gameplay.all);
  assert.equal(frozen.split, "development");
  assert.equal(frozen.snapshot, g0.snapshot);
  assert.deepEqual(frozen.sha256TextLFOrBinary, g0.sha256TextLFOrBinary);
  assert.equal(new Set(frozen.cases.map(row => row.id)).size, 13);
  const rows = frozen.cases.map(row => {
    assert.match(row.id, /^GP-[0-9a-f]{16}$/);
    assert.deepEqual(Object.keys(row), ["id", "expected", "workerType", ...policies]);
    assert.ok(["try", "below"].includes(row.expected));
    return { ...row, positive: row.expected === "try" };
  });
  for (const name of policies) {
    assert.deepEqual(summarize(rows, name, true), g0.gameplay.all[name]);
    if (name !== "strict") assert.deepEqual(transitions(rows, rows, "strict", name), frozen.changesFromStrict[name]);
  }
});

test("match decisions by case ID across reordering and distinguish errors from abstentions", () => {
  const before = ["try", "below", "below", "abstain", "abstain"].map((value, id) => ({ id, value, expected: "try" }));
  const after = ["abstain", "abstain", "below", "try", "below"].map((value, id) => ({ id, value, expected: "try" }));
  const result = transitions(before, after.reverse(), "value", "value");
  assert.deepEqual(result, {
    recovered: [3], regressed: [0], unchanged: [2], errorToAbstention: [1], abstentionToError: [4],
  });
  const identical = compareReports(frozen, { ...frozen, cases: [...frozen.cases].reverse() });
  for (const diff of Object.values(identical)) assert.equal(diff.unchanged.length, 13);
});

test("reject unpaired cases and altered inputs before comparing", () => {
  const [row, ...others] = frozen.cases;
  const compare = cases => compareReports(frozen, { ...frozen, cases });
  assert.throws(() => compare(others));
  assert.throws(() => compare([row, row, ...others]));
  assert.throws(() => compare([{ ...row, expected: row.expected === "try" ? "below" : "try" }, ...others]));
  assert.throws(() => compareReports(frozen, { ...frozen, sha256TextLFOrBinary: {} }));
});

test("C002 keeps customer feedback separate and checks each retail title against its detail page", async () => {
  const replay = await replayCustomer();
  assert.equal(replay.measurementSuite, false);
  assert.equal(replay.split, "development");
  assert.deepEqual(replay.games.map(g => [g.appid, g.reportedGameplay]),
    [[238320, "smooth"], [414700, "smooth"], [1304930, null]]);
  assert.ok(replay.games.every(g => g.search.exactFirstInAllAndDetailAgrees));
  assert.deepEqual(replay.reportedOutsideForm, customer.reportedOutsideForm);
  // Preserve the historical miss without requiring future serving versions to abstain.
  assert.ok(customer.games.every(g => g.type === "unknown" && !g.matchingObservation));
});
