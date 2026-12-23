import { createFileRoute, Link, ClientOnly } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, Plus, Trash2, Upload, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { useLang, countryName } from "@/i18n";
import { useOrganiserGuard } from "@/lib/roles";
import { PayoutsCard, useConnectStatus } from "@/components/PayoutsCard";
import { COUNTRIES } from "@/lib/countries";
import { formatDate } from "@/lib/format";
import { ImageCropModal } from "@/components/ImageCropModal";
import { PlaceSearch } from "@/components/PlaceSearch";
import { SlotCalendar } from "@/components/SlotCalendar";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { addDays, calcPrice, dateRange, dayName, planSlots, slotPriceFromRules, SLOT_LENGTHS, eur, externalBookingUrl, fetchAllRows, hhmm, hourlyFromUnit, PRICE_UNITS, priceUnit, unitPrice, payLabel, VENUE_REQS, type PriceRule, type Slot } from "@/lib/tracks";

const LocationPickerMap = lazy(() => import("@/components/LocationPickerMap"));

export const Route = createFileRoute("/_app/organiser_/tracks")({
  head: () => ({ meta: [
    { title: "My tracks — Trackly" },
    { name: "description", content: "Manage your track, hourly prices and bookable slots." },
    { property: "og:title", content: "My tracks — Trackly" },
    { property: "og:description", content: "Manage your track, hourly prices and bookable slots." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: MyTracks,
});

const primary = { backgroundColor: "var(--accent)", color: "var(--accent-foreground)" };

function MyTracks() {
  const { user } = useAuth();
  const { t } = useLang();
  const { isAdmin } = useOrganiserGuard(t("organiser.notAllowed"));
  const [venues, setVenues] = useState<any[]>([]);
  const [editing, setEditing] = useState<any | null>(null);
  const [managing, setManaging] = useState<any | null>(null);
  const connect = useConnectStatus();

  const load = () => {
    if (!user) return;
    let q = supabase.from("venues").select("*").order("created_at", { ascending: false });
    if (!isAdmin) q = q.eq("owner_id", user.id);
    q.then(({ data }) => setVenues(data ?? []));
  };
  useEffect(load, [user, isAdmin]);

  if (editing) return <VenueEditor venue={editing} onDone={() => { setEditing(null); load(); }} />;
  if (managing) return <SlotsManager venue={managing} onBack={() => setManaging(null)} />;

  return (
    <main className="container-app py-6 space-y-4">
      <Link to="/organiser" className="inline-flex items-center gap-2 text-muted-foreground"><ArrowLeft size={18} /> {t("common.back")}</Link>
      <div className="flex items-center justify-between">
        <h1 className="text-[22px] font-semibold">{t("mytracks.title")}</h1>
        <button onClick={() => setEditing({})} className="inline-flex items-center gap-1 px-3 h-10 rounded-xl text-sm font-medium" style={primary}><Plus size={16} /> {t("mytracks.add")}</button>
      </div>
      <PayoutsCard status={connect} />
      {venues.length === 0 ? <p className="bg-card border border-border rounded-2xl p-8 text-center text-sm text-muted-foreground">{t("mytracks.empty")}</p> : venues.map((v) => (
        <div key={v.id} className="bg-card border border-border rounded-2xl overflow-hidden">
          <div className="p-3 flex justify-between gap-2">
            <div className="min-w-0">
              <p className="font-medium truncate">{v.name}</p>
              <p className="text-xs text-muted-foreground">{[v.city, countryName(t, v.country)].filter(Boolean).join(" · ")}</p>
            </div>
            <span className="text-[11px] px-2 py-0.5 h-fit rounded-full bg-input">{v.status === "live" ? t("organiser.status.live") : t("organiser.status.draft")}</span>
          </div>
          <div className="grid grid-cols-3 border-t border-border text-xs">
            <button onClick={() => setManaging(v)} className="py-3 border-r border-border">{t("mytracks.slots")}</button>
            <button onClick={() => setEditing(v)} className="py-3 border-r border-border">{t("common.edit")}</button>
            <Link to="/tracks/$slug" params={{ slug: v.slug }} className="py-3 text-center">{t("mytracks.view")}</Link>
          </div>
        </div>
      ))}
    </main>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><label className="text-xs text-muted-foreground">{label}</label><div className="mt-1">{children}</div></div>;
}

async function galleryJpeg(file: File): Promise<File> {
  const src = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Invalid image"));
      img.src = src;
    });
    if (!image.naturalWidth || !image.naturalHeight) throw new Error("Invalid image");
    const scale = Math.min(1, 1920 / image.naturalWidth);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Image resize failed");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => b ? resolve(b) : reject(new Error("Image resize failed")), "image/jpeg", 0.85));
    return new File([blob], "gallery.jpg", { type: "image/jpeg" });
  } finally {
    URL.revokeObjectURL(src);
  }
}

function VenueEditor({ venue, onDone }: { venue: any; onDone: () => void }) {
  const { user } = useAuth();
  const { t, lang } = useLang();
  const [f, setF] = useState({
    name: venue.name ?? "", country: venue.country ?? "Latvia", city: venue.city ?? "", location_name: venue.location_name ?? "",
    location_lat: venue.location_lat ?? null as number | null, location_lng: venue.location_lng ?? null as number | null,
    description: venue.description ?? "", track_info: venue.track_info ?? "", website: venue.website ?? "", phone: venue.phone ?? "",
    email: venue.email ?? "", requirements: (venue.requirements ?? []) as string[], status: venue.status ?? "draft",
    booking_url: venue.booking_url ?? "", price_note: venue.price_note ?? "", coming_soon: venue.coming_soon ?? false,
    price_unit_minutes: priceUnit(venue.price_unit_minutes),
    allow_split: venue.allow_split ?? true, whole_track_contact: venue.whole_track_contact ?? false,
  });
  const [rules, setRules] = useState<PriceRule[]>([]);
  const [gallery, setGallery] = useState<string[]>((venue.gallery_urls ?? []) as string[]);
  const [galleryFiles, setGalleryFiles] = useState<{ file: File; preview: string }[]>([]);
  const [cover, setCover] = useState<string | null>(venue.cover_image_url ?? null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [cropSrc, setCropSrc] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f, v: any) => setF((p) => ({ ...p, [k]: v }));
  const [delOpen, setDelOpen] = useState(false);
  const [delBusy, setDelBusy] = useState(false);
  const [delBlocked, setDelBlocked] = useState(false);

  /** True when any booking, cancelled ones included, exists on this track's slots; null on failure. */
  async function hasBookings(): Promise<boolean | null> {
    const { count, error } = await supabase.from("slot_bookings").select("id, venue_slots!inner(venue_id)", { count: "exact", head: true }).eq("venue_slots.venue_id", venue.id);
    if (error || count == null) { toast.error(error?.message ?? t("mytracks.deleteFailed")); return null; }
    return count > 0;
  }

  async function askDelete() {
    if (delBusy) return;
    setDelBusy(true);
    try {
      const has = await hasBookings();
      if (has === null) return;
      if (has) setDelBlocked(true); else setDelOpen(true);
    } finally { setDelBusy(false); }
  }

  async function deleteTrack() {
    if (delBusy) return;
    setDelBusy(true);
    try {
      const has = await hasBookings();
      if (has === null) return;
      if (has) { setDelOpen(false); setDelBlocked(true); return; }
      const slotsDel = await supabase.from("venue_slots").delete().eq("venue_id", venue.id);
      if (slotsDel.error) return toast.error(slotsDel.error.message);
      const rulesDel = await supabase.from("venue_price_rules").delete().eq("venue_id", venue.id);
      if (rulesDel.error) return toast.error(rulesDel.error.message);
      const { data, error } = await supabase.from("venues").delete().eq("id", venue.id).select("id");
      if (error || !data?.length) return toast.error(error?.message ?? t("mytracks.deleteFailed"));
      setDelOpen(false);
      toast.success(t("mytracks.deleted"));
      onDone();
    } finally { setDelBusy(false); }
  }

  useEffect(() => {
    if (!venue.id) { setRules([{ days: [1, 2, 3, 4, 5], start_time: "09:00", end_time: "20:00", price_per_hour: 200, label: null }]); return; }
    supabase.from("venue_price_rules").select("*").eq("venue_id", venue.id).order("start_time").then(({ data }) => setRules((data as any) ?? []));
  }, [venue.id]);

  function pickCover() {
    const input = document.createElement("input");
    input.type = "file"; input.accept = "image/*";
    input.onchange = () => { const file = input.files?.[0]; if (file) setCropSrc(URL.createObjectURL(file)); };
    input.click();
  }

  function pickGallery() {
    const input = document.createElement("input");
    input.type = "file"; input.accept = "image/*"; input.multiple = true;
    input.onchange = () => {
      const remaining = Math.max(0, 8 - gallery.length - galleryFiles.length);
      const files = Array.from(input.files ?? []).slice(0, remaining).map((file) => ({ file, preview: URL.createObjectURL(file) }));
      setGalleryFiles((items) => [...items, ...files]);
    };
    input.click();
  }

  function changeBookingUrl(value: string) {
    set("booking_url", value);
    if (!venue.id && value.trim()) setRules((rs) => {
      const r = rs[0];
      return rs.length === 1 && r && r.days.join(",") === "1,2,3,4,5" && r.start_time === "09:00" && r.end_time === "20:00" && r.price_per_hour === 200 ? [] : rs;
    });
  }

  async function save() {
    if (!user || !f.name.trim()) return toast.error(t("organiser.post.required"));
    if (f.status === "live" && (f.location_lat == null || f.location_lng == null)) return toast.error(t("organiser.post.pinRequired"));
    const bookingUrl = externalBookingUrl(f.booking_url);
    if (f.booking_url.trim() && !bookingUrl) return toast.error(t("mytracks.bookingUrlInvalid"));
    setBusy(true);
    let coverUrl = cover;
    if (coverFile) {
      const path = `${user.id}/venue-${Date.now()}.jpg`;
      const { error } = await supabase.storage.from("event-covers").upload(path, coverFile);
      if (!error) coverUrl = supabase.storage.from("event-covers").getPublicUrl(path).data.publicUrl;
    }
    const galleryUrls = [...gallery];
    for (let i = 0; i < galleryFiles.length; i++) {
      const item = galleryFiles[i];
      if (!item) continue;
      try {
        const file = await galleryJpeg(item.file);
        const path = `${user.id}/venue-gallery-${Date.now()}-${i}.jpg`;
        const { error } = await supabase.storage.from("event-covers").upload(path, file, { contentType: "image/jpeg" });
        if (error) { setBusy(false); return toast.error(error.message); }
        galleryUrls.push(supabase.storage.from("event-covers").getPublicUrl(path).data.publicUrl);
      } catch {
        setBusy(false);
        return toast.error(t("mytracks.photoUploadFailed"));
      }
    }
    const payload = {
      ...f, name: f.name.trim(), cover_image_url: coverUrl, gallery_urls: galleryUrls,
      location_lat: f.location_lat, location_lng: f.location_lng,
      city: f.city || null, location_name: f.location_name || null, description: f.description || null, track_info: f.track_info || null,
      website: f.website || null, phone: f.phone || null, email: f.email || null,
      booking_url: bookingUrl?.href ?? null, price_note: f.price_note.trim() || null,
    };
    const res = venue.id
      ? await supabase.from("venues").update(payload).eq("id", venue.id).select("id").single()
      : await supabase.from("venues").insert({ ...payload, owner_id: user.id, slug: `${f.name.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${Math.random().toString(36).slice(2, 6)}` }).select("id").single();
    if (res.error) { setBusy(false); return toast.error(res.error.message); }
    const vid = res.data.id;
    await supabase.from("venue_price_rules").delete().eq("venue_id", vid);
    const valid = rules.filter((r) => r.days.length && r.start_time && r.end_time && r.start_time < r.end_time);
    if (valid.length) {
      const { error } = await supabase.from("venue_price_rules").insert(valid.map((r) => ({ venue_id: vid, days: r.days, start_time: r.start_time, end_time: r.end_time, price_per_hour: Number(r.price_per_hour) || 0, label: r.label || null })));
      if (error) toast.error(error.message);
    }
    setBusy(false);
    toast.success(t("mytracks.saved"));
    onDone();
  }

  const updRule = (i: number, patch: Partial<PriceRule>) => setRules((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  return (
    <main className="container-app py-6 space-y-4 pb-32">
      <button onClick={onDone} className="inline-flex items-center gap-2 text-muted-foreground"><ArrowLeft size={18} /> {t("common.back")}</button>
      <h1 className="text-[22px] font-semibold">{venue.id ? t("mytracks.edit") : t("mytracks.add")}</h1>
      <Field label={t("mytracks.name")}><input className="input-field" value={f.name} onChange={(e) => set("name", e.target.value)} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("organiser.post.country")}>
          <select className="input-field" value={f.country} onChange={(e) => set("country", e.target.value)}>
            {COUNTRIES.map((c) => <option key={c.value} value={c.value}>{countryName(t, c.value)}</option>)}
          </select>
        </Field>
        <Field label={t("organiser.post.city")}><input className="input-field" value={f.city} onChange={(e) => set("city", e.target.value)} /></Field>
      </div>
      <div className="space-y-2">
        <label className="text-xs text-muted-foreground">{t("organiser.post.mapLocation")}</label>
        <PlaceSearch initial={f.location_name} onText={(v) => set("location_name", v)}
          onPick={(p) => setF((x) => ({ ...x, location_name: p.label, city: p.city || x.city, country: p.country ?? x.country, location_lat: p.lat, location_lng: p.lng }))} />
        <p className="text-xs text-muted-foreground">{t("mytracks.locationPasteHint")}</p>
        <ClientOnly fallback={<div className="h-56 rounded-xl border border-border" />}>
          <Suspense fallback={<div className="h-56 rounded-xl border border-border" />}>
            <LocationPickerMap lat={f.location_lat} lng={f.location_lng} onChange={(lat, lng) => setF((x) => ({ ...x, location_lat: lat, location_lng: lng }))} />
          </Suspense>
        </ClientOnly>
      </div>
      <Field label={t("organiser.post.description")}><textarea className="input-field py-3" style={{ height: "auto" }} rows={3} value={f.description} onChange={(e) => set("description", e.target.value)} /></Field>
      <Field label={t("tracks.trackInfo")}><textarea className="input-field py-3" style={{ height: "auto" }} rows={3} placeholder={t("mytracks.trackInfoPh")} value={f.track_info} onChange={(e) => set("track_info", e.target.value)} /></Field>
      <Field label={t("mytracks.priceNote")}><textarea className="input-field py-3" style={{ height: "auto" }} rows={3} value={f.price_note} onChange={(e) => set("price_note", e.target.value)} /></Field>
      <div className="grid grid-cols-1 gap-3">
        <Field label={t("auth.signup.phone")}><input className="input-field" value={f.phone} onChange={(e) => set("phone", e.target.value)} /></Field>
      </div>
      <Field label={t("mytracks.bookingEmails")}><input className="input-field" type="email" value={f.email} onChange={(e) => set("email", e.target.value)} /></Field>
      <p className="text-xs text-muted-foreground -mt-2">{t("mytracks.bookingEmailsHint")}</p>
      <Field label={t("tracks.website")}><input className="input-field" value={f.website} onChange={(e) => set("website", e.target.value)} placeholder="https://" /></Field>
      <div>
        <Field label={t("mytracks.bookingUrl")}><input className="input-field" type="url" value={f.booking_url} onChange={(e) => changeBookingUrl(e.target.value)} placeholder="https://" /></Field>
        <p className="mt-1 text-xs text-muted-foreground">{t("mytracks.bookingUrlHint")}</p>
      </div>
      <button type="button" role="switch" aria-checked={f.coming_soon} onClick={() => set("coming_soon", !f.coming_soon)} className="flex w-full items-center justify-between rounded-xl border border-border bg-card p-3 text-left">
        <span className="text-sm">{t("tracks.comingSoon")}</span>
        <span className={`relative h-6 w-11 rounded-full transition-colors ${f.coming_soon ? "bg-accent" : "bg-input"}`}>
          <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-background transition-transform ${f.coming_soon ? "translate-x-[22px]" : "translate-x-0.5"}`} />
        </span>
      </button>
      <div>
        <p className="text-xs text-muted-foreground mb-2">{t("organiser.post.requirements")}</p>
        <div className="flex flex-wrap gap-2">
          {VENUE_REQS.map((k) => {
            const on = f.requirements.includes(k);
            return <button key={k} type="button" onClick={() => set("requirements", on ? f.requirements.filter((x) => x !== k) : [...f.requirements, k])}
              className={`rounded-full border px-3 py-2 text-xs ${on ? "border-accent bg-accent text-accent-foreground" : "border-border bg-card"}`}>{t(`req.${k}`)}</button>;
          })}
        </div>
      </div>
      <Field label={t("organiser.post.cover")}>
        <button type="button" onClick={pickCover} className="flex items-center gap-3 bg-card border border-border rounded-xl p-3 w-full text-left">
          {cover ? <img src={cover} alt="" className="w-16 h-16 rounded-lg object-cover" /> : <div className="w-16 h-16 rounded-lg flex items-center justify-center bg-input"><Upload size={20} className="text-muted-foreground" /></div>}
          <span className="text-sm text-muted-foreground">{cover ? t("organiser.post.replaceCover") : t("organiser.post.uploadCover")}</span>
        </button>
      </Field>
      <div className="space-y-2">
        <button type="button" onClick={pickGallery} disabled={gallery.length + galleryFiles.length >= 8} className="flex w-full items-center gap-3 rounded-xl border border-border bg-card p-3 text-left disabled:opacity-60">
          <Upload size={20} className="text-muted-foreground" />
          <span className="text-sm text-muted-foreground">{t("mytracks.morePhotos")} ({gallery.length + galleryFiles.length}/8)</span>
        </button>
        {(gallery.length > 0 || galleryFiles.length > 0) && (
          <div className="grid grid-cols-4 gap-2">
            {gallery.map((url, i) => (
              <div key={url} className="relative">
                <img src={url} alt="" loading="lazy" width={240} height={240} className="aspect-square w-full rounded-lg object-cover" />
                <button type="button" aria-label={t("mytracks.removePhoto")} onClick={() => setGallery((items) => items.filter((_, j) => j !== i))} className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-background/90"><X size={14} /></button>
              </div>
            ))}
            {galleryFiles.map((item, i) => (
              <div key={item.preview} className="relative">
                <img src={item.preview} alt="" width={240} height={240} className="aspect-square w-full rounded-lg object-cover" />
                <button type="button" aria-label={t("mytracks.removePhoto")} onClick={() => { URL.revokeObjectURL(item.preview); setGalleryFiles((items) => items.filter((_, j) => j !== i)); }} className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-background/90"><X size={14} /></button>
              </div>
            ))}
          </div>
        )}
      </div>

      <section className="space-y-2">
        <h2 className="text-base font-semibold">{t("tracks.prices")}</h2>
        <Field label={t("mytracks.priceUnit")}>
          <select className="input-field" value={f.price_unit_minutes} onChange={(e) => set("price_unit_minutes", priceUnit(e.target.value))}>
            {PRICE_UNITS.map((n) => <option key={n} value={n}>{n === 60 ? t("mytracks.unitHour") : t("mytracks.unitMinutes", { n })}</option>)}
          </select>
        </Field>
        {rules.map((r, i) => (
          <div key={i} className="bg-card border border-border rounded-2xl p-3 space-y-2">
            <div className="flex flex-wrap gap-1">
              {[1, 2, 3, 4, 5, 6, 7].map((d) => {
                const on = r.days.includes(d);
                return <button key={d} type="button" onClick={() => updRule(i, { days: on ? r.days.filter((x) => x !== d) : [...r.days, d].sort() })}
                  className={`h-8 px-2.5 rounded-full border text-xs ${on ? "border-accent bg-accent text-accent-foreground" : "border-border"}`}>{dayName(d, lang)}</button>;
              })}
            </div>
            <div className="grid grid-cols-3 gap-2">
              <input className="input-field" type="time" aria-label={t("mytracks.from")} value={hhmm(r.start_time)} onChange={(e) => updRule(i, { start_time: e.target.value })} />
              <input className="input-field" type="time" aria-label={t("mytracks.to")} value={hhmm(r.end_time)} onChange={(e) => updRule(i, { end_time: e.target.value })} />
              <input className="input-field" type="number" min={0} step="any" aria-label={f.price_unit_minutes === 60 ? t("mytracks.pricePerHour") : `${t("tracks.prices")} (${t("tracks.perMinutes", { price: "€", n: f.price_unit_minutes })})`} placeholder={f.price_unit_minutes === 60 ? "€/h" : `€ / ${f.price_unit_minutes} min`} value={unitPrice(r.price_per_hour, f.price_unit_minutes)} onChange={(e) => updRule(i, { price_per_hour: hourlyFromUnit(Number(e.target.value), f.price_unit_minutes) })} />
            </div>
            <div className="flex gap-2">
              <input className="input-field" placeholder={t("mytracks.ruleLabel")} value={r.label ?? ""} onChange={(e) => updRule(i, { label: e.target.value })} />
              <button type="button" aria-label={t("mytracks.removeRule")} onClick={() => setRules((rs) => rs.filter((_, j) => j !== i))} className="h-12 w-12 shrink-0 rounded-xl border border-border inline-flex items-center justify-center"><Trash2 size={16} /></button>
            </div>
          </div>
        ))}
        <button type="button" className="text-sm text-accent" onClick={() => setRules((rs) => [...rs, { days: [6, 7], start_time: "09:00", end_time: "20:00", price_per_hour: 250, label: null }])}>{t("mytracks.addRule")}</button>
      </section>

      <button type="button" role="switch" aria-checked={f.allow_split} onClick={() => set("allow_split", !f.allow_split)} className="flex w-full items-center justify-between gap-3 rounded-xl border border-border bg-card p-3 text-left">
        <span className="text-sm">{t("mytracks.allowSplit")}</span>
        <span className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${f.allow_split ? "bg-accent" : "bg-input"}`}>
          <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-background transition-transform ${f.allow_split ? "translate-x-[22px]" : "translate-x-0.5"}`} />
        </span>
      </button>
      <button type="button" role="switch" aria-checked={f.whole_track_contact} onClick={() => set("whole_track_contact", !f.whole_track_contact)} className="flex w-full items-center justify-between gap-3 rounded-xl border border-border bg-card p-3 text-left">
        <span className="text-sm">{t("mytracks.wholeTrackContact")}</span>
        <span className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${f.whole_track_contact ? "bg-accent" : "bg-input"}`}>
          <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-background transition-transform ${f.whole_track_contact ? "translate-x-[22px]" : "translate-x-0.5"}`} />
        </span>
      </button>
      <Field label={t("mytracks.status")}>
        <div className="flex gap-2">
          {(["draft", "live"] as const).map((s) => (
            <button key={s} type="button" onClick={() => set("status", s)} className="flex-1 h-10 rounded-xl border text-sm"
              style={f.status === s ? { ...primary, borderColor: "var(--accent)" } : { borderColor: "var(--border)" }}>{t(`organiser.status.${s}`)}</button>
          ))}
        </div>
      </Field>
      <button onClick={save} disabled={busy} className="w-full h-14 rounded-xl text-sm font-semibold" style={primary}>{busy ? t("common.saving") : t("common.save")}</button>
      {venue.id && (
        <div className="space-y-2 pt-4 text-center">
          <button type="button" onClick={askDelete} disabled={delBusy} className="text-sm text-destructive disabled:opacity-60">{t("mytracks.delete")}</button>
          {delBlocked && <p role="alert" className="text-xs text-destructive">{t("mytracks.deleteBlocked")}</p>}
          <AlertDialog open={delOpen} onOpenChange={(o) => { if (!delBusy) setDelOpen(o); }}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{t("mytracks.deleteTitle", { name: venue.name })}</AlertDialogTitle>
                <AlertDialogDescription>{t("mytracks.deleteBody")}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={delBusy}>{t("common.cancel")}</AlertDialogCancel>
                <AlertDialogAction disabled={delBusy} onClick={(e) => { e.preventDefault(); deleteTrack(); }} className="bg-destructive text-destructive-foreground hover:bg-destructive/90 disabled:opacity-60">{t("mytracks.delete")}</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      )}
      {cropSrc && <ImageCropModal imageSrc={cropSrc} aspectRatio={16 / 9}
        onConfirm={(blob) => { setCoverFile(new File([blob], "cover.jpg", { type: "image/jpeg" })); setCover(URL.createObjectURL(blob)); URL.revokeObjectURL(cropSrc); setCropSrc(null); }}
        onCancel={() => { URL.revokeObjectURL(cropSrc); setCropSrc(null); }} />}
    </main>
  );
}

function SlotsManager({ venue, onBack }: { venue: any; onBack: () => void }) {
  const { t, lang } = useLang();
  const [slots, setSlots] = useState<Slot[]>([]);
  const [rules, setRules] = useState<PriceRule[]>([]);
  const [day, setDay] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [editSlot, setEditSlot] = useState<Slot | null>(null);
  const [cancelBusy, setCancelBusy] = useState<Record<string, boolean>>({});
  const [bulk, setBulk] = useState(false);
  const [closing, setClosing] = useState(false);

  const load = async () => {
    const today = new Date().toISOString().slice(0, 10);
    const [s, { data: r }] = await Promise.all([
      fetchAllRows<Slot>((from, to) => supabase.from("venue_slots").select("*").eq("venue_id", venue.id).gte("date", today).order("date").order("start_time").order("id").range(from, to)),
      supabase.from("venue_price_rules").select("*").eq("venue_id", venue.id),
    ]);
    setSlots(s); setRules((r as any) ?? []);
  };
  useEffect(() => { load(); }, [venue.id]);

  async function cancelSlot(s: Slot) {
    if (cancelBusy[s.id]) return;
    if (!confirm(t("mytracks.cancelSlotPrompt"))) return;
    setCancelBusy((prev) => ({ ...prev, [s.id]: true }));
    try {
    const { error } = await supabase.from("venue_slots").update({ status: "cancelled" }).eq("id", s.id);
    if (error) return toast.error(error.message);
    toast.success(t("mytracks.slotCancelled")); load();
    } finally {
      setCancelBusy((prev) => ({ ...prev, [s.id]: false }));
    }
  }

  async function cancelUnbookedSlots(ids: string[]) {
    const booked = new Set<string>();
    for (let i = 0; i < ids.length; i += 100) {
      const chunk = ids.slice(i, i + 100);
      let failed: string | null = null;
      const rows = await fetchAllRows<{ slot_id: string }>(async (from, to) => {
        const r = await supabase.from("slot_bookings").select("slot_id").in("slot_id", chunk).neq("status", "cancelled").order("id").range(from, to);
        if (r.error) failed = r.error.message;
        return r;
      });
      if (failed) return { closed: 0, kept: 0, error: failed };
      rows.forEach((r) => booked.add(r.slot_id));
    }
    const free = ids.filter((id) => !booked.has(id));
    let closed = 0;
    for (let i = 0; i < free.length; i += 100) {
      const { data, error } = await supabase.from("venue_slots").update({ status: "cancelled" }).in("id", free.slice(i, i + 100)).eq("status", "open").select("id");
      if (error) return { closed, kept: booked.size, error: error.message };
      closed += data?.length ?? 0;
    }
    return { closed, kept: booked.size, error: null };
  }

  async function closeDay() {
    if (!day || closing) return;
    const ids = slots.filter((s) => s.date === day && s.status === "open").map((s) => s.id);
    if (!ids.length || !confirm(t("mytracks.closeDayPrompt", { date: formatDate(day, lang, "weekday") }))) return;
    setClosing(true);
    try {
      const result = await cancelUnbookedSlots(ids);
      if (result.error) toast.error(result.error);
      else toast.success(t("mytracks.closeDayDone", { closed: result.closed, kept: result.kept }));
      await load();
    } finally { setClosing(false); }
  }

  async function removeAll() {
    if (closing || !slots.some((s) => s.status === "open")) return;
    if (!confirm(t("mytracks.removeAllPrompt"))) return;
    setClosing(true);
    try {
      const today = new Date().toISOString().slice(0, 10);
      let failed: string | null = null;
      const rows = await fetchAllRows<{ id: string }>(async (from, to) => {
        const r = await supabase.from("venue_slots").select("id").eq("venue_id", venue.id).eq("status", "open").gte("date", today).order("date").order("start_time").order("id").range(from, to);
        if (r.error) failed = r.error.message;
        return r;
      });
      if (failed) return toast.error(failed);
      const result = await cancelUnbookedSlots(rows.map((s) => s.id));
      if (result.error) toast.error(result.error);
      else toast.success(t("mytracks.removeAllDone", { closed: result.closed, kept: result.kept }));
      await load();
    } finally { setClosing(false); }
  }

  const list = day ? slots.filter((s) => s.date === day) : slots.slice(0, 30);
  const dayHasOpen = !!day && list.some((s) => s.status === "open");
  const hasOpen = slots.some((s) => s.status === "open");
  return (
    <main className="container-app py-6 space-y-4">
      <button onClick={onBack} className="inline-flex items-center gap-2 text-muted-foreground"><ArrowLeft size={18} /> {t("common.back")}</button>
      <h1 className="text-[20px] font-semibold truncate">{venue.name}</h1>
      <div className="flex flex-wrap gap-2">
        <button onClick={() => { setEditSlot(null); setBulk(false); setAdding(true); }} className="inline-flex items-center gap-1 px-3 h-10 rounded-xl text-sm font-medium" style={primary}><Plus size={16} /> {t("mytracks.addSlots")}</button>
        <button onClick={() => { setEditSlot(null); setAdding(false); setBulk(true); }} className="inline-flex items-center px-3 h-10 rounded-xl border border-border text-sm font-medium">{t("mytracks.bulkOpen")}</button>
        {hasOpen && <button type="button" onClick={removeAll} disabled={closing} className="inline-flex items-center px-3 h-10 rounded-xl border border-border text-sm font-medium text-destructive disabled:opacity-60">{t("mytracks.removeAll")}</button>}
      </div>
      {bulk && <BulkSlotForm venueId={venue.id} rules={rules} defaultDate={day} onDone={(changed) => { setBulk(false); if (changed) load(); }} />}
      {!bulk && (adding || editSlot) && <SlotForm venueId={venue.id} rules={rules} slot={editSlot} defaultDate={day} onDone={() => { setAdding(false); setEditSlot(null); load(); }} />}
      <SlotCalendar slots={slots} selected={day} onSelect={(d) => setDay(d === day ? null : d)} />
      {dayHasOpen && <button type="button" onClick={closeDay} disabled={closing} className="text-sm disabled:opacity-60" style={{ color: "var(--accent)" }}>{t("mytracks.closeDay")}</button>}
      {list.length === 0 ? <p className="text-sm text-muted-foreground text-center py-6">{t("tracks.noSlotsDay")}</p> : list.map((s) => (
        <div key={s.id} className="bg-card border border-border rounded-2xl overflow-hidden">
          <button onClick={() => setOpen(open === s.id ? null : s.id)} className="w-full p-3 flex justify-between gap-2 text-left">
            <span>
              <span className="font-medium">{formatDate(s.date, lang, "weekdayShort")} · {hhmm(s.start_time)}–{hhmm(s.end_time)}</span>
              <span className="block text-xs text-muted-foreground">{t("slot.carsRange", { min: s.min_cars, max: s.max_cars })}</span>
            </span>
            <span className="text-right text-sm"><span className="font-medium">{eur(s.price_total)}</span><span className="block text-xs text-muted-foreground">{t(`slot.status.${s.status}` as any)}</span></span>
          </button>
          {s.status === "open" && (
            <div className="grid grid-cols-2 border-t border-border text-xs">
              <button onClick={() => { setAdding(false); setBulk(false); setEditSlot(s); }} className="py-2.5 border-r border-border">{t("common.edit")}</button>
              <button disabled={!!cancelBusy[s.id]} onClick={() => cancelSlot(s)} className="py-2.5 disabled:opacity-60" style={{ color: "var(--accent)" }}>{t("mytracks.cancelSlot")}</button>
            </div>
          )}
          {open === s.id && <SlotBookings slotId={s.id} />}
        </div>
      ))}
    </main>
  );
}

type ExistingSlot = Pick<Slot, "date" | "start_time" | "end_time" | "status">;
/** Non-cancelled slots of a track in a date range; null when they could not all be loaded. */
async function loadRangeSlots(venueId: string, from: string, to: string): Promise<ExistingSlot[] | null> {
  let failed = false;
  const rows = await fetchAllRows<ExistingSlot>(async (a, b) => {
    const r = await supabase.from("venue_slots").select("date,start_time,end_time,status").eq("venue_id", venueId).gte("date", from).lte("date", to).neq("status", "cancelled").order("date").order("start_time").order("id").range(a, b);
    if (r.error) failed = true;
    return r;
  }, 1000, 20);
  return failed || rows.length >= 20000 ? null : rows;
}

const MAX_BULK = 5000;

function BulkSlotForm({ venueId, rules, defaultDate, onDone }: { venueId: string; rules: PriceRule[]; defaultDate: string | null; onDone: (changed: boolean) => void }) {
  const { t } = useLang();
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const start = defaultDate && defaultDate >= today ? defaultDate : today;
  const [f, setF] = useState({ from: start, to: addDays(start, 6), length: 60, price: "", drivers: 1 });
  const [touched, setTouched] = useState(false);
  const [existing, setExisting] = useState<ExistingSlot[] | null>(null);
  const [busy, setBusy] = useState(false);
  const n = dateRange(f.from, f.to).length;
  const rangeOk = n >= 1 && n <= 60;

  const auto = rangeOk ? slotPriceFromRules(rules, f.from, f.to, f.length) : null;
  useEffect(() => { if (!touched && auto != null) setF((p) => ({ ...p, price: String(auto) })); }, [auto, touched]);

  useEffect(() => {
    setExisting(null);
    if (!rangeOk) return;
    let stale = false;
    loadRangeSlots(venueId, f.from, f.to).then((rows) => { if (!stale) setExisting(rows); });
    return () => { stale = true; };
  }, [venueId, f.from, f.to, rangeOk]);

  const plan = useMemo(() => (existing && rangeOk ? planSlots(rules, f.from, f.to, f.length, existing) : null), [existing, rangeOk, rules, f.from, f.to, f.length]);
  const price = Number(f.price);
  const tooMany = !!plan && plan.rows.length > MAX_BULK;

  async function save() {
    if (busy) return;
    if (!rangeOk) return toast.error(t("mytracks.bulkRangeInvalid"));
    if (!rules.length) return toast.error(t("mytracks.bulkNoRules"));
    if (f.price.trim() === "" || !(price >= 0) || !Number.isInteger(f.drivers) || f.drivers < 1) return toast.error(t("mytracks.bulkInvalid"));
    setBusy(true);
    let created = 0;
    try {
      const fresh = await loadRangeSlots(venueId, f.from, f.to);
      if (!fresh) return toast.error(t("mytracks.bulkLoadFailed"));
      const { rows } = planSlots(rules, f.from, f.to, f.length, fresh);
      if (!rows.length) return toast.error(t("mytracks.bulkNothing"));
      if (rows.length > MAX_BULK) return toast.error(t("mytracks.bulkTooMany"));
      const total = Math.round(price * f.drivers * 100) / 100;
      for (let i = 0; i < rows.length; i += 500) {
        const chunk = rows.slice(i, i + 500).map((r) => ({ ...r, venue_id: venueId, min_cars: 1, max_cars: f.drivers, price_total: total, per_spot_price: price, status: "open" }));
        const { error } = await supabase.from("venue_slots").insert(chunk);
        if (error) { toast.error(error.message); break; }
        created += chunk.length;
      }
      if (created) toast.success(t("mytracks.bulkCreated", { n: created }));
    } finally {
      setBusy(false);
      if (created) onDone(true);
    }
  }

  const preview = !rangeOk ? t("mytracks.bulkRangeInvalid") : !rules.length ? t("mytracks.bulkNoRules") : !plan ? t("mytracks.bulkLoading")
    : tooMany ? t("mytracks.bulkTooMany")
    : `${t("mytracks.bulkPreview", { n: plan.rows.length, days: plan.days })}${plan.skipped ? ` · ${t("mytracks.bulkSkipped", { n: plan.skipped })}` : ""}`;

  return (
    <div className="bg-card border border-border rounded-2xl p-4 space-y-3">
      <p className="text-sm font-medium">{t("mytracks.bulkOpen")}</p>
      <p className="text-[11px] text-muted-foreground">{t("mytracks.bulkHint")}</p>
      <div className="grid grid-cols-2 gap-2">
        <Field label={t("mytracks.bulkFrom")}><input className="input-field" type="date" min={today} value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></Field>
        <Field label={t("mytracks.bulkTo")}><input className="input-field" type="date" min={f.from || today} max={f.from ? addDays(f.from, 59) : undefined} value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></Field>
        <Field label={t("mytracks.bulkLength")}>
          <select className="input-field" value={f.length} onChange={(e) => setF({ ...f, length: Number(e.target.value) })}>
            {SLOT_LENGTHS.map((m) => <option key={m} value={m}>{t("mytracks.bulkMinutes", { n: m })}</option>)}
          </select>
        </Field>
        <Field label={t("mytracks.bulkDrivers")}><input className="input-field" type="number" inputMode="numeric" min={1} step={1} value={f.drivers || ""} onChange={(e) => setF({ ...f, drivers: Number(e.target.value) })} /></Field>
      </div>
      <Field label={t("mytracks.bulkPrice")}>
        <input className="input-field" type="number" inputMode="decimal" min={0} step="0.01" value={f.price} onChange={(e) => { setTouched(true); setF({ ...f, price: e.target.value }); }} />
      </Field>
      <p role="status" className="text-xs text-muted-foreground">{preview}</p>
      <div className="flex gap-2">
        <button onClick={() => onDone(false)} disabled={busy} className="flex-1 h-11 rounded-xl border border-border text-sm disabled:opacity-60">{t("common.cancel")}</button>
        <button onClick={save} disabled={busy || !plan || tooMany || plan.rows.length === 0} className="flex-1 h-11 rounded-xl text-sm font-semibold disabled:opacity-60" style={primary}>{busy ? t("common.saving") : t("mytracks.bulkCreate")}</button>
      </div>
    </div>
  );
}

function SlotForm({ venueId, rules, slot, defaultDate, onDone }: { venueId: string; rules: PriceRule[]; slot: Slot | null; defaultDate: string | null; onDone: () => void }) {
  const { t } = useLang();
  const [f, setF] = useState({
    date: slot?.date ?? defaultDate ?? "", from: hhmm(slot?.start_time) || "10:00", to: hhmm(slot?.end_time) || "12:00",
    min: slot?.min_cars ?? 4, max: slot?.max_cars ?? 10, price: slot ? String(slot.price_total) : "", notes: slot?.notes ?? "", weeks: 0,
  });
  const [touched, setTouched] = useState(!!slot);
  const auto = calcPrice(rules, f.date, f.from, f.to);
  useEffect(() => { if (!touched && auto != null) setF((p) => ({ ...p, price: String(auto) })); }, [auto, touched]);
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!f.date || !f.from || !f.to || f.from >= f.to || !f.price || f.min < 1 || f.max < f.min) return toast.error(t("mytracks.slotInvalid"));
    setBusy(true);
    const base = { venue_id: venueId, start_time: f.from, end_time: f.to, min_cars: f.min, max_cars: f.max, price_total: Number(f.price), per_spot_price: Math.ceil((Number(f.price) / f.max) * 100) / 100, notes: f.notes || null };
    let error;
    if (slot) ({ error } = await supabase.from("venue_slots").update({ ...base, date: f.date }).eq("id", slot.id));
    else {
      const rows = Array.from({ length: f.weeks + 1 }).map((_, i) => {
        const d = new Date(`${f.date}T00:00:00`); d.setDate(d.getDate() + i * 7);
        const ds = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        return { ...base, date: ds, status: "open" };
      });
      ({ error } = await supabase.from("venue_slots").insert(rows));
    }
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success(t("mytracks.slotsSaved"));
    onDone();
  }

  return (
    <div className="bg-card border border-border rounded-2xl p-4 space-y-3">
      <Field label={t("organiser.post.date")}><input className="input-field" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label={t("mytracks.from")}><input className="input-field" type="time" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></Field>
        <Field label={t("mytracks.to")}><input className="input-field" type="time" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></Field>
        <Field label={t("mytracks.minCars")}><input className="input-field" type="number" min={1} value={f.min} onChange={(e) => setF({ ...f, min: Number(e.target.value) })} /></Field>
        <Field label={t("mytracks.maxCars")}><input className="input-field" type="number" min={1} value={f.max} onChange={(e) => setF({ ...f, max: Number(e.target.value) })} /></Field>
      </div>
      <Field label={t("mytracks.priceTotal")}>
        <input className="input-field" type="number" min={0} step="0.01" value={f.price} onChange={(e) => { setTouched(true); setF({ ...f, price: e.target.value }); }} />
      </Field>
      <p className="text-[11px] text-muted-foreground">{auto != null ? t("mytracks.autoPrice", { price: eur(auto) }) : t("mytracks.noRule")}</p>
      <Field label={t("mytracks.notes")}><input className="input-field" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
      {!slot && (
        <Field label={t("mytracks.repeat")}>
          <select className="input-field" value={f.weeks} onChange={(e) => setF({ ...f, weeks: Number(e.target.value) })}>
            {Array.from({ length: 13 }).map((_, i) => <option key={i} value={i}>{i === 0 ? t("mytracks.noRepeat") : t("mytracks.weeks", { n: i })}</option>)}
          </select>
        </Field>
      )}
      <div className="flex gap-2">
        <button onClick={onDone} className="flex-1 h-11 rounded-xl border border-border text-sm">{t("common.cancel")}</button>
        <button onClick={save} disabled={busy} className="flex-1 h-11 rounded-xl text-sm font-semibold" style={primary}>{busy ? t("common.saving") : t("common.save")}</button>
      </div>
    </div>
  );
}

function SlotBookings({ slotId }: { slotId: string }) {
  const { t } = useLang();
  const [rows, setRows] = useState<any[]>([]);
  const [code, setCode] = useState("");
  useEffect(() => { supabase.from("slot_bookings").select("*").eq("slot_id", slotId).order("created_at").then(({ data }) => setRows(data ?? [])); }, [slotId]);
  const q = code.trim().toLowerCase();
  const match = q.length >= 4 ? rows.find((r) => r.check_in_code?.toLowerCase() === q && r.status !== "cancelled") : null;
  return (
    <div className="border-t border-border p-3 space-y-2">
      {rows.length === 0 ? <p className="text-xs text-muted-foreground">{t("mytracks.noBookings")}</p> : (
        <>
          <input className="input-field h-10" placeholder={t("mytracks.checkCode")} value={code} onChange={(e) => setCode(e.target.value)} />
          {q.length >= 4 && <p className="text-xs font-medium" style={{ color: match ? "var(--success)" : "var(--accent)" }}>{match ? t("mytracks.codeOk", { name: match.attendee_name, n: match.spots }) : t("mytracks.codeBad")}</p>}
          {rows.map((b) => (
            <div key={b.id} className="text-xs border border-border rounded-xl p-2.5" style={match?.id === b.id ? { borderColor: "var(--success)" } : undefined}>
              <p className="font-medium text-sm">{b.attendee_name}{b.is_host ? ` · ${t("slot.host")}` : ""}</p>
              <p className="text-muted-foreground">{[b.attendee_phone, b.attendee_email].filter(Boolean).join(" · ")}</p>
              <p>{t(`slot.kind.${b.kind}` as any)} · {t("slot.spotsN", { n: b.spots })} · {eur(b.amount)} · {t(`slot.bstatus.${b.status}` as any)} · {payLabel(t, b.payment_status)}</p>
              <p className="font-mono text-muted-foreground">{b.check_in_code?.toUpperCase()}</p>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
