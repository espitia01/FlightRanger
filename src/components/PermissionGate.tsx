"use client";

import { useState } from "react";
import {
  Camera,
  Compass,
  Crosshair,
  MapPin,
  Radar,
  ShieldAlert,
} from "lucide-react";

interface PermissionGateProps {
  onLaunch: (manualGps?: { latitude: number; longitude: number }) => Promise<void>;
  isStarting: boolean;
  cameraError: string | null;
  gpsError: string | null;
  orientationNote: string | null;
}

export function PermissionGate({
  onLaunch,
  isStarting,
  cameraError,
  gpsError,
  orientationNote,
}: PermissionGateProps) {
  const [showManualGps, setShowManualGps] = useState(false);
  const [latInput, setLatInput] = useState("");
  const [lonInput, setLonInput] = useState("");
  const [inputError, setInputError] = useState<string | null>(null);

  const handlePrimaryClick = async () => {
    setInputError(null);
    if (showManualGps && latInput.trim() && lonInput.trim()) {
      const lat = Number(latInput);
      const lon = Number(lonInput);
      if (
        !Number.isFinite(lat) ||
        !Number.isFinite(lon) ||
        lat < -90 ||
        lat > 90 ||
        lon < -180 ||
        lon > 180
      ) {
        setInputError("Enter valid latitude (-90 to 90) and longitude (-180 to 180).");
        return;
      }
      await onLaunch({ latitude: lat, longitude: lon });
      return;
    }
    await onLaunch();
  };

  return (
    <div className="ranger-grid-bg relative flex h-dvh w-full flex-col items-center justify-center overflow-y-auto px-5 py-8">
      <div className="w-full max-w-md rounded-3xl border border-slate-800/90 bg-slate-950/85 p-6 shadow-2xl shadow-cyan-950/30 backdrop-blur-xl sm:p-8">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-cyan-500/30 bg-cyan-500/10 text-cyan-400">
            <Radar className="h-6 w-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-mono text-xl font-bold tracking-wider text-slate-50">
                RANGER
              </h1>
              <span className="rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold tracking-widest text-cyan-300">
                AR SKY CV
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Visual Aircraft Tracking &amp; Live Flight Telemetry
            </p>
          </div>
        </div>

        <p className="mb-6 text-sm leading-relaxed text-slate-300">
          Point your camera at the sky to visually lock onto passing aircraft. Ranger narrows
          the global airspace using your GPS location, projects live AviationStack flights onto
          your viewfinder, and fuses Computer Vision tracking to identify airline, flight
          number, route, altitude, and speed.
        </p>

        <div className="mb-6 space-y-2.5">
          <div className="flex items-start gap-3 rounded-2xl border border-slate-800/80 bg-slate-900/60 p-3">
            <Camera className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
            <div>
              <div className="text-xs font-semibold text-slate-200">Rear Sky Camera</div>
              <div className="text-[11px] text-slate-400">
                Live viewfinder for real-time sky-contrast &amp; TF.js aircraft tracking.
              </div>
            </div>
          </div>

          <div className="flex items-start gap-3 rounded-2xl border border-slate-800/80 bg-slate-900/60 p-3">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            <div>
              <div className="text-xs font-semibold text-slate-200">GPS Location Lock</div>
              <div className="text-[11px] text-slate-400">
                Narrows AviationStack flight search to nearby airports and overhead corridors.
              </div>
            </div>
          </div>

          <div className="flex items-start gap-3 rounded-2xl border border-slate-800/80 bg-slate-900/60 p-3">
            <Compass className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
            <div>
              <div className="text-xs font-semibold text-slate-200">
                Compass &amp; Gyroscope Fusion
              </div>
              <div className="text-[11px] text-slate-400">
                Aligns 3D sky elevation with your camera; CV lock compensates for compass drift.
              </div>
            </div>
          </div>
        </div>

        {(cameraError || gpsError || orientationNote || inputError) && (
          <div className="mb-5 space-y-1.5 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200">
            <div className="flex items-center gap-2 font-semibold text-amber-300">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              Sensor Notice
            </div>
            {cameraError && <p>{cameraError}</p>}
            {gpsError && <p>{gpsError}</p>}
            {orientationNote && <p>{orientationNote}</p>}
            {inputError && <p>{inputError}</p>}
          </div>
        )}

        <button
          type="button"
          onClick={handlePrimaryClick}
          disabled={isStarting}
          className="flex w-full items-center justify-center gap-2.5 rounded-2xl bg-cyan-400 px-5 py-3.5 text-sm font-bold text-slate-950 shadow-lg shadow-cyan-500/25 transition hover:bg-cyan-300 active:scale-[0.99] disabled:opacity-60"
        >
          <Crosshair className="h-4 w-4" />
          {isStarting ? "Requesting Camera & Sensors..." : "Open Sky Camera"}
        </button>

        <div className="mt-4 text-center">
          <button
            type="button"
            onClick={() => setShowManualGps((v) => !v)}
            className="text-xs text-slate-400 underline decoration-slate-600 underline-offset-4 transition hover:text-cyan-300"
          >
            {showManualGps ? "Use automatic device GPS instead" : "Enter manual GPS coordinates"}
          </button>
        </div>

        {showManualGps && (
          <div className="mt-3 grid grid-cols-2 gap-2.5 rounded-2xl border border-slate-800 bg-slate-900/70 p-3">
            <label className="block">
              <span className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-slate-400">
                Latitude
              </span>
              <input
                type="number"
                step="any"
                placeholder="37.6213"
                value={latInput}
                onChange={(e) => setLatInput(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 font-mono text-xs text-slate-100 outline-none focus:border-cyan-400"
              />
            </label>
            <label className="block">
              <span className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-slate-400">
                Longitude
              </span>
              <input
                type="number"
                step="any"
                placeholder="-122.3790"
                value={lonInput}
                onChange={(e) => setLonInput(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 font-mono text-xs text-slate-100 outline-none focus:border-cyan-400"
              />
            </label>
          </div>
        )}

        <p className="mt-5 text-center font-mono text-[10px] text-slate-500">
          Mobile browsers require HTTPS for camera, GPS, and compass access.
        </p>
      </div>
    </div>
  );
}
