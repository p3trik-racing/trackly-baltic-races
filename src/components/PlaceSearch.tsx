import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useLang, countryName } from "@/i18n";
import { addressSearchQueries, isShortMapLink, parseMapInput, type MapCoordinates } from "@/lib/map-input";
import { resolveMapShortLink } from "@/lib/map-links.functions";

const COUNTRY_BY_CODE: Record<string, string> = { LV: "Latvia", EE: "Estonia", LT: "Lithuania" };
interface Place { name: string; street: string; city: string; country: string; countrycode: string; lat: number; lng: number }
export interface PickedPlace { label: string; city: string; country?: string; lat: number; lng: number }

async function photon(query: string, signal: AbortSignal): Promise<Place[]> {
  const res = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&limit=5&lang=en&bbox=20.9,53.8,28.3,59.8`, { signal });
  if (!res.ok) return [];
  const json = await res.json();
  return (json.features ?? []).map((f: any) => ({
    name: f.properties?.name ?? [f.properties?.street, f.properties?.housenumber].filter(Boolean).join(" "),
    street: [f.properties?.street, f.properties?.housenumber].filter(Boolean).join(" "),
    city: f.properties?.city ?? f.properties?.town ?? f.properties?.village ?? f.properties?.county ?? "",
    country: f.properties?.country ?? "",
    countrycode: (f.properties?.countrycode ?? "").toUpperCase(),
    lat: f.geometry?.coordinates?.[1], lng: f.geometry?.coordinates?.[0],
  })).filter((p: Place) => typeof p.lat === "number" && typeof p.lng === "number");
}

/** Photon address search (Baltics bbox), debounced 400 ms, min 3 chars — same as the post-event form. */
export function PlaceSearch({ initial, onPick, onText }: { initial?: string; onPick: (p: PickedPlace) => void; onText?: (v: string) => void }) {
  const { t } = useLang();
  const resolveShortLink = useServerFn(resolveMapShortLink);
  const [q, setQ] = useState(initial ?? "");
  const [results, setResults] = useState<Place[]>([]);
  const [show, setShow] = useState(false);
  const [searching, setSearching] = useState(false);
  const picked = useRef(initial ?? "");

  useEffect(() => {
    const s = q.trim();
    setSearching(false);
    if (s.length < 3 || s === picked.current) { setResults([]); return; }

    const direct = parseMapInput(s);
    if (direct && !isShortMapLink(s)) {
      selectCoordinates(direct, `${direct.lat}, ${direct.lng}`);
      return;
    }

    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      setSearching(true);
      setResults([]);
      try {
        if (isShortMapLink(s)) {
          const place = await resolveShortLink({ data: { url: s } });
          if (!ctrl.signal.aborted && place) selectCoordinates(place, `${place.lat}, ${place.lng}`);
          return;
        }
        for (const query of addressSearchQueries(s)) {
          const places = await photon(query, ctrl.signal);
          if (ctrl.signal.aborted) return;
          if (places.length) { setResults(places); break; }
        }
      } catch { /* aborted or unavailable */ }
      finally { if (!ctrl.signal.aborted) setSearching(false); }
    }, 400);
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [q]);

  function selectCoordinates(p: MapCoordinates, fallbackLabel: string) {
    const label = p.label ?? fallbackLabel;
    picked.current = label;
    setQ(label); setShow(false); setResults([]);
    onPick({ label, city: "", lat: p.lat, lng: p.lng });
  }

  function pick(p: Place) {
    const label = p.name || p.street;
    picked.current = label;
    setQ(label); setShow(false); setResults([]);
    onPick({ label, city: p.city, country: COUNTRY_BY_CODE[p.countrycode], lat: p.lat, lng: p.lng });
  }

  return (
    <div className="relative">
      <input className="input-field" placeholder={t("organiser.post.mapPlaceholder")} value={q}
        onChange={(e) => { setQ(e.target.value); onText?.(e.target.value); setShow(true); }}
        onFocus={() => setShow(true)} onBlur={() => setTimeout(() => setShow(false), 200)} />
      {show && q.trim().length >= 3 && (results.length > 0 || !searching) && (
        <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-card border border-border rounded-xl shadow-lg overflow-hidden">
          {results.length === 0 ? <p className="px-3 py-2 text-xs text-muted-foreground">{t("organiser.post.noResults")}</p> : results.map((p, i) => (
            <button key={i} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(p)} className="block w-full text-left px-3 py-2 border-b border-border last:border-0">
              <p className="text-sm font-medium truncate">{p.name}</p>
              <p className="text-xs text-muted-foreground truncate">{[p.street, p.city, countryName(t, COUNTRY_BY_CODE[p.countrycode] ?? p.country)].filter(Boolean).join(", ")}</p>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
