import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import PlaceInput from "./components/PlaceInput";
import { FlightEngine, type FlightInfo } from "./lib/flightEngine";
import { PLACES, findPlace, haversineKm, type Place } from "./data/places";

const PRESETS: { label: string; from: string; to: string }[] = [
  { label: "India → New York", from: "India", to: "New York" },
  { label: "London → Sydney", from: "London", to: "Sydney" },
  { label: "Brazil → Japan", from: "Brazil", to: "Japan" },
  { label: "Dubai → Cape Town", from: "Dubai", to: "Cape Town" },
  { label: "Los Angeles → Tokyo", from: "Los Angeles", to: "Tokyo" },
  { label: "Canada → Australia", from: "Canada", to: "Australia" },
];

const WORLD_TOUR = ["India", "Dubai", "London", "New York", "Brazil", "Cape Town", "Sydney", "Tokyo"];

function fmtKm(km: number) {
  return `${Math.round(km).toLocaleString()} km`;
}
function fmtDur(min: number) {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return `${h}h ${String(m).padStart(2, "0")}m`;
}

export default function App() {
  const containerRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<FlightEngine | null>(null);

  const [ready, setReady] = useState(false);
  const [from, setFrom] = useState<Place | null>(() => findPlace("India", "country") ?? null);
  const [to, setTo] = useState<Place | null>(() => findPlace("New York", "city") ?? null);
  const [info, setInfo] = useState<FlightInfo | null>(null);
  const [paused, setPaused] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [follow, setFollow] = useState(false);
  const [autoRotate, setAutoRotate] = useState(true);
  const [showNames, setShowNames] = useState(false);
  const [hoverName, setHoverName] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [tripLabel, setTripLabel] = useState<string | null>(null);

  // keep latest state accessible to the (once-created) engine callbacks
  const fromRef = useRef(from);
  const toRef = useRef(to);
  fromRef.current = from;
  toRef.current = to;

  const handleCountryClick = useCallback((name: string, centroid: [number, number]) => {
    const place = findPlace(name, "country");
    engineRef.current?.focus(centroid[1], centroid[0], 1.3, 900);
    if (!place) return;
    const f = fromRef.current;
    const t = toRef.current;
    if (!f || (f && t)) {
      setFrom(place);
      setTo(null);
    } else if (place.id !== f.id) {
      setTo(place);
    }
  }, []);
  const clickRef = useRef(handleCountryClick);
  clickRef.current = handleCountryClick;

  // create engine
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    let engine: FlightEngine | null = null;
    const timer = setTimeout(() => {
      engine = new FlightEngine(el, {
        onCountryClick: (name, f) => clickRef.current(name, f.centroid),
        onCountryHover: setHoverName,
        onFlight: setInfo,
        onReady: () => setReady(true),
      });
      engineRef.current = engine;
      engine.setSelection(fromRef.current?.country ?? null, toRef.current?.country ?? null);
    }, 60);
    return () => {
      clearTimeout(timer);
      engine?.dispose();
      engineRef.current = null;
    };
  }, []);

  // highlight selected countries
  useEffect(() => {
    engineRef.current?.setSelection(from?.country ?? null, to?.country ?? null);
  }, [from, to, ready]);

  useEffect(() => engineRef.current?.setSpeed(speed), [speed, ready]);
  useEffect(() => engineRef.current?.setFollow(follow), [follow, ready]);
  useEffect(() => engineRef.current?.setAutoRotate(autoRotate), [autoRotate, ready]);
  useEffect(() => engineRef.current?.setShowNames(showNames), [showNames, ready]);
  useEffect(() => engineRef.current?.setPaused(paused), [paused, ready]);

  const flying = !!info && info.status !== "done";

  const launch = useCallback((stops: Place[], label: string | null) => {
    const e = engineRef.current;
    if (!e) return;
    setPaused(false);
    setAutoRotate(false);
    setTripLabel(label);
    e.setPaused(false);
    e.setAutoRotate(false);
    e.startTrip(stops);
  }, []);

  const fly = () => {
    if (from && to) launch([from, to], null);
  };

  const runPreset = (p: (typeof PRESETS)[number]) => {
    const a = PLACES.find((x) => x.name === p.from);
    const b = PLACES.find((x) => x.name === p.to);
    if (!a || !b) return;
    setFrom(a);
    setTo(b);
    launch([a, b], null);
  };

  const runTour = () => {
    const stops = WORLD_TOUR.map((n) => PLACES.find((p) => p.name === n)).filter(Boolean) as Place[];
    setFrom(stops[0]);
    setTo(stops[stops.length - 1]);
    launch(stops, "World tour");
  };

  const reset = () => {
    engineRef.current?.clearTrip();
    setTripLabel(null);
    setPaused(false);
    setInfo(null);
    engineRef.current?.resetView();
    setAutoRotate(true);
  };

  const swap = () => {
    setFrom(to);
    setTo(from);
  };

  const preview = useMemo(() => {
    if (!from || !to) return null;
    const d = haversineKm(from, to);
    return { d, t: (d / 870) * 60 + 25 };
  }, [from, to]);

  const statusLabel = info
    ? info.status === "flying"
      ? "In flight"
      : info.status === "paused"
        ? "Paused"
        : info.status === "layover"
          ? "Landed"
          : "Trip complete"
    : "";

  return (
    <div className="space-bg relative h-full w-full select-none overflow-hidden text-white">
      {/* 3D globe */}
      <div ref={containerRef} className="absolute inset-0 cursor-grab active:cursor-grabbing" />

      {/* loading */}
      {!ready && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-[#02050d]">
          <div className="text-6xl plane-bob">✈️</div>
          <div className="mt-5 text-lg font-semibold tracking-wide">Preparing flight deck…</div>
          <div className="mt-1 text-sm text-slate-400">Building 3D world with every country</div>
          <div className="mt-6 h-1.5 w-56 overflow-hidden rounded-full bg-white/10">
            <div className="h-full w-1/2 animate-pulse rounded-full bg-gradient-to-r from-sky-400 to-indigo-400" />
          </div>
        </div>
      )}

      {/* title */}
      <div className="pointer-events-none absolute left-1/2 top-4 z-10 hidden -translate-x-1/2 text-center md:block">
        <div className="text-[11px] font-semibold uppercase tracking-[0.35em] text-sky-300/80">Interactive 3D Globe</div>
        <div className="text-xl font-bold tracking-tight">SkyRoute · World Flight Tracker</div>
      </div>

      {/* control panel */}
      <div className="absolute left-3 top-3 z-20 w-[calc(100%-1.5rem)] max-w-[370px] sm:left-4 sm:top-4">
        <div className="glass rounded-2xl">
          <button
            onClick={() => setCollapsed((c) => !c)}
            className="flex w-full items-center justify-between px-4 py-3 text-left"
          >
            <span className="flex items-center gap-2.5">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-sky-400 to-indigo-500 text-lg shadow-lg shadow-sky-500/30">
                ✈️
              </span>
              <span>
                <span className="block text-sm font-bold leading-tight">Plan a flight</span>
                <span className="block text-[11px] text-slate-400">{PLACES.length} countries &amp; cities</span>
              </span>
            </span>
            <span className="text-slate-400">{collapsed ? "▾" : "▴"}</span>
          </button>

          {!collapsed && (
            <div className="thin-scroll max-h-[calc(100vh-7rem)] space-y-4 overflow-y-auto px-4 pb-4">
              <div className="space-y-3">
                <PlaceInput label="From" dot="#19c6ff" value={from} onChange={setFrom} placeholder="Country or city…" />
                <div className="flex justify-center">
                  <button
                    onClick={swap}
                    title="Swap"
                    className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-slate-300 transition hover:bg-white/10"
                  >
                    ⇅ Swap
                  </button>
                </div>
                <PlaceInput label="To" dot="#ff9a2e" value={to} onChange={setTo} placeholder="Country or city…" />
              </div>

              {preview && (
                <div className="grid grid-cols-2 gap-2 text-center">
                  <div className="rounded-xl border border-white/5 bg-white/5 px-3 py-2">
                    <div className="text-[10px] uppercase tracking-widest text-slate-400">Distance</div>
                    <div className="text-sm font-semibold">{fmtKm(preview.d)}</div>
                  </div>
                  <div className="rounded-xl border border-white/5 bg-white/5 px-3 py-2">
                    <div className="text-[10px] uppercase tracking-widest text-slate-400">Flight time</div>
                    <div className="text-sm font-semibold">≈ {fmtDur(preview.t)}</div>
                  </div>
                </div>
              )}

              <button
                onClick={fly}
                disabled={!from || !to || !ready}
                className="w-full rounded-xl bg-gradient-to-r from-sky-500 to-indigo-500 py-3 text-sm font-bold shadow-lg shadow-sky-600/30 transition hover:brightness-110 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40"
              >
                ✈ {flying ? "Restart flight" : "Take off"}
              </button>

              <div>
                <div className="mb-2 text-[11px] font-semibold uppercase tracking-widest text-slate-400">Popular routes</div>
                <div className="flex flex-wrap gap-1.5">
                  {PRESETS.map((p) => (
                    <button
                      key={p.label}
                      onClick={() => runPreset(p)}
                      className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-slate-200 transition hover:border-sky-400/50 hover:bg-sky-400/10"
                    >
                      {p.label}
                    </button>
                  ))}
                  <button
                    onClick={runTour}
                    className="rounded-full border border-amber-300/30 bg-amber-300/10 px-3 py-1.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-300/20"
                  >
                    🌍 World tour (8 stops)
                  </button>
                </div>
              </div>

              <div className="space-y-3 border-t border-white/10 pt-4">
                <div>
                  <div className="mb-1 flex items-center justify-between text-[11px] font-semibold uppercase tracking-widest text-slate-400">
                    <span>Flight speed</span>
                    <span className="text-sky-300">{speed.toFixed(1)}×</span>
                  </div>
                  <input
                    type="range"
                    min={0.25}
                    max={4}
                    step={0.25}
                    value={speed}
                    onChange={(e) => setSpeed(parseFloat(e.target.value))}
                    className="w-full"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <Toggle label="Follow plane" on={follow} onClick={() => setFollow((v) => !v)} />
                  <Toggle label="Auto-rotate" on={autoRotate} onClick={() => setAutoRotate((v) => !v)} />
                  <Toggle label="Country names" on={showNames} onClick={() => setShowNames((v) => !v)} />
                  <button
                    onClick={reset}
                    className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-slate-200 transition hover:bg-white/10"
                  >
                    ⟲ Reset view
                  </button>
                </div>
                <p className="text-[11px] leading-relaxed text-slate-500">
                  Drag to rotate · scroll to zoom · hover a country for its name · click countries to set From / To.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* hover chip */}
      {hoverName && (
        <div className="pointer-events-none absolute right-4 top-4 z-10 rounded-full border border-amber-200/30 bg-black/50 px-4 py-1.5 text-sm font-semibold text-amber-100 backdrop-blur">
          📍 {hoverName}
        </div>
      )}

      {/* flight HUD */}
      {info && (
        <div className="absolute bottom-3 left-1/2 z-20 w-[calc(100%-1.5rem)] max-w-3xl -translate-x-1/2 sm:bottom-5">
          <div className="glass rounded-2xl p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-3">
                <span className="text-2xl plane-bob">✈️</span>
                <div className="min-w-0">
                  <div className="truncate text-base font-bold">
                    <span style={{ color: info.color }}>{info.from.name}</span>
                    <span className="mx-2 text-slate-500">→</span>
                    {info.to.name}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {tripLabel ? `${tripLabel} · leg ${info.legIndex + 1}/${info.legCount} · ` : ""}
                    <span
                      className={
                        info.status === "flying"
                          ? "text-emerald-300"
                          : info.status === "paused"
                            ? "text-amber-300"
                            : "text-sky-300"
                      }
                    >
                      ● {statusLabel}
                    </span>
                  </div>
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => setPaused((p) => !p)}
                  disabled={info.status === "done"}
                  className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-semibold transition hover:bg-white/10 disabled:opacity-40"
                >
                  {paused ? "▶ Resume" : "⏸ Pause"}
                </button>
                <button
                  onClick={() => {
                    const stops =
                      tripLabel === "World tour"
                        ? (WORLD_TOUR.map((n) => PLACES.find((p) => p.name === n)).filter(Boolean) as Place[])
                        : from && to
                          ? [from, to]
                          : [];
                    if (stops.length > 1) launch(stops, tripLabel);
                  }}
                  className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-semibold transition hover:bg-white/10"
                >
                  ↻ Replay
                </button>
                <button
                  onClick={reset}
                  className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-semibold transition hover:bg-white/10"
                >
                  ✕ Clear
                </button>
              </div>
            </div>

            {/* progress */}
            <div className="relative mt-4 h-2 rounded-full bg-white/10">
              <div
                className="h-full rounded-full"
                style={{
                  width: `${info.progress * 100}%`,
                  background: `linear-gradient(90deg, transparent, ${info.color})`,
                  boxShadow: `0 0 14px ${info.color}`,
                }}
              />
              <div
                className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 text-base"
                style={{ left: `${info.progress * 100}%` }}
              >
                ✈️
              </div>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-6">
              <Stat label="Distance" value={fmtKm(info.distanceKm)} />
              <Stat label="Flown" value={fmtKm(info.flownKm)} />
              <Stat label="Altitude" value={`${info.altitudeKm.toFixed(1)} km`} />
              <Stat label="Speed" value={`${Math.round(info.speedKmh)} km/h`} />
              <Stat label="Elapsed" value={`${fmtDur(info.elapsedMin)}`} />
              <Stat label="Position" value={`${info.lat.toFixed(1)}°, ${info.lng.toFixed(1)}°`} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Toggle({ label, on, onClick }: { label: string; on: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center justify-between rounded-lg border px-3 py-2 transition ${
        on ? "border-sky-400/50 bg-sky-400/15 text-sky-100" : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"
      }`}
    >
      <span>{label}</span>
      <span
        className={`relative h-4 w-7 rounded-full transition ${on ? "bg-sky-400" : "bg-slate-600"}`}
      >
        <span
          className={`absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all ${on ? "left-[14px]" : "left-0.5"}`}
        />
      </span>
    </button>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-white/5 bg-white/5 px-2.5 py-2">
      <div className="text-[9px] uppercase tracking-widest text-slate-400">{label}</div>
      <div className="truncate text-[13px] font-semibold tabular-nums">{value}</div>
    </div>
  );
}
