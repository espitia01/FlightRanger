import { angularSeparationDeg, shortestAngleDiffDeg } from "@/lib/geo";
import { screenPointToAzEl, type CameraBasis } from "@/lib/orientation";
import type {
  CvDetection,
  FusedTarget,
  FusionLockMode,
  ProjectedFlight,
} from "@/types/flight";

export interface FusionOutput {
  targets: FusedTarget[];
  associations: Map<number, string>;
  compassTrimSuggestion: {
    flightNumber: string;
    deltaAzDeg: number;
    deltaElDeg: number;
    angularErrorDeg: number;
  } | null;
}

interface CandidatePair {
  flightIdx: number;
  trackIdx: number;
  score: number;
  angularErrorDeg: number;
  deltaAzDeg: number;
  deltaElDeg: number;
}

/**
 * Fuses real-time CV sky tracks (classical contrast/NCC + optional TF.js ML) with
 * sensor-projected AviationStack flights. Compensates for smartphone magnetometer
 * drift by scoring both angular proximity and apparent sky motion-vector alignment.
 */
export function fuseCvTracksWithFlights(params: {
  projectedFlights: ProjectedFlight[];
  cvTracks: CvDetection[];
  basis: CameraBasis;
  verticalFovDeg: number;
  aspectRatio: number;
  previousAssociations?: Map<number, string>;
  maxAngularErrorDeg?: number;
}): FusionOutput {
  const {
    projectedFlights,
    cvTracks,
    basis,
    verticalFovDeg,
    aspectRatio,
    previousAssociations,
    maxAngularErrorDeg = 24,
  } = params;

  const trackSkyCoords = cvTracks.map((track) =>
    screenPointToAzEl(track.x, track.y, basis, verticalFovDeg, aspectRatio)
  );

  const pairs: CandidatePair[] = [];

  for (let fIdx = 0; fIdx < projectedFlights.length; fIdx++) {
    const flight = projectedFlights[fIdx];
    if (!flight.inFront) continue;

    const fSpeed = Math.hypot(flight.screenVx, flight.screenVy);

    for (let tIdx = 0; tIdx < cvTracks.length; tIdx++) {
      const track = cvTracks[tIdx];
      const trackSky = trackSkyCoords[tIdx];

      const angularErrorDeg = angularSeparationDeg(
        trackSky.azimuthDeg,
        trackSky.elevationDeg,
        flight.azimuthDeg,
        flight.elevationDeg
      );

      if (angularErrorDeg > maxAngularErrorDeg) continue;

      // Normalized proximity score in [0, 1]
      const proximityScore = 1 - angularErrorDeg / maxAngularErrorDeg;

      // Motion-vector directional alignment bonus when both track & ADS-B move noticeably
      let motionBonus = 0;
      const tSpeed = Math.hypot(track.vx, track.vy);
      if (fSpeed > 0.002 && tSpeed > 0.004) {
        const cosSim =
          (track.vx * flight.screenVx + track.vy * flight.screenVy) /
          (tSpeed * fSpeed);
        motionBonus = cosSim * 0.22; // rewards aligned heading, penalizes opposite motion
      }

      // Source confidence boost (ML & manual locks are much higher precision)
      let sourceBonus = 0;
      if (track.source === "hybrid") sourceBonus = 0.2;
      else if (track.source === "tfjs-ml") sourceBonus = 0.16;
      else if (track.isManualLock) sourceBonus = 0.18;

      // Temporal hysteresis to avoid lock oscillation between close flights
      const continuityBonus =
        previousAssociations?.get(track.id) === flight.flight.id ? 0.15 : 0;

      const score = Math.max(
        0,
        Math.min(
          1,
          proximityScore * 0.72 +
            track.confidence * 0.15 +
            motionBonus +
            sourceBonus +
            continuityBonus
        )
      );

      const deltaAzDeg = shortestAngleDiffDeg(flight.azimuthDeg, trackSky.azimuthDeg);
      const deltaElDeg = flight.elevationDeg - trackSky.elevationDeg;

      pairs.push({
        flightIdx: fIdx,
        trackIdx: tIdx,
        score,
        angularErrorDeg,
        deltaAzDeg,
        deltaElDeg,
      });
    }
  }

  // Greedy 1-to-1 optimal assignment by composite score
  pairs.sort((a, b) => b.score - a.score);

  const matchedFlights = new Set<number>();
  const matchedTracks = new Set<number>();
  const associations = new Map<number, string>();
  const targets: FusedTarget[] = [];

  let bestTrim: FusionOutput["compassTrimSuggestion"] = null;
  let bestTrimScore = -1;

  for (const pair of pairs) {
    if (matchedFlights.has(pair.flightIdx) || matchedTracks.has(pair.trackIdx)) {
      continue;
    }

    matchedFlights.add(pair.flightIdx);
    matchedTracks.add(pair.trackIdx);

    const flight = projectedFlights[pair.flightIdx];
    const track = cvTracks[pair.trackIdx];
    associations.set(track.id, flight.flight.id);

    let lockMode: FusionLockMode = "cv-adsb";
    if (track.source === "hybrid") lockMode = "hybrid-adsb";
    else if (track.source === "tfjs-ml") lockMode = "ml-adsb";

    targets.push({
      id: flight.flight.id,
      flight,
      cvTrack: track,
      x: track.x,
      y: track.y,
      width: Math.max(0.06, track.width),
      height: Math.max(0.06, track.height),
      lockMode,
      matchScore: Math.round(pair.score * 100) / 100,
      angularErrorDeg: Math.round(pair.angularErrorDeg * 10) / 10,
      deltaAzDeg: Math.round(pair.deltaAzDeg * 10) / 10,
      deltaElDeg: Math.round(pair.deltaElDeg * 10) / 10,
    });

    const isStrongLock =
      track.isManualLock ||
      track.source === "hybrid" ||
      track.source === "tfjs-ml" ||
      (track.ageFrames >= 8 && pair.score >= 0.55);

    if (isStrongLock && pair.angularErrorDeg >= 2.0 && pair.score > bestTrimScore) {
      bestTrimScore = pair.score;
      bestTrim = {
        flightNumber: flight.flight.flightNumber,
        deltaAzDeg: Math.round(pair.deltaAzDeg * 10) / 10,
        deltaElDeg: Math.round(pair.deltaElDeg * 10) / 10,
        angularErrorDeg: Math.round(pair.angularErrorDeg * 10) / 10,
      };
    }
  }

  // Remaining projected flights (unmatched by CV)
  for (let fIdx = 0; fIdx < projectedFlights.length; fIdx++) {
    if (matchedFlights.has(fIdx)) continue;
    const flight = projectedFlights[fIdx];
    targets.push({
      id: flight.flight.id,
      flight,
      cvTrack: null,
      x: flight.screenX,
      y: flight.screenY,
      width: 0.075,
      height: 0.075,
      lockMode: "sensor-only",
      matchScore: 0,
      angularErrorDeg: null,
      deltaAzDeg: null,
      deltaElDeg: null,
    });
  }

  // Remaining unmatched CV tracks (manual visual locks or uncatalogued aircraft)
  for (let tIdx = 0; tIdx < cvTracks.length; tIdx++) {
    if (matchedTracks.has(tIdx)) continue;
    const track = cvTracks[tIdx];
    targets.push({
      id: `cv-${track.id}`,
      flight: null,
      cvTrack: track,
      x: track.x,
      y: track.y,
      width: Math.max(0.055, track.width),
      height: Math.max(0.055, track.height),
      lockMode: "cv-unmatched",
      matchScore: track.confidence,
      angularErrorDeg: null,
      deltaAzDeg: null,
      deltaElDeg: null,
    });
  }

  return {
    targets,
    associations,
    compassTrimSuggestion: bestTrim,
  };
}
