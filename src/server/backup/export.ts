import "server-only";

import { createHash } from "node:crypto";
import { getSupabaseAdminClient } from "@/server/db/supabase";

// Durable task-system data through the latest repository migration. Private AI
// conversations and short-lived web login challenges are deliberately excluded.
export const BACKUP_TABLES = [
  "users",
  "user_events",
  "tasks",
  "task_events",
  "deadline_change_requests",
  "reassign_requests",
  "task_revisions",
  "recurring_definitions",
  "task_checklists",
  "task_checklist_items",
  "report_deliveries",
  "task_reminder_deliveries",
  "task_comments",
  "notification_outbox",
  "user_notification_preferences",
  "workflow_templates",
  "workflow_template_steps",
  "workflow_runs",
  "user_task_plans",
  "task_checkpoints",
  "task_video_briefs",
  "task_templates",
  "task_template_instances",
  "browser_task_requests",
  "browser_action_notification_intents",
] as const;

export type BackupTable = (typeof BACKUP_TABLES)[number];
export type BackupRow = Record<string, unknown>;

export const BACKUP_EXCLUDED_TABLES = ["assistant_turns", "web_login_challenges"] as const;

const BACKUP_ORDER_COLUMNS: Partial<Record<BackupTable, readonly string[]>> = {
  user_notification_preferences: ["user_id"],
  user_task_plans: ["user_id", "task_id"],
  task_video_briefs: ["task_id"],
  task_template_instances: ["task_id"],
  browser_task_requests: ["request_id"],
};

export interface TeamBackup {
  format: "marketing-team-task-bot";
  version: 2;
  exportedAt: string;
  schemaThrough: "20261206080819_browser_action_notification_intents";
  counts: Record<BackupTable, number>;
  dataSha256: string;
  tables: Record<BackupTable, BackupRow[]>;
}

const PAGE_SIZE = 500;

async function readTable(table: BackupTable): Promise<BackupRow[]> {
  const client = getSupabaseAdminClient();
  const rows: BackupRow[] = [];
  let expectedCount: number | null = null;

  for (let from = 0; ; from += PAGE_SIZE) {
    let query = client.from(table).select("*", { count: "exact" });
    for (const column of BACKUP_ORDER_COLUMNS[table] ?? ["id"]) {
      query = query.order(column, { ascending: true });
    }
    const { data, count, error } = await query.range(from, from + PAGE_SIZE - 1);

    if (error || data === null || count === null) {
      throw new Error(`Backup read failed for ${table}: ${error?.code ?? "missing result"}`);
    }
    if (expectedCount === null) expectedCount = count;
    if (count !== expectedCount) throw new Error(`Backup table changed during export: ${table}`);

    rows.push(...(data as BackupRow[]));
    if (rows.length === expectedCount) return rows;
    if (data.length === 0 || rows.length > expectedCount) {
      throw new Error(`Backup row count mismatch for ${table}`);
    }
  }
}

export async function createTeamBackup(): Promise<TeamBackup> {
  const pairs = await Promise.all(BACKUP_TABLES.map(async (table) => [table, await readTable(table)] as const));
  const tables = Object.fromEntries(pairs) as TeamBackup["tables"];
  const counts = Object.fromEntries(pairs.map(([table, rows]) => [table, rows.length])) as TeamBackup["counts"];
  const dataSha256 = createHash("sha256").update(JSON.stringify(tables)).digest("hex");

  return {
    format: "marketing-team-task-bot",
    version: 2,
    exportedAt: new Date().toISOString(),
    schemaThrough: "20261206080819_browser_action_notification_intents",
    counts,
    dataSha256,
    tables,
  };
}

function csvCell(value: unknown): string {
  const raw = String(value ?? "").replaceAll("\0", "");
  // Excel can evaluate formulas even in quoted CSV cells. Prefix dangerous
  // leading characters so task titles/descriptions remain plain text.
  const safe = /^[\s]*[=+\-@]/u.test(raw) ? `'${raw}` : raw;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function tasksCsv(backup: TeamBackup): string {
  const names = new Map(backup.tables.users.map((user) => [user.id, String(user.display_name ?? "")]));
  const columns = [
    "id", "title", "description", "status", "priority", "deadline",
    "creator_id", "creator_name", "assignee_id", "assignee_name",
    "blocked_reason", "created_at", "updated_at", "completed_at", "cancelled_at",
  ];
  const lines = [columns.map(csvCell).join(",")];
  for (const task of backup.tables.tasks) {
    const values: Record<string, unknown> = {
      ...task,
      creator_name: names.get(String(task.creator_id)) ?? "",
      assignee_name: names.get(String(task.assignee_id)) ?? "",
    };
    lines.push(columns.map((column) => csvCell(values[column])).join(","));
  }
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
