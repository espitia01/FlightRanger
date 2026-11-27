"use client";

import { useState } from "react";
import {
  BrainCircuit,
  Compass,
  Eye,
  MapPin,
  Plane,
  Radar,
  RefreshCw,
  RotateCcw,
  Sliders,
  X,
} from "lucide-react";
import { PolarRadar } from "@/components/PolarRadar";
import { metersToFeet } from "@/lib/geo";
import type { MlDetectorStatus } from "@/lib/cv/mlDetector";
import type {
  CalibrationSettings,
  FlightQueryScope,
  FlightsApiMeta,
  FusedTarget,
  ObserverLocation,
  UnlocatedFlightSummary,
} from "@/types/flight";

interface ControlDrawerProps {
  openTab: "flights" | "settings" | null;
  onChangeTab: (tab: "flights" | "settings" | null) => void;
  settings: CalibrationSettings;
  onUpdateSettings: (patch: Partial<CalibrationSettings>) => void;
  observer: ObserverLocation | null;
  onSetManualLocation: (lat: number, lon: number) => void;
  targets: FusedTarget[];
  unlocatedFlights: UnlocatedFlightSummary[];
  meta: FlightsApiMeta | null;
  headingDeg: number;
  horizontalFovDeg: number;
  selectedTargetId: string | null;
  onSelectTarget: (targetId: string) => void;
  onRefreshFlights: (force?: boolean) => void;
  isFetchingFlights: boolean;
  sessionApiCalls: number;
  mlStatus: MlDetectorStatus;
  mlError: string | null;
  hasLiveSensors: boolean;
  onClearManualLock: () => void;
}

