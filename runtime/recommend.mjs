import { DatabaseSync } from "node:sqlite";

import { decodeTier, indexBenchmarks, makeProfile, scoreTier } from "./compatibility.mjs";
import {
  BENCHMARKS, CATALOGUE_CANDIDATES, GAME, GAME_TIERS, GAMING_OBSERVATIONS, compareRecommendations,
} from "./catalogue.mjs";

function checkGame(db, arg, profile, benchmarks) {
  const appid = Number(arg);
  if (!/^\d+$/.test(arg ?? "") || !Number.isSafeInteger(appid) || appid <= 0) {
    throw new RangeError("Expected a positive Steam AppID");
  }
  const game = db.prepare(GAME).get(appid);
  if (!game) return { appid, catalogue_status: "not_found" };
  const { name } = game;
  const nativeSupport = game[profile.platform];
  if (nativeSupport === 0) {
    const verdict = { status: "unknown", score: null, evidence: "native_platform_not_listed" };
    return { appid, name, platform: profile.platform, minimum: verdict, recommended: verdict };
  }
  const tiers = Object.fromEntries(db.prepare(GAME_TIERS).all(appid, profile.platform)
    .map((row) => [row.tier, decodeTier(row)]));
  const recommended = scoreTier(tiers.recommended, profile, benchmarks);
  if (recommended.status === "incompatible") recommended.status = "below_recommended";
  const hasObservations = db.prepare(
    "SELECT 1 FROM sqlite_schema WHERE type='table' AND name='gaming_observations'"
  ).get();
  const observations = hasObservations
    ? db.prepare(GAMING_OBSERVATIONS)
      .all(appid, profile.platform, profile.cpu, profile.ramMiB, JSON.stringify(profile.gpus))
      .map((row) => ({ ...row, settings: JSON.parse(row.settings) }))
    : [];
  return {
    appid,
    name,
    platform: profile.platform,
    minimum: { source_id: tiers.minimum?.source_id ?? null, ...scoreTier(tiers.minimum, profile, benchmarks) },
    recommended: {
      source_id: tiers.recommended?.source_id ?? null,
      ...recommended,
    },
    gaming_observations: observations,
  };
}

function recommend(db, arg, profile, benchmarks) {
  const limit = arg == null ? 20 : Number(arg);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new RangeError("Limit must be between 1 and 100");
  const options = db.prepare(CATALOGUE_CANDIDATES)
    .iterate(JSON.stringify(profile.preferences), profile.platform, Number(profile.preferences.length === 0),
      profile.platform);
  const results = [];
  for (const row of options) {
    const match = scoreTier(decodeTier(row), profile, benchmarks);
    if (match.status === "incompatible") continue;
    const { appid, name, preference_matches, source_id } = row;
    const { status, score, evidence } = match;
    results.push({ appid, name, preference_matches, source_id, status, score, evidence });
  }
  return results.sort(compareRecommendations).slice(0, limit);
}

const [command, database, json, arg] = process.argv.slice(2);
try {
  if (!["check", "recommend"].includes(command) || !database || !json) {
    throw new TypeError("Usage: node runtime/recommend.mjs <check|recommend> <database> '<profile JSON>' [appid|limit]");
  }
  const profile = makeProfile(JSON.parse(json));
  const db = new DatabaseSync(database, { readOnly: true });
  try {
    const benchmarks = indexBenchmarks(db.prepare(BENCHMARKS).all());
    const result = command === "check" ? checkGame(db, arg, profile, benchmarks) : recommend(db, arg, profile, benchmarks);
    console.log(JSON.stringify(result, null, 2));
  } finally {
    db.close();
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
