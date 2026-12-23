export interface MapCoordinates {
  lat: number;
  lng: number;
  label?: string;
}

const NUMBER = String.raw`[+-]?(?:\d+(?:\.\d+)?|\.\d+)`;
const SHORT_MAP_HOSTS = new Set(["maps.app.goo.gl", "goo.gl"]);
const FULL_MAP_HOSTS = new Set(["www.google.com", "google.com", "maps.google.com"]);

function coordinates(lat: number, lng: number, label?: string): MapCoordinates | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return label ? { lat, lng, label } : { lat, lng };
}

function coordinatePair(text: string): MapCoordinates | null {
  const match = text.match(new RegExp(`^\\s*(${NUMBER})\\s*°?\\s*([NS])?\\s*(?:,\\s*|\\s+)(${NUMBER})\\s*°?\\s*([EW])?\\s*$`, "i"));
  if (!match) return null;
  const rawLat = Number(match[1]);
  const rawLng = Number(match[3]);
  const latHemisphere = match[2]?.toUpperCase();
  const lngHemisphere = match[4]?.toUpperCase();
  const lat = latHemisphere === "S" ? -Math.abs(rawLat) : latHemisphere === "N" ? Math.abs(rawLat) : rawLat;
  const lng = lngHemisphere === "W" ? -Math.abs(rawLng) : lngHemisphere === "E" ? Math.abs(rawLng) : rawLng;
  return coordinates(lat, lng);
}

function placeLabel(url: URL): string | undefined {
  const part = url.pathname.match(/\/maps\/place\/([^/]+)/)?.[1];
  if (!part) return undefined;
  try {
    return decodeURIComponent(part.replace(/\+/g, " ")).trim() || undefined;
  } catch {
    return undefined;
  }
}

/** Reads typed coordinates or a full Google Maps URL without making a request. */
export function parseMapInput(text: string): MapCoordinates | null {
  const trimmed = text.trim();
  const typed = coordinatePair(trimmed);
  if (typed) return { ...typed, label: trimmed };

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (!FULL_MAP_HOSTS.has(url.hostname)) return null;

  const label = placeLabel(url);
  const precise = url.pathname.match(new RegExp(`!3d(${NUMBER})!4d(${NUMBER})`));
  if (precise) return coordinates(Number(precise[1]), Number(precise[2]), label);

  const viewport = url.pathname.match(new RegExp(`@(${NUMBER}),(${NUMBER})`));
  if (viewport) return coordinates(Number(viewport[1]), Number(viewport[2]), label);

  for (const key of ["q", "query", "ll"]) {
    const pair = coordinatePair(url.searchParams.get(key) ?? "");
    if (pair) return { ...pair, ...(label ? { label } : {}) };
  }
  return null;
}

export function isShortMapLink(text: string): boolean {
  try {
    const url = new URL(text.trim());
    return url.protocol === "https:" && SHORT_MAP_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}

/** Original query, postcode-free query, then individual address parts; at most four Photon calls. */
export function addressSearchQueries(text: string): string[] {
  const original = text.trim();
  const withoutPostcodes = original
    .replace(/\b(?:LV[-\s]?\d{4}|LT[-\s]?\d{5}|EE[-\s]?\d{5})\b/gi, " ")
    .replace(/\b\d{5}\b/g, " ")
    .split(",")
    .map((part) => part.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join(", ");
  const queries = [original];
  if (withoutPostcodes && withoutPostcodes !== original) queries.push(withoutPostcodes);
  const parts = withoutPostcodes
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length >= 3 && !/^[A-Z]{1,3}\d{1,4}$/i.test(part))
    .sort((a, b) => b.length - a.length);
  for (const part of parts) if (!queries.includes(part)) queries.push(part);
  return queries.filter(Boolean).filter((query, index, all) => all.indexOf(query) === index).slice(0, 4);
}
