import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isShortMapLink } from "./map-input";

export const resolveMapShortLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({
    url: z.string().max(2048).refine(isShortMapLink, "A valid HTTPS Google Maps short link is required"),
  }).parse(data))
  .handler(async ({ data }) => {
    const { resolveShortMapUrl } = await import("./map-links.server");
    return resolveShortMapUrl(data.url);
  });
