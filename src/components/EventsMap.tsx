import "maplibre-gl/dist/maplibre-gl.css";
import * as maplibregl from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLang, catLabel } from "@/i18n";
import type { UpcomingEvent } from "@/lib/upcoming-events";
import { useTheme } from "@/lib/theme-context";

export interface Cluster { key: string; lat: number; lng: number; events: UpcomingEvent[] }
export interface MapVenue {
  id: string; slug: string; name: string; city: string | null; cover_image_url: string | null;
  location_lat: number; location_lng: number; coming_soon: boolean;
}
const NO_VENUES: MapVenue[] = [];

export function clusterEvents(events: UpcomingEvent[]): Cluster[] {
  const map = new Map<string, Cluster>();
  for (const e of events) {
    if (e.location_lat == null || e.location_lng == null) continue;
    const key = `${Number(e.location_lat).toFixed(5)},${Number(e.location_lng).toFixed(5)}`;
    const c = map.get(key) ?? { key, lat: Number(e.location_lat), lng: Number(e.location_lng), events: [] };
    c.events.push(e);
    map.set(key, c);
  }
  return [...map.values()];
}

import { mapStyle, useMapKind } from "@/lib/map-style";
import { MapStyleToggle } from "@/components/MapStyleToggle";

export default function EventsMap({ events, selected, onSelect, venues = NO_VENUES, selectedVenue = null, onSelectVenue }: {
  events: UpcomingEvent[]; selected: string | null; onSelect: (key: string | null) => void;
  venues?: MapVenue[]; selectedVenue?: string | null; onSelectVenue?: (id: string | null) => void;
}) {
  const { t } = useLang();
  const { theme } = useTheme();
  const clusters = useMemo(() => clusterEvents(events), [events]);
  const containerRef = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<maplibregl.Map | null>(null);
  const [styleRevision, setStyleRevision] = useState(0);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const venueMarkersRef = useRef<maplibregl.Marker[]>([]);
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const onSelectVenueRef = useRef(onSelectVenue);
  onSelectVenueRef.current = onSelectVenue;
  const [kind, setKind] = useMapKind();
  const currentStyleRef = useRef(`${kind}:${theme}`);

  useEffect(() => {
    if (!containerRef.current) return;
    maplibregl.setWorkerUrl(workerUrl);
    const instance = new maplibregl.Map({
      container: containerRef.current,
      style: mapStyle(kind, theme),
      center: [24.1052, 56.9496],
      zoom: 7,
      attributionControl: { compact: true },
      dragRotate: false,
      touchPitch: false,
    });
    instance.touchZoomRotate.disableRotation();
    instance.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");
    instance.addControl(new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: false }), "bottom-right");
    instance.on("style.load", () => setStyleRevision((n) => n + 1));
    navigator.geolocation?.getCurrentPosition(
      ({ coords }) => {
        const el = document.createElement("span");
        el.className = "mr-user-location";
        userMarkerRef.current?.remove();
        userMarkerRef.current = new maplibregl.Marker({ element: el, anchor: "center" })
          .setLngLat([coords.longitude, coords.latitude])
          .addTo(instance);
        instance.flyTo({ center: [coords.longitude, coords.latitude], zoom: 8 });
      },
      () => {},
      { timeout: 5000 },
    );
    setMap(instance);
    return () => {
      markersRef.current.forEach((marker) => marker.remove());
      markersRef.current = [];
      venueMarkersRef.current.forEach((marker) => marker.remove());
      venueMarkersRef.current = [];
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      instance.remove();
    };
  }, []);

  useEffect(() => {
    if (!map) return;
    const next = `${kind}:${theme}`;
    if (currentStyleRef.current === next) return;
    currentStyleRef.current = next;
    // Style changes clear map layers. Refresh the markers once the new style is ready.
    markersRef.current.forEach((marker) => marker.remove());
    markersRef.current = [];
    venueMarkersRef.current.forEach((marker) => marker.remove());
    venueMarkersRef.current = [];
    map.setStyle(mapStyle(kind, theme));
  }, [map, theme, kind]);

  useEffect(() => {
    if (!map) return;
    markersRef.current.forEach((marker) => marker.remove());
    markersRef.current = clusters.map((cluster) => {
      const el = document.createElement("button");
      el.type = "button";
      el.className = `mr-pin${selected === cluster.key ? " mr-pin-active" : ""}`;
      el.textContent = cluster.events.length > 1
        ? String(cluster.events.length)
        : catLabel(t, cluster.events[0].category).charAt(0);
      el.title = cluster.events.length > 1
        ? t("map.events", { count: cluster.events.length })
        : cluster.events[0].title;
      el.setAttribute("aria-label", el.title);
      el.addEventListener("click", () => onSelectRef.current(cluster.key));
      return new maplibregl.Marker({ element: el, anchor: "center" })
        .setLngLat([cluster.lng, cluster.lat])
        .addTo(map);
    });
    return () => {
      markersRef.current.forEach((marker) => marker.remove());
      markersRef.current = [];
    };
  }, [map, clusters, selected, t, styleRevision]);

  useEffect(() => {
    if (!map) return;
    venueMarkersRef.current = venues.map((venue) => {
      const el = document.createElement("button");
      el.type = "button";
      el.className = `mr-venue-pin${venue.coming_soon ? " mr-venue-pin-coming" : ""}${selectedVenue === venue.id ? " mr-venue-pin-active" : ""}`;
      el.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" x2="4" y1="22" y2="15"/></svg>';
      el.title = venue.name;
      el.setAttribute("aria-label", venue.name);
      el.addEventListener("click", () => onSelectVenueRef.current?.(venue.id));
      return new maplibregl.Marker({ element: el, anchor: "center", offset: [0, 26] })
        .setLngLat([Number(venue.location_lng), Number(venue.location_lat)])
        .addTo(map);
    });
    return () => {
      venueMarkersRef.current.forEach((marker) => marker.remove());
      venueMarkersRef.current = [];
    };
  }, [map, venues, selectedVenue, styleRevision]);

  return (
    <div className="relative h-full w-full">
      <div ref={containerRef} className="h-full w-full" />
      <MapStyleToggle kind={kind} onChange={setKind} position="top-left" />
    </div>
  );
}