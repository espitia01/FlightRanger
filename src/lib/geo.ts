import { haversineDistanceKm } from "@/lib/airports";
import type { FlightLiveTelemetry, ObserverLocation } from "@/types/flight";

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

// WGS84 ellipsoid constants
const WGS84_A = 6378137.0;
const WGS84_F = 1 / 298.257223563;
const WGS84_E2 = WGS84_F * (2 - WGS84_F);

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface RelativeSkyVector {
  eastMeters: number;
  northMeters: number;
  upMeters: number;
  azimuthDeg: number;
  elevationDeg: number;
  groundDistanceKm: number;
  slantRangeKm: number;
  angularVelocityAzDegPerSec: number;
  angularVelocityElDegPerSec: number;
}

export interface ExtrapolatedPosition {
  latitude: number;
  longitude: number;
  altitudeMeters: number;
  ageSeconds: number;
}

export function normalizeAngle360(deg: number): number {
  const mod = deg % 360;
  return mod < 0 ? mod + 360 : mod;
}

export function shortestAngleDiffDeg(targetDeg: number, referenceDeg: number): number {
  let diff = ((targetDeg - referenceDeg + 540) % 360) - 180;
  if (diff < -180) diff += 360;
  return diff;
}

export function geodeticToEcef(
  latitudeDeg: number,
  longitudeDeg: number,
  altitudeMeters: number
): Vec3 {
  const lat = latitudeDeg * DEG_TO_RAD;
  const lon = longitudeDeg * DEG_TO_RAD;
  const sinLat = Math.sin(lat);
  const cosLat = Math.cos(lat);
  const sinLon = Math.sin(lon);
  const cosLon = Math.cos(lon);

  const primeVertical = WGS84_A / Math.sqrt(1 - WGS84_E2 * sinLat * sinLat);
  return {
    x: (primeVertical + altitudeMeters) * cosLat * cosLon,
    y: (primeVertical + altitudeMeters) * cosLat * sinLon,
    z: (primeVertical * (1 - WGS84_E2) + altitudeMeters) * sinLat,
  };
}

/**
 * Dead-reckons an aircraft forward from its last live telemetry timestamp using
 * heading, ground speed, and vertical rate so HUD projections remain smooth at 60 FPS
 * between AviationStack API refreshes.
 */
export function extrapolateFlightPosition(
  live: FlightLiveTelemetry,
  nowMs: number,
  maxAgeSeconds = 90
): ExtrapolatedPosition {
  let ageSeconds = 0;
  if (live.updatedAt) {
    const parsedMs = Date.parse(live.updatedAt);
    if (Number.isFinite(parsedMs)) {
      ageSeconds = Math.max(0, Math.min(maxAgeSeconds, (nowMs - parsedMs) / 1000));
    }
  }

  if (ageSeconds <= 0 || live.isGround || live.speedKmh <= 0) {
    return {
      latitude: live.latitude,
      longitude: live.longitude,
      altitudeMeters: live.altitudeMeters,
      ageSeconds,
    };
  }

  const speedMs = live.speedKmh / 3.6;
  const headingRad = live.directionDeg * DEG_TO_RAD;
  const northMeters = speedMs * Math.cos(headingRad) * ageSeconds;
  const eastMeters = speedMs * Math.sin(headingRad) * ageSeconds;

  const metersPerDegLat = 111_132.92;
  const cosLat = Math.max(0.01, Math.cos(live.latitude * DEG_TO_RAD));
  const metersPerDegLon = 111_319.49 * cosLat;

  return {
    latitude: live.latitude + northMeters / metersPerDegLat,
    longitude: live.longitude + eastMeters / metersPerDegLon,
    altitudeMeters: Math.max(0, live.altitudeMeters + live.verticalSpeedMs * ageSeconds),
    ageSeconds,
  };
}

/**
 * Computes Earth-curvature-aware azimuth, elevation angle, slant range, and apparent
 * sky angular velocity from observer GPS coordinates to an airborne aircraft.
 */
