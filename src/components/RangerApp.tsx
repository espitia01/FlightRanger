"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  BrainCircuit,
  Compass,
  Crosshair,
  MapPin,
  Radar,
  RefreshCw,
  Sliders,
  SwitchCamera,
  X,
} from "lucide-react";
import { ControlDrawer } from "@/components/ControlDrawer";
import { FlightCard } from "@/components/FlightCard";
import { PermissionGate } from "@/components/PermissionGate";
import { fuseCvTracksWithFlights, type FusionOutput } from "@/lib/cv/fusion";
import { MlAirplaneDetector, type MlDetectorStatus } from "@/lib/cv/mlDetector";
import { SkyTracker } from "@/lib/cv/skyTracker";
import {
  computeRelativeSkyVector,
  extrapolateFlightPosition,
  normalizeAngle360,
} from "@/lib/geo";
import { renderSkyHud } from "@/lib/hudRenderer";
import {
  applyCalibrationOffset,
  buildCameraBasisFromPose,
  deviceOrientationToCameraBasis,
  projectAzElToScreen,
  type CameraBasis,
} from "@/lib/orientation";
import type {
  CalibrationSettings,
  CvDetection,
  FlightsApiError,
  FlightsApiMeta,
  FlightsApiResponse,
  FusedTarget,
  ObserverLocation,
  ProjectedFlight,
  TrackedFlight,
  UnlocatedFlightSummary,
} from "@/types/flight";

interface DeviceOrientationWithWebkit extends DeviceOrientationEvent {
  webkitCompassHeading?: number;
}

interface DeviceOrientationConstructorWithPermission {
  requestPermission?: () => Promise<"granted" | "denied">;
}

const DEFAULT_SETTINGS: CalibrationSettings = {
  headingOffsetDeg: 0,
  pitchOffsetDeg: 0,
  verticalFovDeg: 60,
  radiusKm: 150,
  scope: "nearby_airports",
  airportOverride: "",
  pollIntervalSec: 0, // Manual default to protect AviationStack quota
  cvEnabled: true,
  mlEnabled: false, // Lazy-loaded on toggle
  cvSensitivity: 0.55,
  showCvDebug: false,
  manualAim: false,
};

function lerpBasis(prev: CameraBasis, next: CameraBasis, alpha: number): CameraBasis {
  const mix = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => {
    const x = a.x + (b.x - a.x) * alpha;
    const y = a.y + (b.y - a.y) * alpha;
    const z = a.z + (b.z - a.z) * alpha;
    const len = Math.hypot(x, y, z) || 1;
    return { x: x / len, y: y / len, z: z / len };
  };
  return {
    right: mix(prev.right, next.right),
    up: mix(prev.up, next.up),
    forward: mix(prev.forward, next.forward),
  };
}