export function ControlDrawer({
  openTab,
  onChangeTab,
  settings,
  onUpdateSettings,
  observer,
  onSetManualLocation,
  targets,
  unlocatedFlights,
  meta,
  headingDeg,
  horizontalFovDeg,
  selectedTargetId,
  onSelectTarget,
  onRefreshFlights,
  isFetchingFlights,
  sessionApiCalls,
  mlStatus,
  mlError,
  hasLiveSensors,
  onClearManualLock,
}: ControlDrawerProps) {
  const [latDraft, setLatDraft] = useState("");
  const [lonDraft, setLonDraft] = useState("");

  if (!openTab) return null;

  const liveFlightTargets = targets
    .filter((t) => t.flight !== null)
    .sort(
      (a, b) =>
        (a.flight?.slantRangeKm ?? Infinity) - (b.flight?.slantRangeKm ?? Infinity)
    );

  const handleApplyGps = () => {
    const lat = Number(latDraft);
    const lon = Number(lonDraft);
    if (
      Number.isFinite(lat) &&
      Number.isFinite(lon) &&
      lat >= -90 &&
      lat <= 90 &&
      lon >= -180 &&
      lon <= 180
    ) {
      onSetManualLocation(lat, lon);
      setLatDraft("");
      setLonDraft("");
    }
  };

  return (
    <div className="pointer-events-auto fixed inset-0 z-40 flex justify-end bg-slate-950/55 backdrop-blur-sm">
      <div
        className="flex-1"
        onClick={() => onChangeTab(null)}
        aria-hidden="true"
      />

      <aside className="flex h-full w-full max-w-sm flex-col border-l border-slate-800 bg-slate-950/95 shadow-2xl">
        {/* Drawer Header Tabs */}
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
          <div className="flex items-center gap-1 rounded-xl bg-slate-900 p-1">
            <button
              type="button"
              onClick={() => onChangeTab("flights")}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                openTab === "flights"
                  ? "bg-cyan-500/20 text-cyan-300"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Radar className="h-3.5 w-3.5" />
              Sky Radar ({liveFlightTargets.length})
            </button>
            <button
              type="button"
              onClick={() => onChangeTab("settings")}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                openTab === "settings"
                  ? "bg-cyan-500/20 text-cyan-300"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Sliders className="h-3.5 w-3.5" />
              CV &amp; Sensors
            </button>
          </div>

          <button
            type="button"
            onClick={() => onChangeTab(null)}
            aria-label="Close drawer"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4">
          {openTab === "flights" ? (
            <>
              {/* Polar Radar */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-3">
                <PolarRadar
                  targets={targets}
                  headingDeg={headingDeg}
                  horizontalFovDeg={horizontalFovDeg}
                  radiusKm={settings.radiusKm}
                  selectedTargetId={selectedTargetId}
                  onSelectTarget={(id) => {
                    onSelectTarget(id);
                    onChangeTab(null);
                  }}
                />
              </div>

              {/* GPS Narrowing & Airport Hub Selector */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-3.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                    <MapPin className="h-3.5 w-3.5 text-emerald-400" />
                    GPS Search Narrowing
                  </div>
                  <button
                    type="button"
                    onClick={() => onRefreshFlights(true)}
                    disabled={isFetchingFlights}
                    className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2 py-1 font-mono text-[10px] text-cyan-300 transition hover:border-cyan-500/50 disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`h-3 w-3 ${isFetchingFlights ? "animate-spin" : ""}`}
                    />
                    Force Refresh
                  </button>
                </div>

                {observer ? (
                  <p className="mt-1.5 font-mono text-[11px] text-slate-400">
                    {observer.latitude.toFixed(4)}°, {observer.longitude.toFixed(4)}° ·{" "}
                    {observer.source === "gps" ? "Live GPS" : "Manual"} · Radius{" "}
                    {settings.radiusKm} km
                  </p>
                ) : (
                  <p className="mt-1.5 text-xs text-amber-300">Waiting for GPS lock...</p>
                )}

                {meta && meta.nearestAirports.length > 0 && (
                  <div className="mt-2.5">
                    <div className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-slate-500">
                      Target Hub (Click to switch corridor)
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ airportOverride: "" })}
                        className={`rounded-lg border px-2 py-1 font-mono text-[10px] font-semibold transition ${
                          settings.airportOverride === ""
                            ? "border-cyan-400 bg-cyan-500/20 text-cyan-200"
                            : "border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        AUTO ({meta.nearestAirports[0].iata})
                      </button>
                      {meta.nearestAirports.slice(0, 4).map((ap) => (
                        <button
                          key={ap.iata}
                          type="button"
                          onClick={() => onUpdateSettings({ airportOverride: ap.iata })}
                          className={`rounded-lg border px-2 py-1 font-mono text-[10px] font-semibold transition ${
                            settings.airportOverride === ap.iata
                              ? "border-cyan-400 bg-cyan-500/20 text-cyan-200"
                              : "border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200"
                          }`}
                        >
                          {ap.iata} {ap.distanceKm != null ? `${Math.round(ap.distanceKm)}km` : ""}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {meta && (
                  <div className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1 border-t border-slate-800 pt-2 font-mono text-[10px] text-slate-400">
                    <span>Fetched: {meta.totalFetched}</span>
                    <span>With GPS: {meta.withLiveTelemetry}</span>
                    <span>In Range: {meta.withinRadius}</span>
                    <span>API Calls: {sessionApiCalls}</span>
                  </div>
                )}
              </div>

              {/* Live Flights List */}
              <div>
                <h3 className="mb-2 font-mono text-[10px] font-semibold uppercase tracking-widest text-slate-400">
                  Live Airborne Flights In Range
                </h3>

                {liveFlightTargets.length === 0 ? (
                  <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-4 text-xs text-slate-400">
                    No airborne flights with live GPS coordinates found within{" "}
                    {settings.radiusKm} km. Try expanding search radius, choosing another nearby
                    airport chip above, or switching query scope to Combined.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {liveFlightTargets.map((target) => {
                      const pf = target.flight;
                      if (!pf) return null;
                      const f = pf.flight;
                      const isSelected = target.id === selectedTargetId;
                      const isFused =
                        target.lockMode === "hybrid-adsb" ||
                        target.lockMode === "ml-adsb" ||
                        target.lockMode === "cv-adsb";

                      return (
                        <button
                          key={target.id}
                          type="button"
                          onClick={() => {
                            onSelectTarget(target.id);
                            onChangeTab(null);
                          }}
                          className={`flex w-full items-center justify-between rounded-2xl border p-3 text-left transition ${
                            isSelected
                              ? "border-cyan-400/70 bg-cyan-500/15"
                              : "border-slate-800 bg-slate-900/60 hover:border-slate-700"
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <Plane className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
                              <span className="font-mono text-xs font-bold text-white">
                                {f.flightNumber}
                              </span>
                              <span className="truncate text-[11px] text-slate-400">
                                {f.airline.name}
                              </span>
                            </div>
                            <div className="mt-1 font-mono text-[11px] text-slate-300">
                              {f.departure.iata ?? "---"} → {f.arrival.iata ?? "---"}
                              <span className="ml-2 text-slate-500">
                                {metersToFeet(pf.extrapolated.altitudeMeters).toLocaleString()} ft
                              </span>
                            </div>
                          </div>

                          <div className="ml-2 shrink-0 text-right font-mono">
                            <div className="text-xs font-semibold text-cyan-300">
                              {pf.slantRangeKm.toFixed(1)} km
                            </div>
                            <div
                              className={`text-[10px] ${
                                isFused ? "text-emerald-400" : "text-slate-500"
                              }`}
                            >
                              {isFused ? "CV LOCK" : `EL ${Math.round(pf.elevationDeg)}°`}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Active flights returned without live coords */}
              {unlocatedFlights.length > 0 && (
                <div className="rounded-2xl border border-amber-500/25 bg-amber-500/5 p-3">
                  <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                    Active Near Hub Without Live GPS ({unlocatedFlights.length})
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                    AviationStack returned these active flights with{" "}
                    <code className="text-amber-200">live: null</code> (common on the Free
                    tier or when ADS-B feed is unavailable for a route), so they cannot be
                    projected into 3D sky space.
                  </p>
                  <div className="mt-2 max-h-40 space-y-1.5 overflow-y-auto pr-1">
                    {unlocatedFlights.slice(0, 12).map((u) => (
                      <div
                        key={u.id}
                        className="flex items-center justify-between rounded-lg bg-slate-900/70 px-2.5 py-1.5 font-mono text-[10px]"
                      >
                        <span className="truncate text-slate-200">
                          {u.flightNumber} · {u.airlineName}
                        </span>
                        <span className="ml-2 shrink-0 text-slate-400">
                          {u.departureIata ?? "---"}→{u.arrivalIata ?? "---"}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <>
              {/* Computer Vision Controls */}
              <section className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/50 p-3.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-100">
                  <Eye className="h-4 w-4 text-emerald-400" />
                  Hybrid Computer Vision Engine
                </div>

                <label className="flex cursor-pointer items-center justify-between">
                  <div>
                    <div className="text-xs font-medium text-slate-200">
                      Sky-Contrast &amp; NCC Tracker
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Tracks small high-altitude specks &amp; tap-to-lock templates
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.cvEnabled}
                    onChange={(e) => onUpdateSettings({ cvEnabled: e.target.checked })}
                    className="h-4 w-4 accent-cyan-400"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-medium text-slate-200">
                      <BrainCircuit className="h-3.5 w-3.5 text-cyan-400" />
                      TF.js Neural Airplane Detector
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {mlStatus === "loading"
                        ? "Downloading MobileNet COCO-SSD model..."
                        : mlStatus === "ready"
                        ? "Neural detector ready (hybrid fusion active)"
                        : mlStatus === "error"
                        ? mlError ?? "Model load error"
                        : "Lazy-loads TensorFlow.js for closer aircraft silhouettes"}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.mlEnabled}
                    onChange={(e) => onUpdateSettings({ mlEnabled: e.target.checked })}
                    className="h-4 w-4 accent-cyan-400"
                  />
                </label>

                <div>
                  <div className="mb-1 flex justify-between font-mono text-[11px]">
                    <span className="text-slate-400">CV Sensitivity</span>
                    <span className="text-cyan-300">
                      {Math.round(settings.cvSensitivity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.15}
                    max={0.95}
                    step={0.05}
                    value={settings.cvSensitivity}
                    onChange={(e) =>
                      onUpdateSettings({ cvSensitivity: Number(e.target.value) })
                    }
                    className="ranger-slider w-full"
                  />
                </div>

                <label className="flex cursor-pointer items-center justify-between">
                  <span className="text-xs text-slate-300">
                    Show Live CV Saliency Mask PiP
                  </span>
                  <input
                    type="checkbox"
                    checked={settings.showCvDebug}
                    onChange={(e) => onUpdateSettings({ showCvDebug: e.target.checked })}
                    className="h-4 w-4 accent-cyan-400"
                  />
                </label>

                <button
                  type="button"
                  onClick={onClearManualLock}
                  className="w-full rounded-xl border border-slate-700 bg-slate-800/80 py-1.5 text-xs font-medium text-slate-200 transition hover:border-amber-400/50 hover:text-amber-200"
                >
                  Clear Manual Visual Lock
                </button>
              </section>

              {/* Sensor & Compass Calibration */}
              <section className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/50 p-3.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-100">
                    <Compass className="h-4 w-4 text-cyan-400" />
                    Compass &amp; Optical Calibration
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        headingOffsetDeg: 0,
                        pitchOffsetDeg: 0,
                        verticalFovDeg: 60,
                      })
                    }
                    className="flex items-center gap-1 text-[11px] text-slate-400 hover:text-cyan-300"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Reset
                  </button>
                </div>

                <label className="flex cursor-pointer items-center justify-between">
                  <div>
                    <div className="text-xs font-medium text-slate-200">
                      Manual Drag-to-Aim
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {hasLiveSensors
                        ? "Override live compass/gyro by dragging viewfinder"
                        : "Active automatically (no compass sensor detected)"}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.manualAim || !hasLiveSensors}
                    onChange={(e) => onUpdateSettings({ manualAim: e.target.checked })}
                    className="h-4 w-4 accent-cyan-400"
                  />
                </label>

                <div>
                  <div className="mb-1 flex justify-between font-mono text-[11px]">
                    <span className="text-slate-400">Heading Trim</span>
                    <span className="text-cyan-300">
                      {settings.headingOffsetDeg >= 0 ? "+" : ""}
                      {settings.headingOffsetDeg.toFixed(1)}°
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-45}
                    max={45}
                    step={0.5}
                    value={settings.headingOffsetDeg}
                    onChange={(e) =>
                      onUpdateSettings({ headingOffsetDeg: Number(e.target.value) })
                    }
                    className="ranger-slider w-full"
                  />
                </div>

                <div>
                  <div className="mb-1 flex justify-between font-mono text-[11px]">
                    <span className="text-slate-400">Pitch Trim</span>
                    <span className="text-cyan-300">
                      {settings.pitchOffsetDeg >= 0 ? "+" : ""}
                      {settings.pitchOffsetDeg.toFixed(1)}°
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-25}
                    max={25}
                    step={0.5}
                    value={settings.pitchOffsetDeg}
                    onChange={(e) =>
                      onUpdateSettings({ pitchOffsetDeg: Number(e.target.value) })
                    }
                    className="ranger-slider w-full"
                  />
                </div>

                <div>
                  <div className="mb-1 flex justify-between font-mono text-[11px]">
                    <span className="text-slate-400">Camera Vertical FOV</span>
                    <span className="text-cyan-300">{settings.verticalFovDeg}°</span>
                  </div>
                  <input
                    type="range"
                    min={40}
                    max={85}
                    step={1}
                    value={settings.verticalFovDeg}
                    onChange={(e) =>
                      onUpdateSettings({ verticalFovDeg: Number(e.target.value) })
                    }
                    className="ranger-slider w-full"
                  />
                </div>
              </section>

              {/* AviationStack Query & Quota Controls */}
              <section className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/50 p-3.5">
                <div className="text-xs font-semibold text-slate-100">
                  AviationStack Search &amp; Quota
                </div>

                <div>
                  <div className="mb-1 flex justify-between font-mono text-[11px]">
                    <span className="text-slate-400">GPS Filter Radius</span>
                    <span className="text-cyan-300">{settings.radiusKm} km</span>
                  </div>
                  <input
                    type="range"
                    min={25}
                    max={300}
                    step={5}
                    value={settings.radiusKm}
                    onChange={(e) =>
                      onUpdateSettings({ radiusKm: Number(e.target.value) })
                    }
                    className="ranger-slider w-full"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-slate-400">
                    Search Scope
                  </label>
                  <select
                    value={settings.scope}
                    onChange={(e) =>
                      onUpdateSettings({ scope: e.target.value as FlightQueryScope })
                    }
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 outline-none focus:border-cyan-400"
                  >
                    <option value="nearby_airports">
                      Nearest Hub Arrivals + Departures (2 API calls)
                    </option>
                    <option value="global_active">
                      Global Active Feed Filtered by GPS (1 API call)
                    </option>
                    <option value="combined">
                      Combined Hub + Global Overflights (3 API calls)
                    </option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-slate-400">
                    Auto-Refresh Interval
                  </label>
                  <select
                    value={settings.pollIntervalSec}
                    onChange={(e) =>
                      onUpdateSettings({
                        pollIntervalSec: Number(e.target.value) as 0 | 30 | 60,
                      })
                    }
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 outline-none focus:border-cyan-400"
                  >
                    <option value={0}>Manual Refresh Only (Preserves Quota)</option>
                    <option value={30}>Every 30 seconds</option>
                    <option value={60}>Every 60 seconds</option>
                  </select>
                </div>

                <div className="border-t border-slate-800 pt-2.5">
                  <div className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-slate-400">
                    Override GPS Coordinates
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      step="any"
                      placeholder={observer ? observer.latitude.toFixed(4) : "Latitude"}
                      value={latDraft}
                      onChange={(e) => setLatDraft(e.target.value)}
                      className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-slate-100 outline-none focus:border-cyan-400"
                    />
                    <input
                      type="number"
                      step="any"
                      placeholder={observer ? observer.longitude.toFixed(4) : "Longitude"}
                      value={lonDraft}
                      onChange={(e) => setLonDraft(e.target.value)}
                      className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-slate-100 outline-none focus:border-cyan-400"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleApplyGps}
                    className="mt-2 w-full rounded-xl border border-cyan-500/35 bg-cyan-500/15 py-1.5 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/25"
                  >
                    Apply Manual Coordinates
                  </button>
                </div>
              </section>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
