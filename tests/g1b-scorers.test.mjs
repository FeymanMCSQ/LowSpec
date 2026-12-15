// Invented controls exercise scoring only. No private evaluation inputs.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { checkInput as checkPairs, score as compare } from "../scripts/reliability/g1b-score-comparisons.mjs";
import { checkInput as checkCases, score as identify } from "../scripts/reliability/g1b-score-identification.mjs";

test("both private replay readers fail closed on a changed file or duplicate ID", () => {
  for (const [check, field] of [[checkPairs, "pairs"], [checkCases, "cases"]]) {
    const row = { id: "control", cluster: "A", applicable: true };
    const bytes = Buffer.from(JSON.stringify({ version: "test", [field]: [row] }));
    const digest = b => createHash("sha256").update(b).digest("hex");
    const manifest = { version: "test", sha256: digest(bytes), caseCount: 1, clusters: 1, counts: { total: 1, primary: 1 } };
    assert.deepEqual(check(bytes, manifest), [row]);
    assert.throws(() => check(Buffer.concat([bytes, Buffer.from(" ")]), manifest));
    const duplicate = Buffer.from(JSON.stringify({ version: "test", [field]: [row, row] }));
    assert.throws(() => check(duplicate, { ...manifest, sha256: digest(duplicate), caseCount: 2, counts: { total: 2, primary: 2 } }));
  }
});

test("paired comparisons count abstentions separately and respect lower-is-better and ties", () => {
  const pairs = ["kept", "gain", "loss", "neither", "excluded"].map(id => ({
    id, kind: "cpu", workloadType: "control", applicable: id !== "excluded",
    left: { model: id, value: 10 }, right: { model: "right", value: 20 }, higherIsBetter: false,
  }));
  const predict = (central, support) => (_, id) => {
    assert.notEqual(id, "excluded");
    return support.includes(id) ? { ratio: { lower: 1, central, upper: 2 } } : null;
  };
  const old = predict(1.03, ["kept", "loss"]), current = predict(2, ["kept", "gain"]);
  const group = compare(pairs, old, current, 1.03)["cpu/control"];
  assert.equal(group.paired.before.correctDirection, 0);
  assert.equal(group.paired.after.medianAbsoluteLogRatioError, 0);
  assert.deepEqual(group.paired.direction.recovered, ["kept"]);
  assert.deepEqual(group.gained, ["gain"]);
  assert.deepEqual(group.lost, ["loss"]);
  assert.deepEqual(group.unsupportedBoth, ["neither"]);
  assert.deepEqual(group.excluded, ["excluded"]);
  assert.throws(() => compare(pairs, old, current, 0.99));
});

test("identification distinguishes a substitution, safe deferral and a correct choice", () => {
  const cases = ["resolve", "clarify"].map(action => ({
    paths: ["manual"], input: { cpu: "C", adapters: [action], ramGiB: null },
    expected: { cpu: "C", action, adapters: action === "resolve" ? ["G"] : [] },
  }));
  const prior = { manual: () => ({ cpu: "C", gpu: "other" }) };
  const current = { manual: input => ({ cpu: input.cpu, gpu: input.adapters[0] === "resolve" ? "G" : null }) };
  const result = identify(cases, prior, current);
  assert.deepEqual(result["manual/resolve"].transitions, { "wrongSubstitution -> exact": 1 });
  assert.deepEqual(result["manual/clarify"].transitions, { "wrongSubstitution -> safeDeferral": 1 });
});
