import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BACKUP_TABLES } from "../src/server/backup/export";

describe("backup schema coverage", () => {
  it("includes every app table created by the deployed migrations", () => {
    const directory = join(process.cwd(), "supabase/migrations");
    const createdTables = readdirSync(directory)
      .filter((name) => name.endsWith(".sql"))
      .flatMap((name) => {
        const sql = readFileSync(join(directory, name), "utf8");
        return [...sql.matchAll(/create table (?:if not exists )?public\.([a-z_]+)/gi)].map((match) => match[1]);
      });
    expect([...BACKUP_TABLES].sort()).toEqual(createdTables.sort());
  });
});
