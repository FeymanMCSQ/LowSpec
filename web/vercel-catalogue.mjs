import { readFileSync } from "node:fs";
import { openReleaseDatabase } from "./release-database.mjs";
import { sqliteBinding } from "./sqlite-binding.mjs";
import worker from "./worker.mjs";

const gameTemplate = () => {
  try {
    return readFileSync(new URL("../prototype/public/game.html", import.meta.url), "utf8");
  } catch {
    return null;
  }
};

export function catalogueHandler(includeDetails = false, directory) {
  const html = includeDetails ? gameTemplate() : null;
  const env = {
    READ_ONLY: true,
    DB: sqliteBinding(() => openReleaseDatabase(includeDetails, directory)),
    ...(html ? { GAME_HTML: html } : {}),
  };
  return {
    fetch(request) {
      return worker.fetch(request, env, { waitUntil() {} });
    },
  };
}

export default catalogueHandler();
