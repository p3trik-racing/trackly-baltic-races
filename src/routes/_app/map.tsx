import { createFileRoute, ClientOnly, Link } from "@tanstack/react-router";
import { formatDate } from "@/lib/format";
import { useLang, catLabel, countryName, LangSwitcher } from "@/i18n";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { fetchUpcomingEvents, type UpcomingEvent } from "@/lib/upcoming-events";
import { ViewToggle } from "@/components/ViewToggle";
import { DirectionsDrawer } from "@/components/EventDrawers";
import { eventCover } from "@/lib/event-cover";
import { X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { MapVenue } from "@/components/EventsMap";

const EventsMap = lazy(() => import("@/components/EventsMap"));

export const Route = createFileRoute("/_app/map")({
  head: () => ({ meta: [
    { title: "Events map — Trackly" },
    { name: "description", content: "See upcoming track days, drift and car meets across Latvia and the Baltics on a map." },
    { property: "og:title", content: "Events map — Trackly" },
    { property: "og:description", content: "See upcoming track days, drift and car meets across Latvia and the Baltics on a map." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: MapPage,
});

const keyOf = (e: UpcomingEvent) => `${Number(e.location_lat).toFixed(5)},${Number(e.location_lng).toFixed(5)}`;

function MapPage() {
  const [events, setEvents] = useState<UpcomingEvent[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [venues, setVenues] = useState<MapVenue[]>([]);
  const [selectedVenueId, setSelectedVenueId] = useState<string | null>(null);
  const [dirEvent, setDirEvent] = useState<UpcomingEvent | null>(null);
  const { t, lang } = useLang();

  useEffect(() => {
    fetchUpcomingEvents().then(setEvents);
    supabase.from("venues").select("id,slug,name,city,cover_image_url,location_lat,location_lng,coming_soon")
      .eq("status", "live").not("location_lat", "is", null).not("location_lng", "is", null)
      .then(({ data }) => setVenues((data as MapVenue[] | null) ?? []));
  }, []);

  const selectedEvents = useMemo(
    () => (selected ? events.filter((e) => e.location_lat != null && e.location_lng != null && keyOf(e) === selected) : []),
    [events, selected],
  );
  const selectedVenue = venues.find((v) => v.id === selectedVenueId) ?? null;

  return (
    <main className="container-app relative px-0" style={{ height: "calc(100dvh - 72px)" }}>
      <div className="absolute top-3 left-0 right-0 z-[500] flex justify-center">
        <ViewToggle className="bg-background/80 backdrop-blur rounded-full p-1" />
      </div>
      <ClientOnly fallback={<div className="h-full flex items-center justify-center text-muted-foreground text-sm">{t("map.loading")}</div>}>
        <Suspense fallback={<div className="h-full flex items-center justify-center text-muted-foreground text-sm">{t("map.loading")}</div>}>
          <EventsMap events={events} selected={selected} onSelect={(key) => { setSelected(key); setSelectedVenueId(null); }}
            venues={venues} selectedVenue={selectedVenueId} onSelectVenue={(id) => { setSelectedVenueId(id); setSelected(null); }} />
        </Suspense>
      </ClientOnly>

      {selectedEvents.length > 0 && (
        <div className="absolute bottom-3 left-3 right-3 z-[500] bg-card border border-border rounded-2xl shadow-xl">
          <div className="flex items-center justify-between px-4 pt-3">
            <p className="text-xs text-muted-foreground">
              {selectedEvents.length > 1 ? t("map.eventsHere", { count: selectedEvents.length }) : t("common.event")}
            </p>
            <button aria-label={t("common.close")} onClick={() => setSelected(null)} className="text-muted-foreground"><X size={16} /></button>
          </div>
          <div className="max-h-[45dvh] overflow-y-auto p-3 space-y-3">
            {selectedEvents.map((e) => (
              <div key={e.id} className="space-y-2.5">
                <div className="flex gap-3">
                  <img src={eventCover(e.category, e.cover_image_url)} alt={e.title} className="w-20 h-20 rounded-xl object-cover shrink-0" />
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <h3 className="font-semibold text-sm leading-tight line-clamp-2">{e.title}</h3>
                    <p className="text-xs text-muted-foreground">
                      {formatDate(e.date, lang, "weekdayShort")}
                      {e.time && ` · ${String(e.time).slice(0, 5)}`}
                    </p>
                    <p className="text-xs text-muted-foreground truncate">
                      {[e.location_name, e.city].filter(Boolean).join(" · ")}
                    </p>
                    <p className="text-sm font-semibold">{e.price === 0 ? t("common.free") : `€${e.price}`}</p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <Link to="/event/$eventId" params={{ eventId: e.id }}
                    className="flex-1 h-10 rounded-xl text-sm font-semibold flex items-center justify-center bg-primary text-primary-foreground">
                    {t("map.viewEvent")}
                  </Link>
                  <button onClick={() => setDirEvent(e)}
                    className="flex-1 h-10 rounded-xl text-sm font-medium border border-border bg-background">
                    {t("common.directions")}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {selectedVenue && (
        <div className="absolute bottom-3 left-3 right-3 z-[500] bg-card border border-border rounded-2xl shadow-xl">
          <div className="flex items-center justify-end px-4 pt-3">
            <button aria-label={t("common.close")} onClick={() => setSelectedVenueId(null)} className="text-muted-foreground"><X size={16} /></button>
          </div>
          <div className="p-3 pt-0 space-y-2.5">
            <div className="flex gap-3">
              <img src={eventCover("track_days", selectedVenue.cover_image_url)} alt={selectedVenue.name} width={160} height={160} className="w-20 h-20 rounded-xl object-cover shrink-0" />
              <div className="min-w-0 flex-1 space-y-0.5">
                <h3 className="font-semibold text-sm leading-tight line-clamp-2">{selectedVenue.name}</h3>
                {selectedVenue.city && <p className="text-xs text-muted-foreground truncate">{selectedVenue.city}</p>}
                {selectedVenue.coming_soon && <p className="text-xs font-medium text-accent">{t("tracks.comingSoon")}</p>}
              </div>
            </div>
            <div className="flex gap-2">
              <Link to="/tracks/$slug" params={{ slug: selectedVenue.slug }}
                className="flex-1 h-10 rounded-xl text-sm font-semibold flex items-center justify-center bg-primary text-primary-foreground">
                {t("map.viewTrack")}
              </Link>
              <a href={`https://www.google.com/maps/dir/?api=1&destination=${selectedVenue.location_lat},${selectedVenue.location_lng}`} target="_blank" rel="noopener noreferrer"
                className="flex-1 h-10 rounded-xl text-sm font-medium border border-border bg-background flex items-center justify-center">
                {t("common.directions")}
              </a>
            </div>
          </div>
        </div>
      )}
      {dirEvent && <DirectionsDrawer event={dirEvent} open={!!dirEvent} onOpenChange={(o) => !o && setDirEvent(null)} />}
    </main>
  );
}
