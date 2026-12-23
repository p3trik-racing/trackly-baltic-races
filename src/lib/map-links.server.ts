import { parseMapInput } from "./map-input";

const ALLOWED_HOSTS = new Set(["maps.app.goo.gl", "goo.gl", "www.google.com", "google.com", "maps.google.com", "consent.google.com"]);

function allowedRedirect(url: URL): boolean {
  return url.protocol === "https:" && ALLOWED_HOSTS.has(url.hostname);
}

/** Resolve only Google short-link redirects; response bodies are never read or returned. */
export async function resolveShortMapUrl(input: string) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);
  let current = new URL(input);
  try {
    for (let hop = 0; hop < 5; hop += 1) {
      if (!allowedRedirect(current)) return null;
      const response = await fetch(current, { redirect: "manual", signal: controller.signal });
      const location = response.headers.get("location");
      if (response.status >= 300 && response.status < 400 && location) {
        current = new URL(location, current);
        continue;
      }
      const parsed = parseMapInput(current.href);
      if (!parsed) return null;
      return { lat: parsed.lat, lng: parsed.lng, ...(parsed.label ? { label: parsed.label } : {}) };
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
