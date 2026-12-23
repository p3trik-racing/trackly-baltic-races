import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ChevronDown, Globe, Mail, MapPin, Phone } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useLang, countryName } from "@/i18n";
import { formatDate, ucFirst } from "@/lib/format";
import { eventCover } from "@/lib/event-cover";
import { SlotCalendar } from "@/components/SlotCalendar";
import { SplitProgress } from "@/components/SplitProgress";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { daysLabel, eur, externalBookingUrl, fetchAllRows, hhmm, perSpot, unitPriceLabel, type PriceRule, type Slot } from "@/lib/tracks";

export const Route = createFileRoute("/_app/tracks_/$slug")({
  head: () => ({ meta: [
    { title: "Track — Trackly" },
    { name: "description", content: "Track info, hourly prices and open slots — book the whole track or split it with other drivers." },
    { property: "og:title", content: "Track — Trackly" },
    { property: "og:description", content: "Track info, hourly prices and open slots — book the whole track or split it with other drivers." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: VenuePage,
});

function VenuePage() {
  const { slug } = Route.useParams();
  const { t, lang } = useLang();
  const navigate = useNavigate();
  const [v, setV] = useState<any | null | undefined>(undefined);
  const [rules, setRules] = useState<PriceRule[]>([]);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [slotsLoaded, setSlotsLoaded] = useState(false);
  const [taken, setTaken] = useState<Record<string, number>>({});
  const [day, setDay] = useState<string | null>(null);
  const [openSlot, setOpenSlot] = useState<string | null>(null);
  const [openHour, setOpenHour] = useState<string | null>(null);
  const [galleryImage, setGalleryImage] = useState<string | null>(null);

  useEffect(() => {
    setSlotsLoaded(false);
    (async () => {
      const { data } = await supabase.from("venues").select("*").eq("slug", slug).maybeSingle();
      setV(data);
      if (!data) return;
      const today = new Date().toISOString().slice(0, 10);
      const [{ data: r }, list] = await Promise.all([
        supabase.from("venue_price_rules").select("*").eq("venue_id", data.id).order("start_time"),
        fetchAllRows<Slot>((from, to) => supabase.from("venue_slots").select("*").eq("venue_id", data.id).gte("date", today).neq("status", "cancelled").order("date").order("start_time").order("id").range(from, to)),
      ]);
      setRules((r as any) ?? []);
      setSlots(list);
      setSlotsLoaded(true);
      const first = list.find((x) => x.status === "open" || x.status === "split_open");
      if (first) setDay(first.date);
      const splits = list.filter((x) => x.status === "split_open");
      const counts = await Promise.all(splits.map((x) => supabase.rpc("slot_spots_taken", { _slot_id: x.id })));
      setTaken(Object.fromEntries(splits.map((x, i) => [x.id, Number(counts[i].data ?? 0)])));
    })();
  }, [slug]);

  const daySlots = useMemo(() => slots.filter((s) => s.date === day), [slots, day]);

  if (v === undefined) return <main className="container-app py-10 text-muted-foreground">{t("common.loading")}</main>;
  if (!v) return <main className="container-app py-10 text-muted-foreground">{t("tracks.notFound")}</main>;

  const go = (id: string, action?: "whole" | "split" | "join") => navigate({ to: "/track-slot/$id", params: { id }, search: action ? { action } : {} });
  const gallery = ((v.gallery_urls ?? []) as unknown[]).filter((url): url is string => typeof url === "string" && !!url);
  const bookingUrl = externalBookingUrl(v.booking_url);
  const booking = bookingUrl ? { href: bookingUrl.href, host: bookingUrl.hostname.replace(/^www\./, "") } : null;
  const hideAvailability = Boolean(booking || v.coming_soon);
  const allowSplit = v.allow_split !== false;
  const bookable = (s: Slot) => s.status === "open" || (s.status === "split_open" && allowSplit);
  const phone = typeof v.phone === "string" ? v.phone.replace(/\s+/g, "") : "";
  const wholeHref = v.whole_track_contact ? (phone ? `tel:${phone}` : v.email ? `mailto:${v.email}` : null) : null;
  const byHour: [string, Slot[]][] = [];
  for (const s of daySlots) {
    const h = hhmm(s.start_time).slice(0, 2);
    const group = byHour.find(([x]) => x === h);
    if (group) group[1].push(s); else byHour.push([h, [s]]);
  }
  const flat = byHour.every(([, list]) => list.length <= 1);

  return (
    <main className="container-app py-6 space-y-5">
      <Link to="/tracks" className="inline-flex items-center gap-2 text-muted-foreground"><ArrowLeft size={18} /> {t("common.back")}</Link>
      <img src={eventCover("track_days", v.cover_image_url)} alt={v.name} fetchPriority="high" width={1200} height={675} className="w-full rounded-2xl object-cover max-h-[300px]" />
      {gallery.length > 0 && (
        <div className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-1">
          {gallery.map((url: string, i: number) => (
            <button key={url} type="button" onClick={() => setGalleryImage(url)} className="shrink-0 snap-start rounded-xl focus-visible:outline-2 focus-visible:outline-accent">
              <img src={url} alt={`${v.name} ${i + 1}`} loading="lazy" width={640} height={360} className="h-36 w-56 rounded-xl object-cover" />
            </button>
          ))}
        </div>
      )}
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-[22px] font-semibold">{v.name}</h1>
          {v.coming_soon && <span className="rounded-full bg-accent px-2.5 py-1 text-[11px] font-medium text-accent-foreground">{t("tracks.comingSoon")}</span>}
        </div>
        <p className="text-sm text-muted-foreground">{[v.location_name, v.city, countryName(t, v.country)].filter(Boolean).join(" · ")}</p>
      </div>
      {v.description && <p className="text-sm whitespace-pre-wrap">{v.description}</p>}
      {v.track_info && (
        <section className="space-y-1"><h2 className="text-base font-semibold">{t("tracks.trackInfo")}</h2><p className="text-sm whitespace-pre-wrap text-muted-foreground">{v.track_info}</p></section>
      )}
      {v.requirements?.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {v.requirements.map((r: string) => <span key={r} className="rounded-full border border-border px-3 py-1.5 text-xs">{t(`req.${r}` as any) === `req.${r}` ? r : t(`req.${r}` as any)}</span>)}
        </div>
      )}
      {v.location_lat != null && v.location_lng != null && (
        <iframe title={v.name} className="w-full h-48 rounded-2xl border border-border"
          src={`https://www.openstreetmap.org/export/embed.html?bbox=${v.location_lng - 0.02},${v.location_lat - 0.01},${Number(v.location_lng) + 0.02},${Number(v.location_lat) + 0.01}&layer=mapnik&marker=${v.location_lat},${v.location_lng}`} />
      )}
      <div className="flex flex-wrap gap-3 text-sm">
        {v.location_lat != null && <a className="inline-flex items-center gap-1 text-accent" target="_blank" rel="noopener noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${v.location_lat},${v.location_lng}`}><MapPin size={14} />{t("tracks.directions")}</a>}
        {v.phone && <a className="inline-flex items-center gap-1 text-accent" href={`tel:${v.phone}`}><Phone size={14} />{v.phone}</a>}
        {v.email && <a className="inline-flex items-center gap-1 text-accent" href={`mailto:${v.email}`}><Mail size={14} />{v.email}</a>}
        {v.website && <a className="inline-flex items-center gap-1 text-accent" target="_blank" rel="noopener noreferrer" href={v.website}><Globe size={14} />{t("tracks.website")}</a>}
      </div>
      {booking && (
        <div className="space-y-2">
          <a href={booking.href} target="_blank" rel="noopener noreferrer" className="flex h-12 w-full items-center justify-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground">
            {t("tracks.bookOn", { host: booking.host })}
          </a>
          <p className="text-xs text-muted-foreground">{t("tracks.externalBooking")}</p>
        </div>
      )}
      {v.coming_soon && !booking && <p className="text-sm text-muted-foreground">{t("tracks.openingSoon")}</p>}

      {v.price_note && (
        <section className="bg-card border border-border rounded-2xl p-4 space-y-1.5">
          <h2 className="text-base font-semibold">{t("tracks.prices")}</h2>
          <p className="text-sm whitespace-pre-wrap text-muted-foreground">{v.price_note}</p>
        </section>
      )}
      {rules.length > 0 && (
        <section className="bg-card border border-border rounded-2xl p-4 space-y-1.5">
          <h2 className="text-base font-semibold">{t("tracks.prices")}</h2>
          {rules.map((r, i) => (
            <p key={r.id ?? i} className="text-sm flex justify-between gap-2">
              <span>{daysLabel(r.days, lang)} {hhmm(r.start_time)}–{hhmm(r.end_time)}{r.label ? <span className="text-muted-foreground"> · {r.label}</span> : null}</span>
              <span className="font-medium whitespace-nowrap">{unitPriceLabel(t, r.price_per_hour, v.price_unit_minutes)}</span>
            </p>
          ))}
        </section>
      )}

      {!hideAvailability && slotsLoaded && slots.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-base font-semibold">{t("tracks.availability")}</h2>
          {wholeHref && (
            <div className="space-y-1.5">
              <a href={wholeHref} className="flex h-12 w-full items-center justify-center rounded-xl border border-border text-sm font-semibold">{t("tracks.bookWholeTrack")}</a>
              <p className="text-xs text-muted-foreground">{t("tracks.wholeTrackHint")}</p>
            </div>
          )}
          <SlotCalendar slots={slots} selected={day} onSelect={(d) => { setDay(d); setOpenSlot(null); setOpenHour(null); }} />
          {day && (
            <div className="space-y-2">
              <p className="text-sm font-medium">{ucFirst(formatDate(day, lang, "weekday"))}</p>
              {daySlots.length === 0 ? <p className="text-sm text-muted-foreground">{t("tracks.noSlotsDay")}</p> : (
                <div className="space-y-2">
                  {byHour.map(([h, list]) => {
                    const free = list.filter(bookable).length;
                    const isOpen = openHour === h && free > 0;
                    const sel = !isOpen ? undefined : flat ? list[0] : list.find((x) => x.id === openSlot && bookable(x));
                    return (
                      <div key={h} className="space-y-2">
                        <button type="button" disabled={!free} aria-expanded={isOpen} onClick={() => { setOpenHour(isOpen ? null : h); setOpenSlot(null); }}
                          className="flex h-12 w-full items-center justify-between rounded-xl border border-border bg-card px-4 text-left disabled:opacity-40">
                          <span className="font-medium">{h}:00</span>
                          <span className="flex items-center gap-2 text-sm text-muted-foreground">
                            {free}
                            <ChevronDown size={16} aria-hidden className={`transition-transform ${isOpen ? "rotate-180" : ""}`} />
                          </span>
                        </button>
                        {isOpen && !flat && (
                          <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                            {list.map((x) => {
                              const on = sel?.id === x.id;
                              return (
                                <button key={x.id} type="button" disabled={!bookable(x)} aria-pressed={on} onClick={() => setOpenSlot(on ? null : x.id)}
                                  className={`h-10 rounded-xl border text-sm font-medium disabled:opacity-40 ${on ? "border-accent bg-accent text-accent-foreground" : "border-border bg-card"}`}>
                                  {hhmm(x.start_time)}
                                </button>
                              );
                            })}
                          </div>
                        )}
                        {sel && <SlotPanel s={sel} taken={taken[sel.id] ?? 0} allowSplit={allowSplit} onOpen={(a) => go(sel.id, a)} />}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>
      )}
      <Dialog open={!!galleryImage} onOpenChange={(open) => { if (!open) setGalleryImage(null); }}>
        <DialogContent className="max-w-5xl p-3 sm:rounded-2xl">
          <DialogTitle className="sr-only">{v.name}</DialogTitle>
          {galleryImage && <img src={galleryImage} alt={v.name} className="max-h-[85dvh] w-full rounded-xl object-contain" />}
        </DialogContent>
      </Dialog>
    </main>
  );
}

function SlotPanel({ s, taken, allowSplit, onOpen }: { s: Slot; taken: number; allowSplit: boolean; onOpen: (a: "whole" | "split" | "join") => void }) {
  const { t } = useLang();
  const btn = "flex-1 h-11 rounded-xl text-sm font-medium";
  const primary = { backgroundColor: "var(--accent)", color: "var(--accent-foreground)" };
  return (
    <div className="bg-card border border-border rounded-2xl p-3 space-y-2">
      <div className="flex justify-between gap-2">
        <span>
          <span className="font-medium">{hhmm(s.start_time)}–{hhmm(s.end_time)}</span>
          {s.max_cars > 1 && <span className="block text-xs text-muted-foreground">{t("slot.carsRange", { min: s.min_cars, max: s.max_cars })}</span>}
        </span>
        <span className="font-medium">{eur(s.price_total)}</span>
      </div>
      {s.status === "open" && (
        <div className="flex gap-2">
          <button type="button" className={btn} style={primary} onClick={() => onOpen("whole")}>{t("slot.book")}</button>
          {allowSplit && s.max_cars > 1 && <button type="button" className={`${btn} border border-border`} onClick={() => onOpen("split")}>{t("slot.split")}</button>}
        </div>
      )}
      {s.status === "split_open" && (
        <>
          <SplitProgress s={s} taken={taken} />
          <button type="button" className={`${btn} w-full`} style={primary} onClick={() => onOpen("join")}>{t("slot.join")}</button>
        </>
      )}
    </div>
  );
}
