import { readFileSync } from "node:fs";
import { sqliteBinding } from "./sqlite-binding.mjs";
import worker from "./worker.mjs";

const env = {
  DEMO_READ_ONLY: true,
  DB: sqliteBinding(async () => {
    const { DatabaseSync } = await import("node:sqlite");
    const db = new DatabaseSync(":memory:");
    try {
      db.exec(readFileSync(new URL("./schema.sql", import.meta.url), "utf8"));
      db.exec(readFileSync(new URL("./demo.sql", import.meta.url), "utf8"));
      db.exec("PRAGMA query_only = ON");
      return db;
    } catch (error) {
      db.close();
      throw error;
    }
  }),
};

export default {
  fetch(request) {
    return worker.fetch(request, env, { waitUntil() {} });
  },
};
