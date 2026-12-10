import { openReleaseDatabase } from "./release-database.mjs";
import { sqliteBinding } from "./sqlite-binding.mjs";
import worker from "./worker.mjs";

export function catalogueHandler(includeDetails = false) {
  const env = { READ_ONLY: true, DB: sqliteBinding(() => openReleaseDatabase(includeDetails)) };
  return {
    fetch(request) {
      return worker.fetch(request, env, { waitUntil() {} });
    },
  };
}

export default catalogueHandler();
