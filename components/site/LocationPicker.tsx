"use client";
import { useEffect, useRef, useState } from "react";
import type { Map as LMap, Marker } from "leaflet";
import "leaflet/dist/leaflet.css";

export type Pin = { lat: number; lng: number };
const TASHKENT: Pin = { lat: 41.3111, lng: 69.2797 };
const r6 = (n: number) => Math.round(n * 1e6) / 1e6;

/**
 * Выбор места доставки на карте: нажать на карту, перетащить метку или нажать «Где я».
 * Карта OpenStreetMap, ключей не нужно. Координаты уходят на сервер как есть: это место, куда курьеру ехать.
 */
export function LocationPicker({ value, onChange, center }: { value: Pin | null; onChange: (p: Pin | null) => void; center?: Pin | null }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<LMap | null>(null);
  const marker = useRef<Marker | null>(null);
  const lib = useRef<typeof import("leaflet") | null>(null);
  const emit = useRef(onChange);
  useEffect(() => { emit.current = onChange; });
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function put(lat: number, lng: number, zoom?: number) {
    const L = lib.current, m = map.current;
    if (!L || !m) return;
    const p = { lat: r6(lat), lng: r6(lng) };
    if (marker.current) marker.current.setLatLng([p.lat, p.lng]);
    else {
      const mk = L.marker([p.lat, p.lng], {
        draggable: true,
        icon: L.divIcon({ html: '<span style="font-size:32px;line-height:32px">📍</span>', className: "", iconSize: [32, 32], iconAnchor: [16, 30] }),
      }).addTo(m);
      mk.on("dragend", () => { const ll = mk.getLatLng(); emit.current({ lat: r6(ll.lat), lng: r6(ll.lng) }); });
      marker.current = mk;
    }
    if (zoom) m.setView([p.lat, p.lng], zoom);
    emit.current(p);
  }

  useEffect(() => {
    let dead = false;
    void (async () => {
      const L = await import("leaflet");
      if (dead || !box.current || map.current) return;
      lib.current = L;
      const c = value ?? center ?? TASHKENT;
      const m = L.map(box.current).setView([c.lat, c.lng], value ? 17 : center ? 14 : 12);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(m);
      m.on("click", (e) => { setNote(null); put(e.latlng.lat, e.latlng.lng); });
      map.current = m;
      if (value) put(value.lat, value.lng);
    })();
    return () => { dead = true; map.current?.remove(); map.current = null; marker.current = null; };
    // карта создаётся один раз; value и center нужны только для начальной позиции
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function locate() {
    if (!("geolocation" in navigator)) { setNote("Это устройство не отдаёт местоположение: нажмите на карту, где вы находитесь."); return; }
    setBusy(true); setNote(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => { setBusy(false); put(pos.coords.latitude, pos.coords.longitude, 17); },
      (err) => { setBusy(false); setNote(err.code === 1 ? "Доступ к местоположению закрыт. Нажмите на карту, где вы находитесь, или разрешите доступ в настройках." : "Не получилось определить место. Нажмите на карту, где вы находитесь."); },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn btn-ghost !px-4 !py-2 text-sm" onClick={locate} disabled={busy}>{busy ? "Определяем…" : "📍 Где я"}</button>
        <p className="text-sm text-forest/70">{value ? <b className="text-forest">Место отмечено. Можно перетащить метку.</b> : "Нажмите на карту там, куда привезти заказ."}</p>
      </div>
      <div ref={box} data-testid="location-map" role="application" aria-label="Карта: отметьте место доставки" className="relative z-0 h-64 w-full overflow-hidden rounded-2xl border border-forest/15 sm:h-80" />
      {note && <p role="status" className="text-sm text-orange-deep">{note}</p>}
    </div>
  );
}
