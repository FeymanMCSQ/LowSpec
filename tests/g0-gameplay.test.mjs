import assert from "node:assert/strict";
import test from "node:test";
import { inputAmbiguity, playable, summarize } from "../scripts/reliability/gameplay.mjs";

test("gameplay labels accept exact thresholds and decisive bounds only", () => {
  assert.equal(playable({ average_fps: 30 }, 30), true);
  assert.equal(playable({ average_fps: 29.9 }, 30), false);
  assert.equal(playable({ average_fps_lt: 30 }, 30), false);
  assert.equal(playable({ average_fps_gt: 30 }, 30), true);
  assert.throws(() => playable({ average_fps_gt: 15 }, 30));
  assert.throws(() => playable({ average_fps_lt: 35 }, 30));
  assert.throws(() => playable({ average_fps: 0, average_fps_gt: 60 }, 30));
  assert.throws(() => playable({}, 30));
});

test("gameplay recall includes abstentions and undefined precision stays null", () => {
  const rows = [true, false].flatMap(positive =>
    ["try", "below", "abstain"].map(policy => ({ positive, policy })));
  const result = summarize(rows, "policy", true);
  assert.equal(result.recall.numerator, 1);
  assert.equal(result.recall.denominator, 3);
  assert.equal(result.precision.value, 0.5);
  assert.deepEqual(result.precision.wilson95, [0.09453, 0.90547]);
  assert.equal(result.decisionCoverage.numerator, 4);
  assert.equal(result.decisionCoverage.denominator, 6);
  assert.equal(result.abstainPositive, 1);
  assert.equal(result.abstainNegative, 1);
  assert.equal(summarize(rows.filter(r => r.policy !== "try"), "policy").precision.value, null);
  assert.throws(() => summarize(rows, "other"));
});

test("input collisions constrain recall even with perfect knowledge of the development labels", () => {
  const rows = [
    { input: "a", positive: true }, { input: "a", positive: false },
    { input: "b", positive: true }, { input: "b", positive: true },
    { input: "c", positive: false },
  ];
  assert.deepEqual(inputAmbiguity(rows), {
    distinctInputs: 3, contradictoryInputs: 1, observationsInContradictoryInputs: 2,
    maxRecallAtZeroFalsePositives: { numerator: 2, denominator: 3, value: 0.66667 },
  });
});
