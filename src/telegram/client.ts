import "server-only";

import { z } from "zod";

const TelegramApiResponseSchema = z.object({
  ok: z.boolean(),
  description: z.string().optional(),
});

export async function sendTelegramMessage(
  botToken: string,
  input: Readonly<{ chatId: number | string; text: string; replyMarkup?: unknown }>,
): Promise<void> {
  const response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: input.chatId, text: input.text, reply_markup: input.replyMarkup }),
    signal: AbortSignal.timeout(8_000),
  });

  const payload: unknown = await response.json();
  const parsed = TelegramApiResponseSchema.safeParse(payload);
  if (!response.ok || !parsed.success || !parsed.data.ok) {
    const detail = parsed.success ? parsed.data.description : undefined;
    throw new Error(detail ? `Telegram API rejected the message: ${detail}` : "Telegram API rejected the message.");
  }
}

export async function sendTelegramBackup(
  botToken: string,
  input: Readonly<{ chatId: string; json: string; csv: string; stamp: string }>,
): Promise<void> {
  const jsonBytes = new TextEncoder().encode(input.json);
  const csvBytes = new TextEncoder().encode(input.csv);
  if (jsonBytes.length > 45_000_000 || csvBytes.length > 45_000_000) {
    throw new Error("The backup is too large for Telegram; download it from a web browser.");
  }

  const form = new FormData();
  form.set("chat_id", input.chatId);
  form.set("media", JSON.stringify([
    { type: "document", media: "attach://full_backup", caption: "Marketing task manager · to‘liq JSON nusxa" },
    { type: "document", media: "attach://tasks_csv", caption: "Marketing task manager · Excel uchun vazifalar CSV" },
  ]));
  form.set("full_backup", new Blob([jsonBytes], { type: "application/json" }), `marketing-team-${input.stamp}.json`);
  form.set("tasks_csv", new Blob([csvBytes], { type: "text/csv; charset=utf-8" }), `marketing-tasks-${input.stamp}.csv`);

  const response = await fetch(`https://api.telegram.org/bot${botToken}/sendMediaGroup`, {
    method: "POST",
    body: form,
    signal: AbortSignal.timeout(30_000),
  });
  const payload: unknown = await response.json();
  const parsed = TelegramApiResponseSchema.safeParse(payload);
  if (!response.ok || !parsed.success || !parsed.data.ok) {
    throw new Error("Telegram could not deliver the backup to the Head's private chat.");
  }
}

export async function answerTelegramCallback(botToken: string, callbackQueryId: string): Promise<void> {
  await fetch(`https://api.telegram.org/bot${botToken}/answerCallbackQuery`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ callback_query_id: callbackQueryId }),
    signal: AbortSignal.timeout(8_000),
  });
}
