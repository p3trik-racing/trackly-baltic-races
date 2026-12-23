import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { getRequest, setResponseHeader } from "@tanstack/react-start/server";
import { SITE_LOCKED } from "./site-lock";

const ACCESS_CODE_SHA256 = "2d030fa21414f2b9476a13786868e9b6c2e9a627ba59dbf216904b39c09294cd";
// Cookie token is an HMAC keyed by a server-only secret, so it cannot be derived from the repo.
function accessCookieToken() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return null;
  return createHmac("sha256", key).update(`${ACCESS_CODE_SHA256}|trackly-private-preview-cookie-v2`).digest("hex");
}
const COOKIE_NAME = "trackly_access";

function sha256(value: string) {
  return createHash("sha256").update(value, "utf8").digest();
}

function matches(expected: string, actual: string) {
  return timingSafeEqual(sha256(expected), sha256(actual));
}

function hasValidAccessCookie(request: Request) {
  const token = accessCookieToken();
  if (!token) return false;
  const cookies = request.headers.get("cookie") ?? "";
  for (const part of cookies.split(";")) {
    const [name, ...value] = part.trim().split("=");
    if (name === COOKIE_NAME && matches(token, value.join("="))) return true;
  }
  return false;
}

function isLovablePreviewHost(request: Request) {
  let hostname = "";
  try { hostname = new URL(request.url).hostname; } catch { hostname = ""; }
  if (!hostname) hostname = (request.headers.get("host") ?? "").split(":")[0] ?? "";
  hostname = hostname.trim().toLowerCase();
  if (!hostname) return false;
  return (
    (hostname.startsWith("id-preview--") && hostname.endsWith(".lovable.app")) ||
    hostname.endsWith(".lovableproject.com") ||
    hostname.endsWith(".sandbox.lovable.dev") ||
    hostname === "localhost" ||
    hostname === "127.0.0.1"
  );
}

export function getSiteLockState() {
  if (!SITE_LOCKED) return { locked: false as const };
  setResponseHeader("Cache-Control", "private, no-store");
  const request = getRequest();
  if (isLovablePreviewHost(request)) return { locked: false as const };
  return { locked: !hasValidAccessCookie(request) };
}

export async function unlockWithCode(code: string) {
  setResponseHeader("Cache-Control", "private, no-store");
  const normalized = code.trim().toUpperCase();
  if (!matches(ACCESS_CODE_SHA256, createHash("sha256").update(normalized, "utf8").digest("hex"))) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    return { ok: false as const };
  }

  const token = accessCookieToken();
  if (!token) return { ok: false as const };
  setResponseHeader(
    "Set-Cookie",
    `${COOKIE_NAME}=${token}; Path=/; Max-Age=${60 * 60 * 24 * 90}; HttpOnly; Secure; SameSite=Lax`,
  );
  return { ok: true as const };
}

export async function grantPreviewAccess(accessToken: string) {
  if (!SITE_LOCKED) return { ok: true as const };
  const request = getRequest();
  const hasCookie = hasValidAccessCookie(request);
  if (!hasCookie && !isLovablePreviewHost(request)) return { ok: false as const };
  const { userFromToken, isAdmin } = await import("./app-email.server");
  const user = await userFromToken(accessToken);
  if (!user) return { ok: false as const };
  // Without the access cookie (editor preview), only admins are granted access.
  if (!hasCookie && !(await isAdmin(user.id))) return { ok: false as const };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  await supabaseAdmin.from("profiles").update({ preview_access: true } as never).eq("id", user.id);
  return { ok: true as const };
}
