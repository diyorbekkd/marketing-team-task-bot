import { beforeEach, describe, expect, it, vi } from "vitest";

const { requireRequestActor, getSupabaseAdminClient, from, sendTelegramBackup, getTelegramConfig } = vi.hoisted(() => ({
  requireRequestActor: vi.fn(),
  getSupabaseAdminClient: vi.fn(),
  from: vi.fn(),
  sendTelegramBackup: vi.fn(),
  getTelegramConfig: vi.fn(),
}));

vi.mock("../src/server/auth/request-actor", () => ({ requireRequestActor }));
vi.mock("../src/server/db/supabase", () => ({ getSupabaseAdminClient }));
vi.mock("../src/telegram/client", () => ({ sendTelegramBackup }));
vi.mock("../src/server/config", () => ({ getTelegramConfig }));

const tableRows: Record<string, Array<Record<string, unknown>>> = {};
let failingTable: string | null = null;

function request(format = "json") {
  return new Request(`https://example.test/api/backup?format=${format}`);
}

describe("Head-only production backup", () => {
  beforeEach(() => {
    requireRequestActor.mockReset();
    getSupabaseAdminClient.mockReset();
    from.mockReset();
    sendTelegramBackup.mockReset();
    getTelegramConfig.mockReset();
    getTelegramConfig.mockReturnValue({ botToken: "test-token" });
    sendTelegramBackup.mockResolvedValue(undefined);
    for (const key of Object.keys(tableRows)) delete tableRows[key];
    failingTable = null;

    from.mockImplementation((table: string) => {
      const query = {
        order: vi.fn(() => query),
        range: async (start: number, end: number) => {
          if (failingTable === table) return { data: null, count: null, error: { code: "TEST_ERROR" } };
          const rows = tableRows[table] ?? [];
          return { data: rows.slice(start, end + 1), count: rows.length, error: null };
        },
      };
      return { select: () => query };
    });
    getSupabaseAdminClient.mockReturnValue({ from });
  });

  it("rejects employees before reading any team table", async () => {
    requireRequestActor.mockResolvedValue({ role: "SMM_MANAGER" });
    const { GET } = await import("../src/app/api/backup/route");
    const response = await GET(request());
    expect(response.status).toBe(403);
    expect(from).not.toHaveBeenCalled();
    expect(response.headers.get("content-disposition")).toBeNull();
  });

  it("exports every row beyond the Supabase 1000-row limit and includes history", async () => {
    requireRequestActor.mockResolvedValue({ role: "HEAD_OF_MARKETING" });
    tableRows.users = [{ id: "head", display_name: "Head" }];
    tableRows.tasks = [{ id: "task-1", title: "Webinar", creator_id: "head", assignee_id: "head" }];
    tableRows.task_events = Array.from({ length: 1201 }, (_, n) => ({ id: `event-${n}`, task_id: "task-1" }));

    const { GET } = await import("../src/app/api/backup/route");
    const response = await GET(request());
    const backup = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("content-disposition")).toContain("attachment");
    expect(backup.counts.task_events).toBe(1201);
    expect(backup.tables.task_events).toHaveLength(1201);
    expect(backup.tables.task_events[1200].id).toBe("event-1200");
    expect(backup.tables.tasks[0].title).toBe("Webinar");
    expect(backup.dataSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(from).toHaveBeenCalledWith("deadline_change_requests");
    expect(from).toHaveBeenCalledWith("task_reminder_deliveries");
    expect(from).toHaveBeenCalledWith("task_checkpoints");
    expect(from).not.toHaveBeenCalledWith("assistant_turns");
  });

  it("never offers a partial download if any table fails", async () => {
    requireRequestActor.mockResolvedValue({ role: "HEAD_OF_MARKETING" });
    failingTable = "task_events";
    const { GET } = await import("../src/app/api/backup/route");
    const response = await GET(request());
    expect(response.status).toBe(500);
    expect(response.headers.get("content-disposition")).toBeNull();
  });

  it("makes Excel CSV readable without evaluating task text as a formula", async () => {
    requireRequestActor.mockResolvedValue({ role: "HEAD_OF_MARKETING" });
    tableRows.users = [{ id: "head", display_name: "Head" }];
    tableRows.tasks = [{
      id: "task-1", title: "=1+1", description: "+danger", creator_id: "head", assignee_id: "head",
    }];
    const { GET } = await import("../src/app/api/backup/route");
    const response = await GET(request("csv"));
    const csv = await response.text();
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/csv");
    expect(csv).toContain('"\'=1+1"');
    expect(csv).toContain('"\'+danger"');
    expect(csv).toContain('"Head"');
  });

  it("sends both files only to the signed-in Head's Telegram account", async () => {
    requireRequestActor.mockResolvedValue({ role: "HEAD_OF_MARKETING", telegramUserId: "12345" });
    const { POST } = await import("../src/app/api/backup/send/route");
    const response = await POST(new Request("https://example.test/api/backup/send", {
      method: "POST", headers: { Origin: "https://example.test" },
    }));

    expect(response.status).toBe(200);
    expect(sendTelegramBackup).toHaveBeenCalledOnce();
    expect(sendTelegramBackup).toHaveBeenCalledWith("test-token", expect.objectContaining({
      chatId: "12345", json: expect.stringContaining('"format":"marketing-team-task-bot"'),
      csv: expect.stringContaining('"id","title"'),
    }));
  });

  it("rejects cross-site sends and employees before reading any backup data", async () => {
    requireRequestActor.mockResolvedValue({ role: "HEAD_OF_MARKETING", telegramUserId: "12345" });
    const { POST } = await import("../src/app/api/backup/send/route");
    const crossSite = await POST(new Request("https://example.test/api/backup/send", {
      method: "POST", headers: { Origin: "https://other.example" },
    }));
    expect(crossSite.status).toBe(403);
    expect(from).not.toHaveBeenCalled();

    requireRequestActor.mockResolvedValue({ role: "SMM_MANAGER", telegramUserId: "23456" });
    const employee = await POST(new Request("https://example.test/api/backup/send", {
      method: "POST", headers: { Origin: "https://example.test" },
    }));
    expect(employee.status).toBe(403);
    expect(from).not.toHaveBeenCalled();
    expect(sendTelegramBackup).not.toHaveBeenCalled();
  });
});
