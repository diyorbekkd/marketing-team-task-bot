import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BACKUP_EXCLUDED_TABLES, BACKUP_TABLES } from "../src/server/backup/export";

describe("backup schema coverage", () => {
  it("classifies every app table created by the repository migrations", () => {
    const directory = join(process.cwd(), "supabase/migrations");
    const createdTables = readdirSync(directory)
      .filter((name) => name.endsWith(".sql"))
      .flatMap((name) => {
        const sql = readFileSync(join(directory, name), "utf8");
        return [...sql.matchAll(/create table (?:if not exists )?public\.([a-z_]+)/gi)].map((match) => match[1]);
      });
    expect([...BACKUP_TABLES, ...BACKUP_EXCLUDED_TABLES].sort()).toEqual(createdTables.sort());
    expect(new Set([...BACKUP_TABLES, ...BACKUP_EXCLUDED_TABLES]).size).toBe(createdTables.length);
  });
});
