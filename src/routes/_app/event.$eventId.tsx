import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { formatDate, ucFirst } from "@/lib/format";
import { useLang, catLabel, countryName, hasTranslationKey, LangSwitcher } from "@/i18n";
import { useCallback, useEffect, useRef, useState } from "react";
import { RateEventCard, RatingBadge } from "@/components/Ratings";
import { supabase } from "@/integrations/supabase/client";
import { eventCover } from "@/lib/event-cover";
import { ArrowLeft, Calendar, Clock, MapPin, Share2, Heart, User, ExternalLink, Navigation, CalendarPlus, Flag } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { toast } from "sonner";
import { DirectionsDrawer, CalendarDrawer } from "@/components/EventDrawers";
import { ShareSheet } from "@/components/ShareSheet";
import { FriendsGoing } from "@/components/FriendsGoing";
import { getEventOg } from "@/lib/og.functions";
import { SITE_URL, absoluteAsset } from "@/lib/site";

const GENERIC_EVENT_META = [
  { title: "Event details — Trackly" },
  { name: "description", content: "Book track days and drift events across the Baltics — dates, spots, deposits and requirements." },
  { property: "og:title", content: "Event details — Trackly" },
  { property: "og:description", content: "Book track days and drift events across the Baltics — dates, spots, deposits and requirements." },
  { property: "og:type", content: "website" },
  { name: "twitter:card", content: "summary_large_image" },
];


export const Route = createFileRoute("/_app/event/$eventId")({
  loader: async ({ params }) => {
    try { return { og: await getEventOg({ data: { id: params.eventId } }) }; } catch { return { og: null }; }
  },
  head: ({ loaderData }) => {
    const e = loaderData?.og;
    if (!e) return { meta: GENERIC_EVENT_META };
    const url = `${SITE_URL}/event/${e.id}`;
    const date = formatDate(e.date, "en", "long");
    const price = Number(e.price) === 0 ? "Free" : `from €${Number(e.price)}`;
    const desc = [date, e.city, price].filter(Boolean).join(" · ");
    const title = `${e.title} — Trackly`;
    const isHosted = !!e.cover_image_url && /^https:\/\//.test(e.cover_image_url);
    const image = absoluteAsset(eventCover(e.category, e.cover_image_url));
    return {
      meta: [
        { title },
        { name: "description", content: desc },
        { property: "og:title", content: title },
        { property: "og:description", content: desc },
        { property: "og:type", content: "website" },
        { property: "og:url", content: url },
        { property: "og:site_name", content: "Trackly" },
        { property: "og:image", content: image },
        ...(isHosted ? [] : [{ property: "og:image:width", content: "1200" }, { property: "og:image:height", content: "630" }]),
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: title },
        { name: "twitter:description", content: desc },
        { name: "twitter:image", content: image },
      ],
      links: [{ rel: "canonical", href: url }],
    };
  },
  errorComponent: () => <div className="container-app py-10 text-muted-foreground">Something went wrong.</div>,
  notFoundComponent: () => <div className="container-app py-10 text-muted-foreground">Event not found.</div>,
  component: EventDetail,
});

