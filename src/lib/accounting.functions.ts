import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export const getAccountingExport = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ accessToken: z.string().min(1), month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) }).parse(d))
  .handler(async ({ data }) => {
    const m = await import("./app-email.server");
    const user = await m.userFromToken(data.accessToken);
    if (!user || !(await m.isAdmin(user.id))) return { ok: false as const, error: "forbidden" };
    const a = await import("./accounting.server");
    try {
      return { ok: true as const, columns: [...a.ACCOUNTING_COLUMNS] as string[], rows: await a.buildAccountingRows(data.month) };
    } catch (e: any) {
      console.error("[accounting]", e?.message ?? e);
      return { ok: false as const, error: "Export failed" };
    }
  });