export function RangerApp() {
  const [sessionActive, setSessionActive] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");

  const [cameraError, setCameraError] = useState<string | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [orientationNote, setOrientationNote] = useState<string | null>(null);
  const [apiError, setApiError] = useState<FlightsApiError | null>(null);
  const [bannerDismissed, setBannerDismissed] = useState(false);

  const [observer, setObserver] = useState<ObserverLocation | null>(null);
  const [flights, setFlights] = useState<TrackedFlight[]>([]);
  const [unlocatedFlights, setUnlocatedFlights] = useState<UnlocatedFlightSummary[]>([]);
  const [flightsMeta, setFlightsMeta] = useState<FlightsApiMeta | null>(null);
  const [isFetchingFlights, setIsFetchingFlights] = useState(false);
  const [sessionApiCalls, setSessionApiCalls] = useState(0);

  const [settings, setSettings] = useState<CalibrationSettings>(DEFAULT_SETTINGS);
  const [openDrawer, setOpenDrawer] = useState<"flights" | "settings" | null>(null);
  const [selectedTargetId, setSelectedTargetId] = useState<string | null>(null);

  // Throttled UI snapshot (updated ~6 Hz so React UI stays crisp without 60 FPS re-renders)
  const [hudTargets, setHudTargets] = useState<FusedTarget[]>([]);
  const [hudPose, setHudPose] = useState({ headingDeg: 0, pitchDeg: 28, aspect: 0.6 });
  const [hasLiveSensors, setHasLiveSensors] = useState(false);
  const [cvStats, setCvStats] = useState({ trackCount: 0, fusedCount: 0 });
  const [compassTrimSuggestion, setCompassTrimSuggestion] =
    useState<FusionOutput["compassTrimSuggestion"]>(null);
  const [mlStatus, setMlStatus] = useState<MlDetectorStatus>("idle");
  const [mlError, setMlError] = useState<string | null>(null);

  // Refs for 60 FPS video/CV/HUD pipeline
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hudCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const debugCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cvWorkCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const geoWatchIdRef = useRef<number | null>(null);

  const skyTrackerRef = useRef<SkyTracker | null>(null);
  const mlDetectorRef = useRef<MlAirplaneDetector | null>(null);
  const cvTracksRef = useRef<CvDetection[]>([]);
  const fusionAssocRef = useRef<Map<number, string>>(new Map());
  const latestTargetsRef = useRef<FusedTarget[]>([]);

  // Live orientation state in refs
  const rawSensorBasisRef = useRef<CameraBasis | null>(null);
  const smoothedBasisRef = useRef<CameraBasis>(buildCameraBasisFromPose(0, 28, 0));
  const manualPoseRef = useRef({ headingDeg: 0, pitchDeg: 28 });
  const hasLiveSensorsRef = useRef(false);

  // Sync latest React values into refs for RAF loop
  const observerRef = useRef<ObserverLocation | null>(null);
  const flightsRef = useRef<TrackedFlight[]>([]);
  const settingsRef = useRef<CalibrationSettings>(DEFAULT_SETTINGS);
  const selectedTargetIdRef = useRef<string | null>(null);

  useEffect(() => {
    observerRef.current = observer;
  }, [observer]);
  useEffect(() => {
    flightsRef.current = flights;
  }, [flights]);
  useEffect(() => {
    settingsRef.current = settings;
    skyTrackerRef.current?.setSensitivity(settings.cvSensitivity);
  }, [settings]);
  useEffect(() => {
    selectedTargetIdRef.current = selectedTargetId;
  }, [selectedTargetId]);

  const updateSettings = useCallback((patch: Partial<CalibrationSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
  }, []);

  const startCameraStream = useCallback(
    async (mode: "environment" | "user"): Promise<boolean> => {
      stopCameraStream();

      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          "Camera API unavailable. Make sure you are accessing Ranger over HTTPS (or localhost)."
        );
        return false;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
        streamRef.current = stream;
        setCameraError(null);
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        return true;
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : "Camera permission was denied or no camera was found.";
        setCameraError(`Unable to open camera: ${message}`);
        return false;
      }
    },
    [stopCameraStream]
  );

  // Attach active MediaStream once <video> mounts after leaving PermissionGate
  useEffect(() => {
    if (!sessionActive || !videoRef.current || !streamRef.current) return;
    if (videoRef.current.srcObject !== streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => {});
    }
  }, [sessionActive]);

  // Cleanup camera & geolocation watchers on unmount
  useEffect(() => {
    return () => {
      stopCameraStream();
      if (geoWatchIdRef.current !== null && typeof navigator !== "undefined") {
        navigator.geolocation.clearWatch(geoWatchIdRef.current);
      }
    };
  }, [stopCameraStream]);

  // Fetch flights from AviationStack proxy route
  const fetchFlights = useCallback(
    async (force = false) => {
      const obs = observerRef.current;
      if (!obs) return;

      const cur = settingsRef.current;
      setIsFetchingFlights(true);
      try {
        const params = new URLSearchParams({
          lat: obs.latitude.toFixed(5),
          lon: obs.longitude.toFixed(5),
          radiusKm: String(cur.radiusKm),
          scope: cur.scope,
        });
        if (cur.airportOverride) {
          params.set("airport", cur.airportOverride);
        }
        if (force) {
          params.set("force", "1");
        }

        const res = await fetch(`/api/flights?${params.toString()}`, {
          cache: "no-store",
        });
        const body = (await res.json()) as FlightsApiResponse | FlightsApiError;

        if (!res.ok) {
          setApiError(body as FlightsApiError);
          setBannerDismissed(false);
          return;
        }

        const okBody = body as FlightsApiResponse;
        setApiError(null);
        setFlights(okBody.flights);
        setUnlocatedFlights(okBody.unlocatedFlights);
        setFlightsMeta(okBody.meta);
        if (okBody.meta.apiCallsMade > 0) {
          setSessionApiCalls((c) => c + okBody.meta.apiCallsMade);
        }
      } catch (err) {
        setApiError({
          error: "NETWORK_ERROR",
          code: "UPSTREAM_ERROR",
          message:
            err instanceof Error ? err.message : "Failed to reach /api/flights endpoint.",
        });
        setBannerDismissed(false);
      } finally {
        setIsFetchingFlights(false);
      }
    },
    []
  );

  // Trigger initial & setting-driven fetch once we have an observer location
  const observerKey = observer
    ? `${observer.latitude.toFixed(2)},${observer.longitude.toFixed(2)}`
    : null;

  useEffect(() => {
    if (!sessionActive || !observerKey) return;
    fetchFlights(false);
  }, [
    sessionActive,
    observerKey,
    settings.radiusKm,
    settings.scope,
    settings.airportOverride,
    fetchFlights,
  ]);

  // Optional periodic auto-refresh
  useEffect(() => {
    if (!sessionActive || !observerKey || settings.pollIntervalSec <= 0) return;
    const id = window.setInterval(() => {
      fetchFlights(false);
    }, settings.pollIntervalSec * 1000);
    return () => window.clearInterval(id);
  }, [sessionActive, observerKey, settings.pollIntervalSec, fetchFlights]);

  // Listen to device compass & gyroscope events once session starts
  useEffect(() => {
    if (!sessionActive) return;

    const handleOrientation = (event: Event) => {
      const e = event as DeviceOrientationWithWebkit;
      if (e.beta == null || e.gamma == null) return;

      const screenOrientationDeg =
        typeof window.screen?.orientation?.angle === "number"
          ? window.screen.orientation.angle
          : 0;

      const converted = deviceOrientationToCameraBasis({
        alpha: e.alpha,
        beta: e.beta,
        gamma: e.gamma,
        webkitCompassHeading: e.webkitCompassHeading ?? null,
        screenOrientationDeg,
      });
      if (!converted) return;

      rawSensorBasisRef.current = converted.basis;
      if (!hasLiveSensorsRef.current) {
        hasLiveSensorsRef.current = true;
        setHasLiveSensors(true);
      }
    };

    window.addEventListener("deviceorientationabsolute", handleOrientation, true);
    window.addEventListener("deviceorientation", handleOrientation, true);
    return () => {
      window.removeEventListener("deviceorientationabsolute", handleOrientation, true);
      window.removeEventListener("deviceorientation", handleOrientation, true);
    };
  }, [sessionActive]);

  // Lazy-load TensorFlow.js COCO-SSD model only when enabled
  useEffect(() => {
    if (!sessionActive || !settings.mlEnabled) return;
    let cancelled = false;

    if (!mlDetectorRef.current) {
      mlDetectorRef.current = new MlAirplaneDetector();
    }

    setMlStatus("loading");
    setMlError(null);
    mlDetectorRef.current.ensureLoaded().then(() => {
      if (cancelled || !mlDetectorRef.current) return;
      const st = mlDetectorRef.current.getStatus();
      setMlStatus(st.status);
      setMlError(st.errorMessage);
    });

    return () => {
      cancelled = true;
    };
  }, [sessionActive, settings.mlEnabled]);

  // Main 60 FPS AR projection + CV tracking + Sensor Fusion + HUD rendering loop
  useEffect(() => {
    if (!sessionActive) return;

    if (!skyTrackerRef.current) {
      skyTrackerRef.current = new SkyTracker({
        width: 256,
        height: 144,
        sensitivity: settingsRef.current.cvSensitivity,
      });
    }

    if (!cvWorkCanvasRef.current) {
      const c = document.createElement("canvas");
      c.width = 256;
      c.height = 144;
      cvWorkCanvasRef.current = c;
    }

    const workCanvas = cvWorkCanvasRef.current;
    const workCtx = workCanvas.getContext("2d", { willReadFrequently: true });
    let debugImageData: ImageData | null = null;

    let rafId = 0;
    let lastCvMs = 0;
    let lastMlMs = 0;
    let lastUiSyncMs = 0;

    const tick = (nowPerf: number) => {
      rafId = window.requestAnimationFrame(tick);

      const canvas = hudCanvasRef.current;
      if (!canvas) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssW = canvas.clientWidth;
      const cssH = canvas.clientHeight;
      if (cssW <= 0 || cssH <= 0) return;

      const targetW = Math.round(cssW * dpr);
      const targetH = Math.round(cssH * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const curSettings = settingsRef.current;
      const aspect = cssW / cssH;

      // 1. Update camera optical basis (live smoothed sensors or manual drag aim)
      const useManual = curSettings.manualAim || !rawSensorBasisRef.current;
      let baseBasis: CameraBasis;
      if (useManual) {
        baseBasis = buildCameraBasisFromPose(
          manualPoseRef.current.headingDeg,
          manualPoseRef.current.pitchDeg,
          0
        );
        smoothedBasisRef.current = baseBasis;
      } else {
        smoothedBasisRef.current = lerpBasis(
          smoothedBasisRef.current,
          rawSensorBasisRef.current as CameraBasis,
          0.22
        );
        baseBasis = smoothedBasisRef.current;
      }

      const calibrated = applyCalibrationOffset(
        baseBasis,
        curSettings.headingOffsetDeg,
        curSettings.pitchOffsetDeg
      );

      // 2. Run Classical Sky CV Tracker at ~22 Hz on object-cover-aligned video crop
      const video = videoRef.current;
      if (
        curSettings.cvEnabled &&
        workCtx &&
        skyTrackerRef.current &&
        video &&
        video.readyState >= 2 &&
        video.videoWidth > 0 &&
        video.videoHeight > 0 &&
        nowPerf - lastCvMs >= 45
      ) {
        lastCvMs = nowPerf;

        // Match CSS object-cover crop so CV coords map 1:1 onto the visible viewport
        const vW = video.videoWidth;
        const vH = video.videoHeight;
        const videoAspect = vW / vH;
        let sx = 0;
        let sy = 0;
        let sw = vW;
        let sh = vH;
        if (videoAspect > aspect) {
          sw = vH * aspect;
          sx = (vW - sw) * 0.5;
        } else {
          sh = vW / aspect;
          sy = (vH - sh) * 0.5;
        }

        workCtx.drawImage(video, sx, sy, sw, sh, 0, 0, workCanvas.width, workCanvas.height);
        const frameData = workCtx.getImageData(0, 0, workCanvas.width, workCanvas.height);

        let debugRgba: Uint8ClampedArray | undefined;
        if (curSettings.showCvDebug && debugCanvasRef.current) {
          const dbgCtx = debugCanvasRef.current.getContext("2d");
          if (dbgCtx) {
            if (!debugImageData) {
              debugImageData = dbgCtx.createImageData(
                workCanvas.width,
                workCanvas.height
              );
            }
            debugRgba = debugImageData.data;
          }
        }

        cvTracksRef.current = skyTrackerRef.current.processFrame(
          frameData.data,
          nowPerf,
          debugRgba
        );

        if (debugRgba && debugImageData && debugCanvasRef.current) {
          const dbgCtx = debugCanvasRef.current.getContext("2d");
          dbgCtx?.putImageData(debugImageData, 0, 0);
        }

        // 3. Optional asynchronous TF.js ML Airplane Detection (~2.5 Hz)
        if (
          curSettings.mlEnabled &&
          mlDetectorRef.current &&
          nowPerf - lastMlMs >= 420
        ) {
          lastMlMs = nowPerf;
          mlDetectorRef.current.detectAirplanes(workCanvas, 0.22).then((boxes) => {
            if (boxes && boxes.length > 0) {
              skyTrackerRef.current?.ingestMlDetections(boxes);
            }
          });
        }
      } else if (!curSettings.cvEnabled && cvTracksRef.current.length > 0) {
        cvTracksRef.current = [];
      }

      // 4. Dead-reckon and project all AviationStack flights into 3D ENU + 2D screen space
      const obs = observerRef.current;
      const nowEpochMs = Date.now();
      const projectedFlights: ProjectedFlight[] = [];

      if (obs) {
        for (const flight of flightsRef.current) {
          const extrap = extrapolateFlightPosition(flight.live, nowEpochMs);
          const rel = computeRelativeSkyVector(
            obs,
            extrap.latitude,
            extrap.longitude,
            extrap.altitudeMeters,
            flight.live.directionDeg,
            flight.live.speedKmh,
            flight.live.verticalSpeedMs
          );

          // Skip flights deep below the horizon
          if (rel.elevationDeg < -4) continue;

          const proj = projectAzElToScreen(
            rel.azimuthDeg,
            rel.elevationDeg,
            calibrated.basis,
            curSettings.verticalFovDeg,
            aspect
          );

          // Project 1 second ahead to get apparent screen velocity for CV motion alignment
          const futureProj = projectAzElToScreen(
            normalizeAngle360(rel.azimuthDeg + rel.angularVelocityAzDegPerSec),
            Math.max(-89, Math.min(89, rel.elevationDeg + rel.angularVelocityElDegPerSec)),
            calibrated.basis,
            curSettings.verticalFovDeg,
            aspect
          );

          projectedFlights.push({
            flight,
            extrapolated: extrap,
            azimuthDeg: rel.azimuthDeg,
            elevationDeg: rel.elevationDeg,
            groundDistanceKm: rel.groundDistanceKm,
            slantRangeKm: rel.slantRangeKm,
            angularVelocityAzDegPerSec: rel.angularVelocityAzDegPerSec,
            angularVelocityElDegPerSec: rel.angularVelocityElDegPerSec,
            screenX: proj.screenX,
            screenY: proj.screenY,
            screenVx: proj.inFront && futureProj.inFront ? futureProj.screenX - proj.screenX : 0,
            screenVy: proj.inFront && futureProj.inFront ? futureProj.screenY - proj.screenY : 0,
            inFront: proj.inFront,
            inView: proj.inView,
            edgeAngleRad: proj.edgeAngleRad,
          });
        }
      }

      // 5. Fuse CV tracks + ML detections with projected flights
      const fusion = fuseCvTracksWithFlights({
        projectedFlights,
        cvTracks: curSettings.cvEnabled ? cvTracksRef.current : [],
        basis: calibrated.basis,
        verticalFovDeg: curSettings.verticalFovDeg,
        aspectRatio: aspect,
        previousAssociations: fusionAssocRef.current,
      });

      fusionAssocRef.current = fusion.associations;
      latestTargetsRef.current = fusion.targets;

      // 6. Render 60 FPS aerospace HUD canvas
      ctx.save();
      ctx.scale(dpr, dpr);
      renderSkyHud({
        ctx,
        width: cssW,
        height: cssH,
        basis: calibrated.basis,
        headingDeg: calibrated.headingDeg,
        pitchDeg: calibrated.pitchDeg,
        verticalFovDeg: curSettings.verticalFovDeg,
        targets: fusion.targets,
        selectedTargetId: selectedTargetIdRef.current,
        cvEnabled: curSettings.cvEnabled,
        timestampMs: nowPerf,
      });
      ctx.restore();

      // 7. Throttled React UI state sync (~6 Hz)
      if (nowPerf - lastUiSyncMs >= 165) {
        lastUiSyncMs = nowPerf;
        setHudTargets(fusion.targets);
        setHudPose({
          headingDeg: calibrated.headingDeg,
          pitchDeg: calibrated.pitchDeg,
          aspect,
        });
        setCompassTrimSuggestion(fusion.compassTrimSuggestion);

        let fusedCount = 0;
        for (const t of fusion.targets) {
          if (
            t.lockMode === "cv-adsb" ||
            t.lockMode === "ml-adsb" ||
            t.lockMode === "hybrid-adsb"
          ) {
            fusedCount++;
          }
        }
        setCvStats({
          trackCount: cvTracksRef.current.length,
          fusedCount,
        });
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [sessionActive]);

  // Launch camera, iOS orientation permission, and GPS in a single user gesture
  const handleLaunch = async (manualGps?: { latitude: number; longitude: number }) => {
    setIsStarting(true);
    setCameraError(null);
    setGpsError(null);
    setOrientationNote(null);

    try {
      // 1. iOS Safari requires DeviceOrientationEvent.requestPermission() inside user click
      if (typeof window !== "undefined" && "DeviceOrientationEvent" in window) {
        const DoeCtor =
          window.DeviceOrientationEvent as unknown as DeviceOrientationConstructorWithPermission;
        if (typeof DoeCtor.requestPermission === "function") {
          try {
            const perm = await DoeCtor.requestPermission();
            if (perm !== "granted") {
              setOrientationNote(
                "Compass permission was declined; manual drag-to-aim mode will be available."
              );
            }
          } catch {
            setOrientationNote(
              "Compass permission unavailable; using drag-to-aim fallback."
            );
          }
        }
      }

      // 2. Request rear sky camera
      const camOk = await startCameraStream(facingMode);
      if (!camOk) {
        setIsStarting(false);
        return;
      }

      // 3. Set manual GPS or start live Geolocation watcher
      if (manualGps) {
        setObserver({
          latitude: manualGps.latitude,
          longitude: manualGps.longitude,
          altitudeMeters: 15,
          accuracyMeters: null,
          source: "manual",
          updatedAt: Date.now(),
        });
      } else if (typeof navigator !== "undefined" && navigator.geolocation) {
        geoWatchIdRef.current = navigator.geolocation.watchPosition(
          (pos) => {
            setGpsError(null);
            setObserver({
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude,
              altitudeMeters: pos.coords.altitude ?? 15,
              accuracyMeters: pos.coords.accuracy ?? null,
              source: "gps",
              updatedAt: Date.now(),
            });
          },
          (err) => {
            setGpsError(
              `GPS unavailable (${err.message}). You can enter coordinates manually in CV & Sensors.`
            );
          },
          {
            enableHighAccuracy: true,
            maximumAge: 10_000,
            timeout: 15_000,
          }
        );
      } else {
        setGpsError("Geolocation is not supported by this browser. Enter coordinates in Settings.");
      }

      setSessionActive(true);
    } finally {
      setIsStarting(false);
    }
  };

  const handleToggleCamera = async () => {
    const next = facingMode === "environment" ? "user" : "environment";
    setFacingMode(next);
    skyTrackerRef.current?.reset();
    await startCameraStream(next);
  };

  // Pointer handling: Tap to select/CV-lock, or Drag to aim when in manual mode
  const dragStateRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    startHeading: number;
    startPitch: number;
  }>({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    startHeading: 0,
    startPitch: 28,
  });

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    dragStateRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      startHeading: manualPoseRef.current.headingDeg,
      startPitch: manualPoseRef.current.pitchDeg,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragStateRef.current;
    if (!drag.active) return;

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (Math.hypot(dx, dy) > 8) {
      drag.moved = true;
    }

    if (drag.moved && (settingsRef.current.manualAim || !hasLiveSensorsRef.current)) {
      const degPerPx = 0.22;
      manualPoseRef.current.headingDeg = normalizeAngle360(
        drag.startHeading - dx * degPerPx
      );
      manualPoseRef.current.pitchDeg = Math.max(
        -15,
        Math.min(88, drag.startPitch + dy * degPerPx)
      );
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragStateRef.current;
    drag.active = false;
    if (drag.moved) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const normX = (e.clientX - rect.left) / Math.max(1, rect.width);
    const normY = (e.clientY - rect.top) / Math.max(1, rect.height);

    // 1. Check if user tapped near an existing on-screen target
    let closestTarget: FusedTarget | null = null;
    let closestDist = 0.1; // ~10% of screen width/height tap radius

    for (const target of latestTargetsRef.current) {
      if (target.flight && !target.flight.inView && !target.cvTrack) continue;
      const d = Math.hypot(target.x - normX, target.y - normY);
      if (d < closestDist) {
        closestDist = d;
        closestTarget = target;
      }
    }

    if (closestTarget) {
      setSelectedTargetId(closestTarget.id);
      return;
    }

    // 2. Otherwise initiate a direct CV template visual lock on the tapped sky point
    if (settingsRef.current.cvEnabled && skyTrackerRef.current) {
      skyTrackerRef.current.requestManualLock(normX, normY);
      // Select the manual lock once it appears on the next CV cycle
      window.setTimeout(() => {
        const manualTarget = latestTargetsRef.current.find(
          (t) => t.cvTrack?.isManualLock
        );
        if (manualTarget) {
          setSelectedTargetId(manualTarget.id);
        }
      }, 90);
    } else {
      setSelectedTargetId(null);
    }
  };

  const handleApplyCompassSnap = () => {
    if (!compassTrimSuggestion) return;
    setSettings((prev) => ({
      ...prev,
      headingOffsetDeg: Math.max(
        -45,
        Math.min(45, Math.round((prev.headingOffsetDeg + compassTrimSuggestion.deltaAzDeg) * 2) / 2)
      ),
      pitchOffsetDeg: Math.max(
        -25,
        Math.min(25, Math.round((prev.pitchOffsetDeg + compassTrimSuggestion.deltaElDeg) * 2) / 2)
      ),
    }));
  };

  const handleSetManualLocation = (latitude: number, longitude: number) => {
    if (geoWatchIdRef.current !== null && typeof navigator !== "undefined") {
      navigator.geolocation.clearWatch(geoWatchIdRef.current);
      geoWatchIdRef.current = null;
    }
    setGpsError(null);
    setObserver({
      latitude,
      longitude,
      altitudeMeters: 15,
      accuracyMeters: null,
      source: "manual",
      updatedAt: Date.now(),
    });
  };

  if (!sessionActive) {
    return (
      <PermissionGate
        onLaunch={handleLaunch}
        isStarting={isStarting}
        cameraError={cameraError}
        gpsError={gpsError}
        orientationNote={orientationNote}
      />
    );
  }

  const selectedTarget =
    hudTargets.find((t) => t.id === selectedTargetId) ?? null;

  const horizontalFovDeg =
    (2 *
      Math.atan(
        Math.tan(((settings.verticalFovDeg * Math.PI) / 180) / 2) * hudPose.aspect
      ) *
      180) /
    Math.PI;

  const nearestHub = flightsMeta?.queriedAirports[0] ?? flightsMeta?.nearestAirports[0];

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-slate-950 select-none">
      {/* Live Rear Camera Feed */}
      <video
        ref={videoRef}
        playsInline
        muted
        autoPlay
        className="absolute inset-0 h-full w-full object-cover"
      />

      {/* 60 FPS Aerospace AR HUD + Tap/Drag Surface */}
      <canvas
        ref={hudCanvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => {
          dragStateRef.current.active = false;
        }}
        className="absolute inset-0 h-full w-full touch-none"
      />

      {/* Top Glass HUD Control Bar */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-center justify-between gap-2 px-3 pt-3 sm:px-4">
        <div className="pointer-events-auto flex items-center gap-2 rounded-2xl border border-slate-700/70 bg-slate-950/75 px-3 py-2 backdrop-blur-md">
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
            <span className="font-mono text-xs font-bold tracking-wider text-white">
              RANGER
            </span>
          </div>
          <span className="text-slate-700">|</span>
          <div className="flex items-center gap-1 font-mono text-[11px] text-slate-300">
            <MapPin className="h-3 w-3 text-cyan-400" />
            {nearestHub ? (
              <span>
                {nearestHub.iata}
                {nearestHub.distanceKm != null
                  ? ` · ${Math.round(nearestHub.distanceKm)}km`
                  : ""}
              </span>
            ) : observer ? (
              <span>
                {observer.latitude.toFixed(2)},{observer.longitude.toFixed(2)}
              </span>
            ) : (
              <span className="text-amber-300">NO GPS</span>
            )}
          </div>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => fetchFlights(true)}
            disabled={isFetchingFlights || !observer}
            title="Refresh live AviationStack flights"
            className="flex h-9 items-center gap-1.5 rounded-xl border border-slate-700/70 bg-slate-950/75 px-2.5 font-mono text-xs font-semibold text-cyan-300 backdrop-blur-md transition hover:border-cyan-400/60 disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isFetchingFlights ? "animate-spin" : ""}`}
            />
            <span className="hidden sm:inline">{flights.length}</span>
          </button>

          <button
            type="button"
            onClick={handleToggleCamera}
            title="Switch camera"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-700/70 bg-slate-950/75 text-slate-200 backdrop-blur-md transition hover:border-cyan-400/60"
          >
            <SwitchCamera className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setOpenDrawer("flights")}
            title="Sky radar and nearby flights"
            className="flex h-9 items-center gap-1.5 rounded-xl border border-slate-700/70 bg-slate-950/75 px-2.5 font-mono text-xs font-semibold text-slate-100 backdrop-blur-md transition hover:border-cyan-400/60"
          >
            <Radar className="h-4 w-4 text-cyan-400" />
            <span>{flights.length}</span>
          </button>

          <button
            type="button"
            onClick={() => setOpenDrawer("settings")}
            title="CV and sensor settings"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-700/70 bg-slate-950/75 text-slate-200 backdrop-blur-md transition hover:border-cyan-400/60"
          >
            <Sliders className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Secondary Status Strip (CV Mode, ML Status, Compass Auto-Snap Pill) */}
      <div className="pointer-events-none fixed inset-x-0 top-[116px] z-20 flex flex-col items-center gap-2 px-3">
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          <span className="rounded-full border border-slate-700/70 bg-slate-950/65 px-2.5 py-0.5 font-mono text-[10px] text-slate-300 backdrop-blur-md">
            CV {settings.cvEnabled ? `ON (${cvStats.trackCount} TRK · ${cvStats.fusedCount} LOCK)` : "OFF"}
          </span>

          {settings.mlEnabled && (
            <span className="flex items-center gap-1 rounded-full border border-cyan-500/40 bg-slate-950/70 px-2.5 py-0.5 font-mono text-[10px] text-cyan-300 backdrop-blur-md">
              <BrainCircuit className="h-3 w-3" />
              ML {mlStatus.toUpperCase()}
            </span>
          )}

          {(settings.manualAim || !hasLiveSensors) && (
            <span className="rounded-full border border-amber-500/40 bg-slate-950/70 px-2.5 py-0.5 font-mono text-[10px] text-amber-300 backdrop-blur-md">
              DRAG TO AIM
            </span>
          )}
        </div>

        {/* 1-Tap Compass Drift Auto-Calibration Suggestion from CV Lock */}
        {compassTrimSuggestion && (
          <button
            type="button"
            onClick={handleApplyCompassSnap}
            className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-emerald-400/50 bg-emerald-950/85 px-3 py-1 font-mono text-[11px] font-semibold text-emerald-200 shadow-lg backdrop-blur-md transition hover:bg-emerald-900/90"
          >
            <Compass className="h-3.5 w-3.5 text-emerald-400" />
            Snap Compass to {compassTrimSuggestion.flightNumber} (Δ{" "}
            {compassTrimSuggestion.deltaAzDeg >= 0 ? "+" : ""}
            {compassTrimSuggestion.deltaAzDeg}°)
          </button>
        )}

        {/* API / GPS Diagnostics Banner */}
        {!bannerDismissed && (apiError || gpsError) && (
          <div className="pointer-events-auto flex w-full max-w-md items-start justify-between gap-2 rounded-2xl border border-amber-500/40 bg-slate-950/90 px-3.5 py-2.5 text-xs text-amber-100 shadow-xl backdrop-blur-xl">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <div>
                <div className="font-mono text-[11px] font-bold text-amber-300">
                  {apiError
                    ? apiError.code === "MISSING_API_KEY"
                      ? "AviationStack API Key Required"
                      : `AviationStack (${apiError.code})`
                    : "GPS Location Notice"}
                </div>
                <p className="mt-0.5 text-[11px] leading-snug text-slate-300">
                  {apiError ? apiError.message : gpsError}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setBannerDismissed(true)}
              aria-label="Dismiss notice"
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Live CV Saliency Debug PiP */}
      {settings.showCvDebug && settings.cvEnabled && (
        <div className="pointer-events-none fixed bottom-28 right-3 z-20 overflow-hidden rounded-xl border border-cyan-500/40 bg-slate-950/85 shadow-xl">
          <div className="border-b border-slate-800 px-2 py-0.5 font-mono text-[9px] font-semibold tracking-wider text-cyan-300">
            CV SALIENCY MASK (256×144)
          </div>
          <canvas
            ref={debugCanvasRef}
            width={256}
            height={144}
            className="h-24 w-40 object-cover"
          />
        </div>
      )}

      {/* Bottom Flight Detail Card or Tap Hint */}
      <section className="pointer-events-none fixed inset-x-0 bottom-0 z-20 px-3 pb-4 sm:px-4">
        {selectedTarget ? (
          <FlightCard
            target={selectedTarget}
            headingDeg={hudPose.headingDeg}
            pitchDeg={hudPose.pitchDeg}
            onClose={() => setSelectedTargetId(null)}
            onClearManualLock={() => skyTrackerRef.current?.clearManualLock()}
          />
        ) : (
          <div className="mx-auto flex max-w-md items-center justify-center gap-2 rounded-2xl border border-slate-800/80 bg-slate-950/70 px-4 py-2.5 text-center font-mono text-[11px] text-slate-300 backdrop-blur-md">
            <Crosshair className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
            <span>
              Point skyward · Tap any plane or reticle to CV-lock &amp; inspect flight
            </span>
          </div>
        )}
      </section>

      {/* Flights Radar & CV Calibration Slide-Over Drawer */}
      <ControlDrawer
        openTab={openDrawer}
        onChangeTab={setOpenDrawer}
        settings={settings}
        onUpdateSettings={updateSettings}
        observer={observer}
        onSetManualLocation={handleSetManualLocation}
        targets={hudTargets}
        unlocatedFlights={unlocatedFlights}
        meta={flightsMeta}
        headingDeg={hudPose.headingDeg}
        horizontalFovDeg={horizontalFovDeg}
        selectedTargetId={selectedTargetId}
        onSelectTarget={(id) => setSelectedTargetId(id)}
        onRefreshFlights={(force) => fetchFlights(force)}
        isFetchingFlights={isFetchingFlights}
        sessionApiCalls={sessionApiCalls}
        mlStatus={mlStatus}
        mlError={mlError}
        hasLiveSensors={hasLiveSensors}
        onClearManualLock={() => {
          skyTrackerRef.current?.clearManualLock();
          if (selectedTarget?.lockMode === "cv-unmatched") {
            setSelectedTargetId(null);
          }
        }}
      />
    </main>
  );
}
