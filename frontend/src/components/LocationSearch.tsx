import React, { useMemo, useState } from "react";
import { Globe, Loader2, MapPin, Search, X } from "lucide-react";
import type { GeocodedLocation } from "../types";

const CURATED_GAZETTEER: GeocodedLocation[] = [
  { id: "gaz-malacca", name: "Strait of Malacca", category: "Maritime Strait", latitude: 2.45, longitude: 101.25, zoom: 7, source: "Curated Maritime Gazetteer" },
  { id: "gaz-singapore", name: "Port of Singapore", category: "Major Port", latitude: 1.26, longitude: 103.82, zoom: 9, source: "Curated Maritime Gazetteer" },
  { id: "gaz-arabian", name: "Arabian Sea", category: "Ocean Basin", latitude: 16.5, longitude: 67.5, zoom: 5, source: "Curated Maritime Gazetteer" },
  { id: "gaz-bay-bengal", name: "Bay of Bengal", category: "Ocean Basin", latitude: 14.8, longitude: 84.5, zoom: 5, source: "Curated Maritime Gazetteer" },
  { id: "gaz-indian-ocean", name: "Indian Ocean", category: "Ocean", latitude: -6.0, longitude: 75.0, zoom: 3, source: "Curated Maritime Gazetteer" },
  { id: "gaz-med", name: "Mediterranean Sea", category: "Sea", latitude: 35.5, longitude: 18.0, zoom: 5, source: "Curated Maritime Gazetteer" },
  { id: "gaz-suez", name: "Suez Canal / Port Said", category: "Maritime Choke Point", latitude: 31.26, longitude: 32.3, zoom: 8, source: "Curated Maritime Gazetteer" },
  { id: "gaz-rotterdam", name: "Port of Rotterdam, Netherlands", category: "Major Port", latitude: 51.92, longitude: 4.15, zoom: 9, source: "Curated Maritime Gazetteer" },
  { id: "gaz-mumbai", name: "Mumbai Port, India", category: "Major Port", latitude: 18.94, longitude: 72.85, zoom: 9, source: "Curated Maritime Gazetteer" },
  { id: "gaz-chennai", name: "Chennai Coastal Corridor, India", category: "Coastal Region", latitude: 13.08, longitude: 80.32, zoom: 8, source: "Curated Maritime Gazetteer" },
  { id: "gaz-atlantic", name: "North Atlantic Ocean", category: "Ocean", latitude: 41.0, longitude: -38.0, zoom: 3, source: "Curated Maritime Gazetteer" },
  { id: "gaz-pacific", name: "South Pacific Ocean", category: "Ocean", latitude: -18.0, longitude: 175.0, zoom: 3, source: "Curated Maritime Gazetteer" },
  { id: "gaz-arctic", name: "Arctic Ocean / Barents Sea", category: "Ocean", latitude: 74.0, longitude: 28.0, zoom: 4, source: "Curated Maritime Gazetteer" },
  { id: "gaz-guinea", name: "Gulf of Guinea, West Africa", category: "Coastal Region", latitude: 3.2, longitude: 4.1, zoom: 6, source: "Curated Maritime Gazetteer" },
  { id: "gaz-santos", name: "Port of Santos, Brazil", category: "Major Port", latitude: -23.98, longitude: -46.3, zoom: 9, source: "Curated Maritime Gazetteer" },
  { id: "gaz-panama", name: "Panama Canal", category: "Maritime Choke Point", latitude: 9.08, longitude: -79.68, zoom: 8, source: "Curated Maritime Gazetteer" },
];

interface NominatimItem {
  place_id: number;
  display_name: string;
  type?: string;
  class?: string;
  lat: string;
  lon: string;
}

interface LocationSearchProps {
  selectedLocation: GeocodedLocation | null;
  onSelectLocation: (loc: GeocodedLocation | null) => void;
}