export function computeRelativeSkyVector(
  observer: Pick<ObserverLocation, "latitude" | "longitude" | "altitudeMeters">,
  targetLatDeg: number,
  targetLonDeg: number,
  targetAltMeters: number,
  directionDeg = 0,
  speedKmh = 0,
  verticalSpeedMs = 0
): RelativeSkyVector {
  const obsEcef = geodeticToEcef(
    observer.latitude,
    observer.longitude,
    observer.altitudeMeters
  );
  const tgtEcef = geodeticToEcef(targetLatDeg, targetLonDeg, targetAltMeters);

  const dx = tgtEcef.x - obsEcef.x;
  const dy = tgtEcef.y - obsEcef.y;
  const dz = tgtEcef.z - obsEcef.z;

  const lat = observer.latitude * DEG_TO_RAD;
  const lon = observer.longitude * DEG_TO_RAD;
  const sinLat = Math.sin(lat);
  const cosLat = Math.cos(lat);
  const sinLon = Math.sin(lon);
  const cosLon = Math.cos(lon);

  const eastMeters = -sinLon * dx + cosLon * dy;
  const northMeters = -sinLat * cosLon * dx - sinLat * sinLon * dy + cosLat * dz;
  const upMeters = cosLat * cosLon * dx + cosLat * sinLon * dy + sinLat * dz;

  const horizMeters = Math.hypot(eastMeters, northMeters);
  const slantRangeMeters = Math.hypot(horizMeters, upMeters);

  const azimuthDeg = normalizeAngle360(Math.atan2(eastMeters, northMeters) * RAD_TO_DEG);
  const elevationDeg = Math.atan2(upMeters, horizMeters) * RAD_TO_DEG;
  const groundDistanceKm = haversineDistanceKm(
    observer.latitude,
    observer.longitude,
    targetLatDeg,
    targetLonDeg
  );

  // Analytical apparent sky angular velocity in observer's ENU frame
  const speedMs = Math.max(0, speedKmh) / 3.6;
  const dirRad = directionDeg * DEG_TO_RAD;
  const vEast = speedMs * Math.sin(dirRad);
  const vNorth = speedMs * Math.cos(dirRad);
  const vUp = verticalSpeedMs;

  const rH2 = eastMeters * eastMeters + northMeters * northMeters;
  const r2 = rH2 + upMeters * upMeters;

  let angularVelocityAzDegPerSec = 0;
  let angularVelocityElDegPerSec = 0;

  if (rH2 > 1) {
    const dAzRad = (northMeters * vEast - eastMeters * vNorth) / rH2;
    angularVelocityAzDegPerSec = dAzRad * RAD_TO_DEG;
  }

  if (r2 > 1) {
    const drH =
      horizMeters > 1e-3 ? (eastMeters * vEast + northMeters * vNorth) / horizMeters : 0;
    const dElRad = (horizMeters * vUp - upMeters * drH) / r2;
    angularVelocityElDegPerSec = dElRad * RAD_TO_DEG;
  }

  return {
    eastMeters,
    northMeters,
    upMeters,
    azimuthDeg,
    elevationDeg,
    groundDistanceKm,
    slantRangeKm: slantRangeMeters / 1000,
    angularVelocityAzDegPerSec,
    angularVelocityElDegPerSec,
  };
}

export function azElToUnitEnu(azimuthDeg: number, elevationDeg: number): Vec3 {
  const az = azimuthDeg * DEG_TO_RAD;
  const el = elevationDeg * DEG_TO_RAD;
  const cosEl = Math.cos(el);
  return {
    x: Math.sin(az) * cosEl, // East
    y: Math.cos(az) * cosEl, // North
    z: Math.sin(el), // Up
  };
}

export function unitEnuToAzEl(vec: Vec3): { azimuthDeg: number; elevationDeg: number } {
  const horiz = Math.hypot(vec.x, vec.y);
  const azimuthDeg = normalizeAngle360(Math.atan2(vec.x, vec.y) * RAD_TO_DEG);
  const elevationDeg = Math.atan2(vec.z, horiz) * RAD_TO_DEG;
  return { azimuthDeg, elevationDeg };
}

export function angularSeparationDeg(
  az1Deg: number,
  el1Deg: number,
  az2Deg: number,
  el2Deg: number
): number {
  const a = azElToUnitEnu(az1Deg, el1Deg);
  const b = azElToUnitEnu(az2Deg, el2Deg);
  const dot = Math.max(-1, Math.min(1, a.x * b.x + a.y * b.y + a.z * b.z));
  return Math.acos(dot) * RAD_TO_DEG;
}

export function metersToFeet(meters: number): number {
  return Math.round(meters * 3.28084);
}

export function kmhToKnots(kmh: number): number {
  return Math.round(kmh * 0.539957);
}

export function msToFpm(ms: number): number {
  return Math.round(ms * 196.8504);
}

export function formatCompassCardinal(deg: number): string {
  const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  const idx = Math.round(normalizeAngle360(deg) / 45) % 8;
  return dirs[idx];
}
