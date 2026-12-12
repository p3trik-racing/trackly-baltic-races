import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export const getSiteLockStatus = createServerFn({ method: "GET" }).handler(async () => {
  const { getSiteLockState } = await import("./site-lock.server");
  return getSiteLockState();
});

export const unlockSite = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({ code: z.string().max(200) }).parse(data))
  .handler(async ({ data }) => {
    const { unlockWithCode } = await import("./site-lock.server");
    return unlockWithCode(data.code);
  });
