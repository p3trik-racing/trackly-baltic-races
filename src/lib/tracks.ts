export interface PriceRule { id?: string; venue_id?: string; days: number[]; start_time: string; end_time: string; price_per_hour: number; label: string | null }
export interface Slot {
  id: string; venue_id: string; date: string; start_time: string; end_time: string; price_total: number;
  min_cars: number; max_cars: number; per_spot_price: number | null; status: string; host_id: string | null;
  split_deadline: string | null; host_gap: number | null; notes: string | null;
}

export const hhmm = (t: string | null | undefined) => (t ? String(t).slice(0, 5) : "");
export const slotStart = (s: Pick<Slot, "date" | "start_time">) => new Date(`${s.date}T${hhmm(s.start_time)}:00`);
export const perSpot = (s: Pick<Slot, "per_spot_price" | "price_total" | "max_cars">) =>
  Math.ceil(Number(s.per_spot_price ?? Number(s.price_total) / Math.max(1, s.max_cars)) * 100) / 100;
export const eur = (n: number) => `€${Number(n).toFixed(Number(n) % 1 ? 2 : 0)}`;

export const PRICE_UNITS = [60, 30, 15, 10] as const;
/** Minutes a venue's prices are shown per; anything unknown falls back to one hour. */
export const priceUnit = (value: unknown) => {
  const n = Number(value);
  return (PRICE_UNITS as readonly number[]).includes(n) ? n : 60;
};
/** Price for one display unit, from the stored hourly price. */
export const unitPrice = (pricePerHour: number, unitMinutes: number) =>
  Math.round(((Number(pricePerHour) || 0) * priceUnit(unitMinutes)) / 60 * 100) / 100;
/** Stored hourly price from a price entered for one display unit. */
export const hourlyFromUnit = (price: number, unitMinutes: number) =>
  Math.round(((Number(price) || 0) * 60) / priceUnit(unitMinutes) * 100) / 100;
/** "€X/h" for hourly venues, "€X / 10 min" otherwise. */
export function unitPriceLabel(t: (k: any, p?: any) => string, pricePerHour: number, unitMinutes: unknown, from = false) {
  const n = priceUnit(unitMinutes);
  const price = eur(unitPrice(pricePerHour, n));
  if (n === 60) return t(from ? "tracks.fromPerHour" : "tracks.perHour", { price });
  return t(from ? "tracks.fromPerMinutes" : "tracks.perMinutes", { price, n });
}

/** Loads every row of a query in pages, because one response is capped at 1000 rows. */
export async function fetchAllRows<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>, size = 1000, maxPages = 10): Promise<T[]> {
  const all: T[] = [];
  for (let i = 0; i < maxPages; i++) {
    const { data, error } = await page(i * size, i * size + size - 1);
    const rows = (Array.isArray(data) ? data : []) as T[];
    if (error) break;
    all.push(...rows);
    if (rows.length < size) break;
  }
  return all;
}

/** Normalizes a venue's external booking link; only HTTP(S) URLs are allowed. */
export function externalBookingUrl(value: unknown): URL | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const trimmed = value.trim();
  if (/^[a-z][a-z\d+.-]*:/i.test(trimmed) && !/^https?:\/\//i.test(trimmed)) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : trimmed.startsWith("//") ? `https:${trimmed}` : `https://${trimmed}`);
    return (url.protocol === "https:" || url.protocol === "http:") && url.hostname ? url : null;
  } catch {
    return null;
  }
}

const LOCALES: Record<string, string> = { en: "en-GB", ru: "ru-RU", lv: "lv-LV" };
/** ISO weekday 1=Mon..7=Sun, localised short name. */
export function dayName(iso: number, lang: string) {
  const d = new Date(2024, 0, iso); // 2024-01-01 is Monday
  return new Intl.DateTimeFormat(LOCALES[lang] ?? "en-GB", { weekday: "short" }).format(d);
}
export function daysLabel(days: number[], lang: string) {
  const s = [...days].sort((a, b) => a - b);
  if (!s.length) return "";
  const contiguous = s.every((d, i) => i === 0 || d === s[i - 1] + 1);
  if (contiguous && s.length > 2) return `${dayName(s[0], lang)}–${dayName(s[s.length - 1], lang)}`;
  return s.map((d) => dayName(d, lang)).join(", ");
}
export function isoDay(date: string) { const d = new Date(`${date}T00:00:00`).getDay(); return d === 0 ? 7 : d; }

