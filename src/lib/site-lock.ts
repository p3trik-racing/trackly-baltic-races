export const SITE_LOCKED = true;

const EXEMPT_PATHS = new Set([
  "/privacy-policy",
  "/terms",
  "/event-terms",
  "/reset-password",
  "/robots.txt",
  "/sitemap.xml",
  "/manifest.webmanifest",
  "/favicon.svg",
  "/favicon.ico",
  "/apple-touch-icon.png",
  "/sw.js",
]);

export function isSiteLockExemptPath(pathname: string) {
  return EXEMPT_PATHS.has(pathname) || pathname.startsWith("/~oauth/") || pathname.startsWith("/icons/");
}
