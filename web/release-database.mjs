import { fileURLToPath } from "node:url";

export async function openReleaseDatabase(includeDetails = false) {
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(fileURLToPath(new URL("./releases/catalogue.sqlite", import.meta.url)), { readOnly: true });
  try {
    if (includeDetails && db.prepare("SELECT 1 FROM sqlite_schema WHERE name='game_cards'").get()) {
      db.prepare("ATTACH DATABASE ? AS details_0").run(fileURLToPath(new URL("./releases/game-details-0.sqlite", import.meta.url)));
      db.prepare("ATTACH DATABASE ? AS details_1").run(fileURLToPath(new URL("./releases/game-details-1.sqlite", import.meta.url)));
      db.exec(`CREATE TEMP VIEW game_detail_batches AS
        SELECT id, payload FROM details_0.batches
        UNION ALL
        SELECT id, payload FROM details_1.batches`);
    }
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}
