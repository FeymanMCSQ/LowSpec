import { fileURLToPath } from "node:url";
import { sqliteBinding } from "./sqlite-binding.mjs";
import worker from "./worker.mjs";

const env = {
  READ_ONLY: true,
  DB: sqliteBinding(async () => {
    const { DatabaseSync } = await import("node:sqlite");
    return new DatabaseSync(fileURLToPath(new URL("./releases/catalogue.sqlite", import.meta.url)), { readOnly: true });
  }),
};

export default {
  fetch(request) {
    return worker.fetch(request, env, { waitUntil() {} });
  },
};