const mins = (t: string) => { const [h, m] = hhmm(t).split(":").map(Number); return h * 60 + (m || 0); };

/** Price from matching rules × hours, in 15-minute steps. Returns null if any part is uncovered. */
export function calcPrice(rules: PriceRule[], date: string, from: string, to: string): number | null {
  if (!date || !from || !to) return null;
  const day = isoDay(date);
  let total = 0;
  for (let m = mins(from); m < mins(to); m += 15) {
    const r = rules.find((r) => r.days.includes(day) && mins(r.start_time) <= m && mins(r.end_time) > m);
    if (!r) return null;
    total += Number(r.price_per_hour) / 4;
  }
  return Math.round(total * 100) / 100;
}

export const SLOT_COLORS: Record<string, string> = {
  open: "var(--success)",
  split_open: "oklch(0.78 0.15 75)",
  booked: "var(--muted-foreground)",
  confirmed: "var(--muted-foreground)",
  cancelled: "var(--border)",
};

export const VENUE_REQS = ["helmet", "tech_ok", "sound_limit", "driver_only", "studded_tyres", "rwd_only"] as const;

export function payLabel(t: (k: any) => string, status: string) {
  return status === "not_required" ? t("slot.free") : status === "paid" ? t("slot.paid") : status === "refunded" ? t("pay.refunded") : t("pay.pending");
}

/** Extracts a check-in code from a scanned URL (?c=) or raw text. */
export function codeFromScan(text: string): string {
  try { const c = new URL(text.trim()).searchParams.get("c"); if (c) return c.toUpperCase(); } catch {}
  return text.trim().toUpperCase();
}

export const SLOT_LENGTHS = [10, 15, 20, 30, 60] as const;
const toHHMM = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
export const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
/** Every date from..to inclusive as YYYY-MM-DD; empty when the range is invalid. */
export function dateRange(from: string, to: string): string[] {
  const a = Date.parse(`${from}T00:00:00Z`), b = Date.parse(`${to}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return [];
  const out: string[] = [];
  for (let x = a; x <= b; x += 86400000) out.push(new Date(x).toISOString().slice(0, 10));
  return out;
}

export interface PlannedSlot { date: string; start_time: string; end_time: string }
/**
 * Back-to-back slots of `length` minutes inside each price rule's hours, for every date whose
 * weekday the rule covers. Slots overlapping an existing non-cancelled slot are skipped.
 */
export function planSlots(rules: PriceRule[], from: string, to: string, length: number,
  existing: Pick<Slot, "date" | "start_time" | "end_time" | "status">[]): { rows: PlannedSlot[]; skipped: number; days: number } {
  const rows: PlannedSlot[] = [];
  const days = new Set<string>();
  let skipped = 0;
  if (!(length >= 1)) return { rows, skipped, days: 0 };
  const taken = new Map<string, [number, number][]>();
  for (const s of existing) {
    if (s.status === "cancelled") continue;
    const list = taken.get(s.date) ?? [];
    list.push([mins(s.start_time), mins(s.end_time)]);
    taken.set(s.date, list);
  }
  for (const date of dateRange(from, to)) {
    const day = isoDay(date);
    const busy = taken.get(date) ?? [];
    for (const r of rules) {
      if (!r.days.includes(day)) continue;
      const end = mins(r.end_time);
      for (let m = mins(r.start_time); m + length <= end; m += length) {
        if (busy.some(([a, b]) => a < m + length && b > m)) { skipped++; continue; }
        busy.push([m, m + length]);
        rows.push({ date, start_time: toHHMM(m), end_time: toHHMM(m + length) });
        days.add(date);
      }
    }
  }
  return { rows, skipped, days: days.size };
}

/** Price of one slot of `length` minutes from the first price rule that applies in the range. */
export function slotPriceFromRules(rules: PriceRule[], from: string, to: string, length: number): number | null {
  for (const date of dateRange(from, to)) {
    const day = isoDay(date);
    const r = rules.find((x) => x.days.includes(day));
    if (!r) continue;
    const s = mins(r.start_time);
    const p = calcPrice(rules, date, toHHMM(s), toHHMM(s + 15));
    return p == null ? null : Math.round((p * length) / 15 * 100) / 100;
  }
  return null;
}