export const LocationSearch: React.FC<LocationSearchProps> = ({
  selectedLocation,
  onSelectLocation,
}) => {
  const [query, setQuery] = useState("");
  const [remoteResults, setRemoteResults] = useState<GeocodedLocation[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const gazetteerMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return CURATED_GAZETTEER.slice(0, 6);
    return CURATED_GAZETTEER.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
    ).slice(0, 5);
  }, [query]);

  const handleGeocodeSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;

    setOpen(true);
    setSearching(true);
    setSearchError(null);

    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(
        trimmed
      )}`;
      const res = await fetch(url, {
        headers: { Accept: "application/json" },
      });
      if (!res.ok) {
        throw new Error(`Geocoding service returned ${res.status}`);
      }
      const data = (await res.json()) as NominatimItem[];
      const mapped: GeocodedLocation[] = data.map((item) => ({
        id: `osm-${item.place_id}`,
        name: item.display_name,
        category: item.type || item.class || "Location",
        latitude: Number.parseFloat(item.lat),
        longitude: Number.parseFloat(item.lon),
        zoom: item.class === "boundary" ? 5 : 8,
        source: "OpenStreetMap Nominatim",
      }));
      setRemoteResults(mapped);
    } catch {
      setSearchError("Online geocoder unavailable; showing curated maritime gazetteer matches.");
      setRemoteResults([]);
    } finally {
      setSearching(false);
    }
  };

  const combinedResults = useMemo(() => {
    const seen = new Set<string>();
    const merged: GeocodedLocation[] = [];
    for (const loc of [...gazetteerMatches, ...remoteResults]) {
      if (!seen.has(loc.id)) {
        seen.add(loc.id);
        merged.push(loc);
      }
    }
    return merged;
  }, [gazetteerMatches, remoteResults]);

  return (
    <div className="relative">
      <form onSubmit={handleGeocodeSearch} className="flex items-center gap-2">
        <div className="relative flex-1">
          <Globe className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-cyan-400" />
          <input
            type="text"
            value={query}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            placeholder="Locate country, port, ocean, or coastal region..."
            aria-label="Global location search"
            className="w-full rounded-md border border-[#1d365a] bg-[#081324] py-1.5 pl-8 pr-7 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-500/60 focus:outline-none"
          />
          {(query || selectedLocation) && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setRemoteResults([]);
                setSearchError(null);
                onSelectLocation(null);
                setOpen(false);
              }}
              aria-label="Clear location search"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <button
          type="submit"
          disabled={searching}
          className="inline-flex items-center gap-1.5 rounded-md border border-cyan-500/35 bg-[#0d223f] px-3 py-1.5 text-xs font-medium text-cyan-200 transition hover:bg-[#143056] disabled:opacity-60"
        >
          {searching ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Search className="h-3.5 w-3.5" />
          )}
          Locate
        </button>
      </form>

      {open && (combinedResults.length > 0 || searchError) && (
        <div className="absolute left-0 right-0 top-full z-[500] mt-1.5 max-h-64 overflow-y-auto rounded-md border border-[#1f395f] bg-[#0b192e] shadow-2xl">
          <div className="flex items-center justify-between border-b border-[#162b49] px-3 py-1.5 text-[10px] uppercase tracking-wider text-slate-400">
            <span>Global Location Results (Free Geocoding)</span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-slate-400 hover:text-slate-200"
            >
              Close
            </button>
          </div>
          {searchError && (
            <div className="border-b border-[#162b49] bg-amber-950/30 px-3 py-1.5 text-[11px] text-amber-200">
              {searchError}
            </div>
          )}
          <ul className="divide-y divide-[#132642]">
            {combinedResults.map((loc) => (
              <li key={loc.id}>
                <button
                  type="button"
                  onClick={() => {
                    onSelectLocation(loc);
                    setQuery(loc.name);
                    setOpen(false);
                  }}
                  className="flex w-full items-start gap-2.5 px-3 py-2 text-left transition hover:bg-[#112543]"
                >
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-400" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-medium text-slate-100">
                      {loc.name}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {loc.category} · {loc.latitude.toFixed(2)}, {loc.longitude.toFixed(2)} ·{" "}
                      {loc.source}
                    </div>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};
