"use client";

import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Compass,
  Gauge,
  Navigation,
  Plane,
  X,
} from "lucide-react";
import {
  formatCompassCardinal,
  kmhToKnots,
  metersToFeet,
  msToFpm,
  shortestAngleDiffDeg,
} from "@/lib/geo";
import type { FusedTarget } from "@/types/flight";

interface FlightCardProps {
  target: FusedTarget;
  headingDeg: number;
  pitchDeg: number;
  onClose: () => void;
  onClearManualLock?: () => void;
}

function formatIsoClock(iso: string | null): string {
  if (!iso) return "--:--";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "--:--";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function lockBadgeInfo(mode: FusedTarget["lockMode"]): {
  label: string;
  className: string;
} {
  switch (mode) {
    case "hybrid-adsb":
      return {
        label: "HYBRID ML + CV LOCK",
        className: "border-emerald-400/40 bg-emerald-500/20 text-emerald-300",
      };
    case "ml-adsb":
      return {
        label: "ML + ADS-B LOCK",
        className: "border-emerald-400/40 bg-emerald-500/20 text-emerald-300",
      };
    case "cv-adsb":
      return {
        label: "CV VISUAL LOCK",
        className: "border-emerald-400/40 bg-emerald-500/20 text-emerald-300",
      };
    case "cv-unmatched":
      return {
        label: "CV TRACK ONLY",
        className: "border-amber-400/40 bg-amber-500/20 text-amber-200",
      };
    default:
      return {
        label: "GPS + COMPASS PROJ",
        className: "border-cyan-400/40 bg-cyan-500/20 text-cyan-200",
      };
  }
}

export function FlightCard({
  target,
  headingDeg,
  pitchDeg,
  onClose,
  onClearManualLock,
}: FlightCardProps) {
  const badge = lockBadgeInfo(target.lockMode);

  // Unmatched visual CV lock card
  if (!target.flight) {
    return (
      <div className="pointer-events-auto mx-auto w-full max-w-lg rounded-3xl border border-amber-500/35 bg-slate-950/90 p-4 shadow-2xl backdrop-blur-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span
                className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold tracking-wider ${badge.className}`}
              >
                {badge.label}
              </span>
              {target.cvTrack && (
                <span className="font-mono text-[10px] text-slate-400">
                  CONF {Math.round(target.cvTrack.confidence * 100)}%
                </span>
              )}
            </div>
            <h2 className="mt-1.5 text-sm font-bold text-slate-100">
              Visual Target Locked (No Matching AviationStack Flight)
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              CV is tracking this moving sky object, but no live AviationStack flight with
              coordinates currently projects near this bearing. Try refreshing flights, widening
              search radius, or switching query scope in Settings.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              onClearManualLock?.();
              onClose();
            }}
            aria-label="Close flight card"
            className="rounded-full p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    );
  }

  const pf = target.flight;
  const f = pf.flight;
  const altFt = metersToFeet(pf.extrapolated.altitudeMeters);
  const speedKts = kmhToKnots(f.live.speedKmh);
  const vRateFpm = msToFpm(f.live.verticalSpeedMs);

  const dAz = shortestAngleDiffDeg(pf.azimuthDeg, headingDeg);
  const dEl = pf.elevationDeg - pitchDeg;

  const isClimbing = vRateFpm > 120;
  const isDescending = vRateFpm < -120;

  return (
    <div className="pointer-events-auto mx-auto w-full max-w-lg rounded-3xl border border-slate-700/80 bg-slate-950/92 p-4 shadow-2xl shadow-black/60 backdrop-blur-xl">
      {/* Header Row */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-lg font-bold tracking-tight text-white">
              {f.flightNumber}
            </span>
            {f.icaoCode && f.icaoCode !== f.flightNumber && (
              <span className="font-mono text-xs text-slate-400">{f.icaoCode}</span>
            )}
            <span
              className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold tracking-wider ${badge.className}`}
            >
              {badge.label}
            </span>
            {target.angularErrorDeg !== null && (
              <span className="font-mono text-[10px] text-emerald-300/80">
                Δ{target.angularErrorDeg.toFixed(1)}°
              </span>
            )}
          </div>
          <div className="truncate text-xs font-medium text-slate-300">
            {f.airline.name}
            {f.aircraft.iata || f.aircraft.icao || f.aircraft.registration ? (
              <span className="text-slate-400">
                {" "}
                ·{" "}
                {[f.aircraft.icao || f.aircraft.iata, f.aircraft.registration]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            ) : null}
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close flight details"
          className="rounded-full p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Off-Screen Aiming Guidance */}
      {!pf.inView && (
        <div className="mt-2.5 flex items-center justify-between rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-3 py-1.5 font-mono text-[11px] text-cyan-200">
          <span className="flex items-center gap-1.5">
            <Compass className="h-3.5 w-3.5 text-cyan-400" />
            AIM: Pan {Math.abs(Math.round(dAz))}° {dAz >= 0 ? "RIGHT" : "LEFT"} · Tilt{" "}
            {Math.abs(Math.round(dEl))}° {dEl >= 0 ? "UP" : "DOWN"}
          </span>
          <span className="text-cyan-400">
            {Math.round(pf.azimuthDeg)}° {formatCompassCardinal(pf.azimuthDeg)}
          </span>
        </div>
      )}

      {/* Origin -> Destination Route Banner */}
      <div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-2xl border border-slate-800/90 bg-slate-900/75 px-3.5 py-2.5">
        <div className="min-w-0">
          <div className="font-mono text-lg font-bold leading-none text-white">
            {f.departure.iata || f.departure.icao || "---"}
          </div>
          <div className="mt-1 truncate text-[11px] text-slate-400">
            {f.departure.airport || "Origin Unknown"}
          </div>
          <div className="mt-0.5 font-mono text-[10px] text-slate-500">
            DEP {formatIsoClock(f.departure.actual || f.departure.estimated || f.departure.scheduled)}
            {f.departure.terminal ? ` · T${f.departure.terminal}` : ""}
            {f.departure.gate ? ` G${f.departure.gate}` : ""}
          </div>
        </div>

        <div className="flex flex-col items-center px-1 text-cyan-400">
          <Plane className="h-4 w-4 rotate-45" />
          <span className="mt-0.5 font-mono text-[9px] uppercase tracking-widest text-slate-500">
            {f.flightStatus}
          </span>
        </div>

        <div className="min-w-0 text-right">
          <div className="font-mono text-lg font-bold leading-none text-white">
            {f.arrival.iata || f.arrival.icao || "---"}
          </div>
          <div className="mt-1 truncate text-[11px] text-slate-400">
            {f.arrival.airport || "Destination Unknown"}
          </div>
          <div className="mt-0.5 font-mono text-[10px] text-slate-500">
            ETA {formatIsoClock(f.arrival.estimated || f.arrival.scheduled)}
            {f.arrival.delayMinutes && f.arrival.delayMinutes > 0 ? (
              <span className="ml-1 text-amber-400">+{f.arrival.delayMinutes}m</span>
            ) : null}
          </div>
        </div>
      </div>

      {/* Live Telemetry Strip */}
      <div className="mt-3 grid grid-cols-4 gap-2">
        <div className="rounded-xl border border-slate-800/80 bg-slate-900/60 px-2.5 py-2">
          <div className="font-mono text-[9px] uppercase tracking-wider text-slate-400">
            Altitude
          </div>
          <div className="mt-0.5 font-mono text-xs font-bold text-slate-100">
            {altFt.toLocaleString()} ft
          </div>
          <div className="font-mono text-[9px] text-slate-500">
            {Math.round(pf.extrapolated.altitudeMeters).toLocaleString()} m
          </div>
        </div>

        <div className="rounded-xl border border-slate-800/80 bg-slate-900/60 px-2.5 py-2">
          <div className="flex items-center gap-1 font-mono text-[9px] uppercase tracking-wider text-slate-400">
            <Gauge className="h-2.5 w-2.5" />
            Speed
          </div>
          <div className="mt-0.5 font-mono text-xs font-bold text-slate-100">
            {speedKts} kts
          </div>
          <div className="font-mono text-[9px] text-slate-500">
            {Math.round(f.live.speedKmh)} km/h
          </div>
        </div>

        <div className="rounded-xl border border-slate-800/80 bg-slate-900/60 px-2.5 py-2">
          <div className="flex items-center gap-1 font-mono text-[9px] uppercase tracking-wider text-slate-400">
            <Navigation className="h-2.5 w-2.5" />
            Heading
          </div>
          <div className="mt-0.5 font-mono text-xs font-bold text-slate-100">
            {Math.round(f.live.directionDeg)}° {formatCompassCardinal(f.live.directionDeg)}
          </div>
          <div className="flex items-center gap-0.5 font-mono text-[9px] text-slate-500">
            {isClimbing ? (
              <ArrowUpRight className="h-3 w-3 text-emerald-400" />
            ) : isDescending ? (
              <ArrowDownRight className="h-3 w-3 text-amber-400" />
            ) : (
              <ArrowRight className="h-3 w-3 text-slate-500" />
            )}
            {vRateFpm >= 0 ? "+" : ""}
            {vRateFpm} fpm
          </div>
        </div>

        <div className="rounded-xl border border-slate-800/80 bg-slate-900/60 px-2.5 py-2">
          <div className="font-mono text-[9px] uppercase tracking-wider text-slate-400">
            Range / El
          </div>
          <div className="mt-0.5 font-mono text-xs font-bold text-cyan-300">
            {pf.slantRangeKm.toFixed(1)} km
          </div>
          <div className="font-mono text-[9px] text-slate-500">
            EL {pf.elevationDeg >= 0 ? "+" : ""}
            {pf.elevationDeg.toFixed(1)}°
          </div>
        </div>
      </div>

      {/* Footer Metadata */}
      {(f.aircraft.icao24 || f.codeshared?.flightIata) && (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-2 font-mono text-[10px] text-slate-500">
          {f.aircraft.icao24 && <span>ICAO24: {f.aircraft.icao24.toUpperCase()}</span>}
          {f.codeshared?.flightIata && (
            <span>
              Codeshare: {f.codeshared.airlineName ?? ""} {f.codeshared.flightIata}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
