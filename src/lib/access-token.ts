import { supabase } from "@/integrations/supabase/client";
import { grantPreviewAccessFn } from "@/lib/site-lock.functions";

/** Current session access token for server-side email functions (null when signed out). */
export async function accessToken() {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

/** Fire-and-forget: never blocks or breaks the UI. */
export function fireAndForget(fn: (token: string) => Promise<unknown>) {
  accessToken().then((t) => (t ? fn(t) : null)).catch((e) => console.warn("[email]", e));
}

/** Records server-side that this signed-in user entered the preview code on this device. */
export async function ensurePreviewAccess() {
  try {
    const t = await accessToken();
    if (!t) return;
    await grantPreviewAccessFn({ data: { accessToken: t } });
  } catch (e) {
    console.warn("[preview]", e);
  }
}