function EventDetail() {
  const { eventId } = Route.useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { t, lang } = useLang();
  const [event, setEvent] = useState<any>(null);
  const [bookedCount, setBookedCount] = useState(0);
  const [myBooking, setMyBooking] = useState<{ id: string } | null>(null);
  const [saved, setSaved] = useState(false);
  const [dirOpen, setDirOpen] = useState(false);
  const [calOpen, setCalOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [following, setFollowing] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);
  const [rating, setRating] = useState<{ avg_stars: number; ratings: number } | null>(null);
  const [orgRating, setOrgRating] = useState<{ avg_stars: number; ratings: number } | null>(null);
  const [highlightRate, setHighlightRate] = useState(false);
  const rateRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    supabase.from("events").select("*").eq("id", eventId).maybeSingle()
      .then(({ data }) => setEvent(data));
    supabase.rpc("get_event_booked_counts", { event_ids: [eventId] })
      .then(({ data }) => {
        const r: any = (data ?? [])[0];
        setBookedCount(r ? Number(r.confirmed) + Number(r.held) : 0);
      });
  }, [eventId]);

  useEffect(() => {
    if (!user) { setMyBooking(null); setSaved(false); return; }
    supabase.from("bookings").select("id")
      .eq("event_id", eventId).eq("user_id", user.id).eq("status", "confirmed")
      .order("created_at", { ascending: false }).limit(1)
      .maybeSingle()
      .then(({ data }) => setMyBooking((data as any) ?? null));
    supabase.from("profiles").select("saved_events").eq("id", user.id).maybeSingle()
      .then(({ data }) => {
        const list = (data?.saved_events ?? []) as string[];
        setSaved(list.includes(eventId));
      });
  }, [eventId, user]);

  const loadRatings = useCallback(() => {
    supabase.rpc("event_rating_summary", { _event_id: eventId }).then(({ data }) => setRating((data as any)?.[0] ?? null));
  }, [eventId]);
  useEffect(() => { loadRatings(); }, [loadRatings]);
  useEffect(() => {
    if (!event?.organiser_id) return;
    supabase.rpc("organiser_rating_summary", { _organiser_id: event.organiser_id }).then(({ data }) => setOrgRating((data as any)?.[0] ?? null));
  }, [event?.organiser_id]);
  // ?rate=1 → scroll to and highlight the rating card once it renders.
  useEffect(() => {
    if (typeof window === "undefined" || !myBooking || !rateRef.current) return;
    if (new URLSearchParams(window.location.search).get("rate") === "1") {
      setHighlightRate(true);
      rateRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [myBooking, event]);

  function onShare() { setShareOpen(true); }

  useEffect(() => {
    if (!user || !event?.organiser_id || event.organiser_id === user.id) { setFollowing(false); return; }
    supabase.from("follows").select("organiser_id").eq("user_id", user.id).eq("organiser_id", event.organiser_id).maybeSingle()
      .then(({ data }) => setFollowing(!!data));
  }, [user, event?.organiser_id]);

  async function onToggleFollow() {
    if (!user) { navigate({ to: "/login" }); return; }
    if (!event?.organiser_id) return;
    setFollowBusy(true);
    const { error } = following
      ? await supabase.from("follows").delete().eq("user_id", user.id).eq("organiser_id", event.organiser_id)
      : await supabase.from("follows").insert({ user_id: user.id, organiser_id: event.organiser_id });
    setFollowBusy(false);
    if (error) return toast.error(t("follow.failed"));
    setFollowing(!following);
  }

  async function onToggleSave() {
    if (!user) { navigate({ to: "/login" }); return; }
    const { data } = await supabase.from("profiles").select("saved_events").eq("id", user.id).maybeSingle();
    const current = ((data?.saved_events ?? []) as string[]);
    const next = current.includes(eventId)
      ? current.filter((id) => id !== eventId)
      : [...current, eventId];
    const { error } = await supabase.from("profiles").update({ saved_events: next }).eq("id", user.id);
    if (error) { toast.error(t("event.updateFailed")); return; }
    setSaved(next.includes(eventId));
    toast.success(next.includes(eventId) ? t("event.saved") : t("event.unsaved"));
  }

  if (!event) {
    return <div className="container-app py-10 text-muted-foreground">{t("common.loading")}</div>;
  }
  const soldOut = event.capacity > 0 && bookedCount >= event.capacity;
  const isPast = event.date <= new Date().toISOString().slice(0, 10);

  return (
    <main className="pb-32 md:container-app md:pt-6">
      <div className="relative aspect-[4/3] md:aspect-auto md:h-[360px] md:rounded-2xl md:overflow-hidden">
        <img
          src={eventCover(event.category, event.cover_image_url)}
          alt={event.title}
          className="w-full h-full object-cover"
        />
        <div className="absolute inset-0 gradient-overlay" />
        <div className="absolute top-4 left-4 right-4 flex justify-between">
          <button aria-label={t("common.back")} onClick={() => navigate({ to: "/home" })}
            className="w-10 h-10 rounded-full bg-black/60 backdrop-blur flex items-center justify-center">
            <ArrowLeft size={18} color="#fff" />
          </button>
          <div className="flex gap-2">
            <button aria-label={t("aria.share")} onClick={onShare} className="w-10 h-10 rounded-full bg-black/60 backdrop-blur flex items-center justify-center">
              <Share2 size={16} color="#fff" />
            </button>
            <button aria-label={saved ? t("aria.unsave") : t("aria.save")} aria-pressed={saved} onClick={onToggleSave} className="w-10 h-10 rounded-full bg-black/60 backdrop-blur flex items-center justify-center">
              <Heart size={16} color={saved ? "var(--accent)" : "#fff"} fill={saved ? "var(--accent)" : "none"} />
            </button>
          </div>
        </div>
      </div>

      <div className="container-app md:px-0 py-5 space-y-5">
        <div className="space-y-2">
          <span
            className="category-pill"
            style={event.category === "majorka_special" ? { background: "var(--accent)", color: "var(--accent-foreground)" } : undefined}
          >
            {catLabel(t, event.category)}
          </span>
          {isPast && <RatingBadge avg={rating?.avg_stars} count={rating?.ratings} className="ml-2 text-sm font-medium" />}
          <span className="hidden">
          </span>
          <h1 className="text-[24px] font-semibold leading-tight">{event.title}</h1>
        </div>

        <div className="space-y-3 text-sm">
          <div className="flex items-center gap-3 text-foreground">
            <Calendar size={16} className="text-muted-foreground" />
            {ucFirst(formatDate(event.date, lang, "weekday"))}
            {event.time && <> · {String(event.time).slice(0, 5)}</>}
          </div>
          {event.duration && (
            <div className="flex items-center gap-3 text-foreground">
              <Clock size={16} className="text-muted-foreground" />
              {event.duration}
            </div>
          )}
          {event.location_name && (
            <div className="flex items-center gap-3 text-foreground">
              <MapPin size={16} className="text-muted-foreground" />
              {event.location_name}{event.city ? `, ${event.city}` : ""}{event.country ? `, ${countryName(t, event.country)}` : ""}
            </div>
          )}
          {(event.location_name || event.city || event.country) && (() => {
            const query = event.location_lat && event.location_lng
              ? `${event.location_lat},${event.location_lng}`
              : [event.location_name, event.city, event.country].filter(Boolean).join(", ");
            const embed = `https://maps.google.com/maps?q=${encodeURIComponent(query)}&output=embed`;
            const url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
            return (
              <div className="space-y-1.5">
                <div onClick={() => window.open(url, "_blank", "noopener,noreferrer")}
                  className="cursor-pointer overflow-hidden" style={{ borderRadius: 16 }}>
                  <iframe
                    src={embed}
                    style={{ width: "100%", height: 180, border: 0, borderRadius: 16, pointerEvents: "none" }}
                    loading="lazy"
                    title={t("event.mapTitle")}
                  />
                </div>
                <a href={url} target="_blank" rel="noopener noreferrer"
                  className="text-xs text-muted-foreground inline-flex items-center gap-1">
                  {t("event.openInGoogleMaps")} <ExternalLink size={11} />
                </a>
              </div>
            );
          })()}
          <div className="grid grid-cols-2 gap-2">
            {(event.location_name || event.city || event.location_lat) && (
              <button onClick={() => setDirOpen(true)}
                className="h-11 rounded-xl border border-border bg-card text-sm font-medium flex items-center justify-center gap-2">
                <Navigation size={16} /> {t("common.directions")}
              </button>
            )}
            <button onClick={() => setCalOpen(true)}
              className="h-11 rounded-xl border border-border bg-card text-sm font-medium flex items-center justify-center gap-2 last:odd:col-span-2">
              <CalendarPlus size={16} /> {t("event.addToCalendar")}
            </button>
          </div>
          {event.organiser_name && (
            <div className="flex items-center gap-3 text-foreground">
              <User size={16} className="text-muted-foreground" />
              <span className="flex-1">{t("event.organisedBy", { name: event.organiser_name })}
                {" "}<RatingBadge avg={orgRating?.avg_stars} count={orgRating?.ratings} className="text-xs text-muted-foreground" /></span>
              {event.organiser_id && event.organiser_id !== user?.id && (
                <button onClick={onToggleFollow} disabled={followBusy}
                  className="px-3 h-8 rounded-full text-xs font-medium border disabled:opacity-50"
                  style={following
                    ? { borderColor: "var(--border)", color: "var(--muted-foreground)" }
                    : { borderColor: "var(--accent)", backgroundColor: "var(--accent)", color: "var(--accent-foreground)" }}>
                  {following ? t("follow.following") : t("follow.follow")}
                </button>
              )}
            </div>
          )}
        </div>

        {event.description && (
          <div>
            <h2 className="text-base font-semibold mb-2">{t("event.about")}</h2>
            <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-line">
              {event.description}
            </p>
          </div>
        )}

        <section className="space-y-3 text-sm">
          {event.format && (
            <div className="flex items-start gap-3">
              <Flag size={16} className="mt-0.5 shrink-0 text-muted-foreground" />
              <div><h2 className="font-semibold">{t("event.format")}</h2><p className="text-muted-foreground">{event.format}</p></div>
            </div>
          )}
          {event.requirements?.length > 0 && (
            <div>
              <h2 className="font-semibold mb-2">{t("event.requirements")}</h2>
              <div className="flex flex-wrap gap-2">
                {event.requirements.map((key: string) => {
                  const translationKey = `req.${key}`;
                  return <span key={key} className="rounded-full border border-border bg-card px-3 py-1 text-xs">{hasTranslationKey(translationKey) ? t(translationKey) : key}</span>;
                })}
              </div>
            </div>
          )}
          <p className="text-xs text-muted-foreground leading-relaxed">{t("event.refund")}</p>
        </section>

        <div className="bg-card border border-border rounded-2xl p-4 flex items-center justify-between">
          <div>
            <p className="text-xs text-muted-foreground">{t("event.from")}</p>
            <p className="text-2xl font-semibold">{event.price === 0 ? t("common.free") : `€${event.price}`}</p>
            {Number(event.deposit) > 0 && Number(event.deposit) < Number(event.price) && (
              <p className="text-xs text-muted-foreground mt-1">{t("event.depositLine", { deposit: Number(event.deposit).toFixed(2), balance: (Number(event.price) - Number(event.deposit)).toFixed(2) })}</p>
            )}
          </div>
          <div className="text-right">
            <p className="text-xs text-muted-foreground">{t("event.capacity")}</p>
            <p className="text-sm font-medium">
              {event.category === "majorka_special"
                ? t("event.limitedTo", { count: event.capacity })
                : t("event.spots", { count: event.capacity })}
            </p>
          </div>
        </div>
        {event.photos_url && (
          <div className="bg-card border border-border rounded-2xl p-4 flex items-center justify-between gap-3">
            <p className="font-semibold">{t("photos.card")}</p>
            <a href={event.photos_url} target="_blank" rel="noopener noreferrer"
              className="px-4 h-10 rounded-xl text-sm font-medium inline-flex items-center gap-1"
              style={{ backgroundColor: "var(--accent)", color: "var(--accent-foreground)" }}>
              {t("photos.open")} <ExternalLink size={14} />
            </a>
          </div>
        )}
        {isPast && myBooking && user && (
          <RateEventCard ref={rateRef} eventId={eventId} userId={user.id} highlight={highlightRate} onSaved={loadRatings} />
        )}
      </div>

      <FriendsGoing eventId={eventId} />

      <div
        className="fixed bottom-0 left-0 right-0 z-30 bg-background border-t border-border"
        style={{ paddingBottom: "calc(80px + env(safe-area-inset-bottom))" }}
      >
        <div className="container-app py-3">
          {event.status === "cancelled" ? (
            <button disabled className="cta-button opacity-80 cursor-not-allowed"
              style={{ backgroundColor: "var(--accent)" }}>
              {t("event.cancelled")}
            </button>
          ) : !user ? (
            <Link to="/login" className="cta-button">{t("event.loginToBook")}</Link>
          ) : myBooking ? (
            <div className="space-y-2">
              <Link to="/booking/$bookingId" params={{ bookingId: myBooking.id }}
                className="cta-button"
                style={{ backgroundColor: "var(--success)", color: "#fff" }}>
                {t("event.attending")}
              </Link>
              {!isPast && !soldOut && event.status !== "cancelled" && (
                <Link to="/book/$eventId" params={{ eventId }}
                  className="h-11 rounded-xl border border-border bg-card text-sm font-medium flex items-center justify-center w-full">
                  {t("event.bookMoreSpots")}
                </Link>
              )}
            </div>
          ) : soldOut ? (
            <button disabled className="cta-button opacity-60 cursor-not-allowed">{t("common.soldOut")}</button>
          ) : (
            <Link to="/book/$eventId" params={{ eventId }} className="cta-button">
              {t("event.bookNow")}
            </Link>
          )}
        </div>
      </div>
      <DirectionsDrawer event={event} open={dirOpen} onOpenChange={setDirOpen} />
      <CalendarDrawer event={event} open={calOpen} onOpenChange={setCalOpen} />
      <ShareSheet open={shareOpen} onOpenChange={setShareOpen} title={event.title}
        url={`${SITE_URL}/event/${event.id}`}
        text={[t("event.shareText", { title: event.title }),
          formatDate(event.date, lang, "long"), event.city].filter(Boolean).join(" · ")}
        inviteText={t("friends.eventInvite", { title: event.title })} />
    </main>
  );
}
