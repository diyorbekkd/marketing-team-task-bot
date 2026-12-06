import { afterEach, describe, expect, it, vi } from "vitest";

describe("Telegram backup delivery", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("sends two named documents to the specified private chat in one media group", async () => {
    const send = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal("fetch", send);
    const { sendTelegramBackup } = await import("../src/telegram/client");
    await sendTelegramBackup("test-token", {
      chatId: "42", json: '{"format":"test"}', csv: "id,title\r\n", stamp: "20261206T100000Z",
    });

    expect(send).toHaveBeenCalledOnce();
    const [url, options] = send.mock.calls[0];
    expect(url).toBe("https://api.telegram.org/bottest-token/sendMediaGroup");
    const form = options.body as FormData;
    expect(form.get("chat_id")).toBe("42");
    expect(JSON.parse(String(form.get("media")))).toEqual([
      expect.objectContaining({ type: "document", media: "attach://full_backup" }),
      expect.objectContaining({ type: "document", media: "attach://tasks_csv" }),
    ]);
    expect((form.get("full_backup") as File).name).toMatch(/\.json$/);
    expect((form.get("tasks_csv") as File).name).toMatch(/\.csv$/);
  });
});
