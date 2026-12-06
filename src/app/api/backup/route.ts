import { z } from "zod";
import { ApplicationError } from "@/application/errors";
import { requireRequestActor } from "@/server/auth/request-actor";
import { createTeamBackup, tasksCsv } from "@/server/backup/export";
import { errorResponse } from "@/server/http/errors";

export const runtime = "nodejs";

const FormatSchema = z.enum(["json", "csv"]);

export async function GET(request: Request) {
  try {
    const actor = await requireRequestActor();
    if (actor.role !== "HEAD_OF_MARKETING") {
      throw new ApplicationError("FORBIDDEN", "Only the Head of Marketing can export team backups.");
    }

    const format = FormatSchema.parse(new URL(request.url).searchParams.get("format") ?? "json");
    const backup = await createTeamBackup();
    const stamp = backup.exportedAt.replaceAll(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
    const isCsv = format === "csv";
    return new Response(isCsv ? tasksCsv(backup) : JSON.stringify(backup), {
      headers: {
        "Content-Type": isCsv ? "text/csv; charset=utf-8" : "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="marketing-team-${stamp}.${format}"`,
        "Cache-Control": "private, no-store, max-age=0",
        "Pragma": "no-cache",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
