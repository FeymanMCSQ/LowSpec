import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

export const releaseDirectory = fileURLToPath(new URL("./releases/", import.meta.url));

export async function openReleaseDatabase(includeDetails = false, directory = releaseDirectory) {
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(resolve(directory, "catalogue.sqlite"), { readOnly: true });
  try {
    db.exec("PRAGMA temp_store = MEMORY");
    if (includeDetails && db.prepare("SELECT 1 FROM sqlite_schema WHERE name='game_cards'").get()) {
      db.prepare("ATTACH DATABASE ? AS details_0").run(resolve(directory, "game-details-0.sqlite"));
      db.prepare("ATTACH DATABASE ? AS details_1").run(resolve(directory, "game-details-1.sqlite"));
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
