import assert from "node:assert/strict";
import test from "node:test";
import { explainOrder } from "../scripts/reliability/discovery.mjs";

test("trace attributes earlier games to their first differing sort field exactly once", () => {
  const ordered = [
    [0, 4, 0, 45, 30, 1],
    [1, 3, 0, 37, 40, 2],
    [1, 4, 1, 47, 50, 3],
    [1, 4, 0, 41, 70, 4],
    [1, 4, 0, 43, 10, 5],
    [1, 4, 0, 43, 20, 6],
    [1, 4, 0, 43, 20, 7],
  ];
  const results = explainOrder(ordered, [7, 8]);
  assert.equal(results.has(8), false);
  assert.deepEqual(results.get(7), { rank: 7, aheadBy: {
    nonExact: 1, grade: 1, actionableDescending: 1, reconstructedRankCode: 1, cataloguePosition: 1, appid: 1,
  } });
});

test("trace refuses to explain missing sort fields or an inconsistent ranking", () => {
  const row = [1, 4, 0, 41, 10, 7];
  assert.throws(() => explainOrder([row.slice(1)], []));
  assert.throws(() => explainOrder([row, row], []));
  assert.throws(() => explainOrder([row, [1, 4, 1, 41, 10, 8]], []));
  assert.throws(() => explainOrder([row, [1, 4, 0, 41, 9, 8]], []));
});
