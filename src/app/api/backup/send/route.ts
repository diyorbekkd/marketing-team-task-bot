import { ApplicationError } from "@/application/errors";
import { requireRequestActor } from "@/server/auth/request-actor";
import { createTeamBackup, tasksCsv } from "@/server/backup/export";
import { getTelegramConfig } from "@/server/config";
import { errorResponse } from "@/server/http/errors";
import { sendTelegramBackup } from "@/telegram/client";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const origin = request.headers.get("origin");
    if (origin !== new URL(request.url).origin) {
      throw new ApplicationError("FORBIDDEN", "The backup request must come from this app.");
    }

    const actor = await requireRequestActor();
    if (actor.role !== "HEAD_OF_MARKETING") {
      throw new ApplicationError("FORBIDDEN", "Only the Head of Marketing can export team backups.");
    }

    const backup = await createTeamBackup();
    const stamp = backup.exportedAt.replaceAll(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
    await sendTelegramBackup(getTelegramConfig().botToken, {
      chatId: actor.telegramUserId,
      json: JSON.stringify(backup),
      csv: tasksCsv(backup),
      stamp,
    });
    return Response.json({ sent: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
