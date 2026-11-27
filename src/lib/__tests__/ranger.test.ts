import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { GET as flightsGet } from "@/app/api/flights/route";
import { findNearestAirports, haversineDistanceKm } from "@/lib/airports";
import { normalizeAndFilterAviationStackFlights } from "@/lib/aviationstack";
import { fuseCvTracksWithFlights } from "@/lib/cv/fusion";
import { SkyTracker } from "@/lib/cv/skyTracker";
import {
  computeRelativeSkyVector,
  extrapolateFlightPosition,
} from "@/lib/geo";
import {
  buildCameraBasisFromPose,
  deviceOrientationToCameraBasis,
  projectAzElToScreen,
  screenPointToAzEl,
} from "@/lib/orientation";
import type { CvDetection, ProjectedFlight, TrackedFlight } from "@/types/flight";

describe("GPS airport search-space narrowing", () => {
  it("finds SFO as closest hub to San Francisco downtown", () => {
    const nearest = findNearestAirports(37.7749, -122.4194, 3);
    expect(nearest.length).toBe(3);
    expect(nearest[0].iata).toBe("SFO");
    expect(nearest[0].distanceKm).toBeLessThan(25);
  });

  it("computes accurate Haversine distance between SFO and LAX", () => {
    const d = haversineDistanceKm(37.6213, -122.379, 33.9416, -118.4085);
    expect(d).toBeGreaterThan(535);
    expect(d).toBeLessThan(555);
  });
});

describe("AviationStack flight normalization and GPS radius filtering", () => {
  it("filters by radius, excludes grounded planes, deduplicates, and separates unlocated flights", () => {
    const result = normalizeAndFilterAviationStackFlights({
      observerLat: 37.62,
      observerLon: -122.38,
      radiusKm: 100,
      rawFlights: [
        {
          flight_status: "active",
          airline: { name: "United Airlines", iata: "UA", icao: "UAL" },
          flight: { number: "123", iata: "UA123", icao: "UAL123" },
          departure: { iata: "SFO", airport: "San Francisco Intl" },
          arrival: { iata: "JFK", airport: "John F. Kennedy Intl" },
          live: {
            latitude: 37.7,
            longitude: -122.3,
            altitude: 9500,
            direction: 75,
            speed_horizontal: 820,
            speed_vertical: 4,
            is_ground: false,
            updated: new Date().toISOString(),
          },
        },
        // Duplicate of UAL123
        {
          flight_status: "active",
          airline: { name: "United Airlines", iata: "UA", icao: "UAL" },
          flight: { number: "123", iata: "UA123", icao: "UAL123" },
          departure: { iata: "SFO" },
          arrival: { iata: "JFK" },
          live: {
            latitude: 37.7,
            longitude: -122.3,
            altitude: 9500,
            direction: 75,
            speed_horizontal: 820,
            speed_vertical: 4,
            is_ground: false,
          },
        },
        // Too far away (over Los Angeles)
        {
          flight_status: "active",
          airline: { name: "Delta Air Lines", iata: "DL", icao: "DAL" },
          flight: { number: "500", iata: "DL500", icao: "DAL500" },
          departure: { iata: "LAX" },
          arrival: { iata: "ATL" },
          live: {
            latitude: 33.95,
            longitude: -118.4,
            altitude: 10000,
            direction: 90,
            speed_horizontal: 850,
            speed_vertical: 0,
            is_ground: false,
          },
        },
        // Parked on ground
        {
          flight_status: "active",
          airline: { name: "Alaska Airlines", iata: "AS", icao: "ASA" },
          flight: { number: "22", iata: "AS22", icao: "ASA22" },
          departure: { iata: "SFO" },
          arrival: { iata: "SEA" },
          live: {
            latitude: 37.621,
            longitude: -122.379,
            altitude: 5,
            direction: 0,
            speed_horizontal: 0,
            speed_vertical: 0,
            is_ground: true,
          },
        },
        // Active flight without live telemetry (free tier / no transponder feed)
        {
          flight_status: "active",
          airline: { name: "Southwest Airlines", iata: "WN", icao: "SWA" },
          flight: { number: "88", iata: "WN88", icao: "SWA88" },
          departure: { iata: "OAK" },
          arrival: { iata: "LAS" },
          live: null,
        },
      ],
    });

    expect(result.totalUnique).toBe(4);
    expect(result.withLiveTelemetry).toBe(3);
    expect(result.flights).toHaveLength(1);
    expect(result.flights[0].flightNumber).toBe("UA123");
    expect(result.unlocatedFlights).toHaveLength(1);
    expect(result.unlocatedFlights[0].flightNumber).toBe("WN88");
  });

  it("collapses multiple codeshares of the same airframe (icao24) and converts vertical speed km/h to m/s", () => {
    const result = normalizeAndFilterAviationStackFlights({
      observerLat: 37.62,
      observerLon: -122.38,
      radiusKm: 150,
      rawFlights: [
        {
          flight_status: "active",
          airline: { name: "Korean Air", iata: "KE", icao: "KAL" },
          flight: {
            number: "5388",
            iata: "KE5388",
            icao: "KAL5388",
            codeshared: { airline_name: "delta air lines", flight_iata: "dl381" },
          },
          aircraft: { icao24: "A327EE" },
          departure: { iata: "SFO" },
          arrival: { iata: "AUS" },
          live: {
            latitude: 37.87,
            longitude: -121.73,
            altitude: 5768,
            direction: 76.8,
            speed_horizontal: 684.6,
            speed_vertical: 36, // 36 km/h = 10 m/s
            is_ground: false,
          },
        },
        {
          flight_status: "active",
          airline: { name: "Air France", iata: "AF", icao: "AFR" },
          flight: {
            number: "2598",
            iata: "AF2598",
            icao: "AFR2598",
            codeshared: { airline_name: "delta air lines", flight_iata: "dl381" },
          },
          aircraft: { icao24: "A327EE" },
          departure: { iata: "SFO" },
          arrival: { iata: "AUS" },
          live: {
            latitude: 37.87,
            longitude: -121.73,
            altitude: 5768,
            direction: 76.8,
            speed_horizontal: 684.6,
            speed_vertical: 36,
            is_ground: false,
          },
        },
      ],
    });

    expect(result.flights).toHaveLength(1);
    expect(result.flights[0].flightNumber).toBe("DL381");
    expect(result.flights[0].airline.name).toBe("Delta Air Lines");
    expect(result.flights[0].live.verticalSpeedMs).toBeCloseTo(10, 2);
  });
});

describe("3D WGS84 aerospace projection and dead reckoning", () => {
  it("projects an aircraft directly north at 10km range & 10km altitude to ~45° elevation", () => {
    const observer = { latitude: 37.0, longitude: -122.0, altitudeMeters: 0 };
    // ~10 km due north is +0.09 degrees latitude
    const vec = computeRelativeSkyVector(
      observer,
      37.09,
      -122.0,
      10_000,
      90, // flying East -> positive azimuth angular velocity
      900,
      0
    );

    expect(vec.azimuthDeg).toBeLessThan(1);
    expect(vec.elevationDeg).toBeGreaterThan(43.5);
    expect(vec.elevationDeg).toBeLessThan(46.0);
    expect(vec.angularVelocityAzDegPerSec).toBeGreaterThan(0);
  });

  it("dead-reckons northward velocity cleanly", () => {
    const t0 = Date.UTC(2026, 10, 27, 12, 0, 0);
    const extrap = extrapolateFlightPosition(
      {
        latitude: 37.0,
        longitude: -122.0,
        altitudeMeters: 10_000,
        directionDeg: 0,
        speedKmh: 720, // 200 m/s
        verticalSpeedMs: 5,
        isGround: false,
        updatedAt: new Date(t0).toISOString(),
      },
      t0 + 10_000
    );

    expect(extrap.ageSeconds).toBeCloseTo(10, 2);
    expect(extrap.latitude).toBeGreaterThan(37.015);
    expect(extrap.altitudeMeters).toBeCloseTo(10_050, 1);
  });
});

describe("Camera orientation and pinhole screen projection", () => {
  it("projects and inverse-projects sky directions accurately", () => {
    const basis = buildCameraBasisFromPose(120, 35, 0);
    const proj = projectAzElToScreen(132, 42, basis, 60, 16 / 9);
    expect(proj.inFront).toBe(true);
    expect(proj.inView).toBe(true);

    const inv = screenPointToAzEl(proj.screenX, proj.screenY, basis, 60, 16 / 9);
    expect(inv.azimuthDeg).toBeCloseTo(132, 1);
    expect(inv.elevationDeg).toBeCloseTo(42, 1);
  });

  it("maps upright north-facing phone tilted +45° skyward correctly", () => {
    const converted = deviceOrientationToCameraBasis({
      alpha: 0,
      beta: 135,
      gamma: 0,
      screenOrientationDeg: 0,
    });
    expect(converted).not.toBeNull();
    expect(converted!.pose.headingDeg).toBeLessThan(1);
    expect(converted!.pose.pitchDeg).toBeCloseTo(45, 1);
  });
});

describe("Classical SkyTracker CV and Sensor Fusion", () => {
  function synthesizeSkyFrame(
    w: number,
    h: number,
    planeX: number,
    planeY: number
  ): Uint8ClampedArray {
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      // Smooth blue sky vertical gradient
      const skyR = Math.round(135 + (y / h) * 45);
      const skyG = Math.round(185 + (y / h) * 35);
      const skyB = Math.round(235 + (y / h) * 15);
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const d = Math.hypot(x - planeX, y - planeY);
        if (d <= 3.2) {
          // Dark metallic fuselage silhouette against bright sky
          rgba[idx] = 28;
          rgba[idx + 1] = 34;
          rgba[idx + 2] = 44;
          rgba[idx + 3] = 255;
        } else {
          rgba[idx] = skyR;
          rgba[idx + 1] = skyG;
          rgba[idx + 2] = skyB;
          rgba[idx + 3] = 255;
        }
      }
    }
    return rgba;
  }

  it("detects and tracks a moving aircraft across synthetic sky frames", () => {
    const tracker = new SkyTracker({ width: 128, height: 72, sensitivity: 0.6 });
    let tracks: CvDetection[] = [];

    for (let frame = 0; frame < 6; frame++) {
      const px = 40 + frame * 3;
      const py = 30 + frame * 1;
      const rgba = synthesizeSkyFrame(128, 72, px, py);
      tracks = tracker.processFrame(rgba, 1000 + frame * 50);
    }

    expect(tracks.length).toBeGreaterThanOrEqual(1);
    const primary = tracks[0];
    expect(primary.x * 128).toBeGreaterThan(52);
    expect(primary.x * 128).toBeLessThan(58);
    expect(primary.vx).toBeGreaterThan(0);
  });

  it("fuses a CV visual track with an 8° compass-drifted ADS-B flight and suggests trim", () => {
    const basis = buildCameraBasisFromPose(180, 30, 0);
    const aspect = 16 / 9;
    const vFov = 60;

    // Flight truly projects at az=188°, el=32°, moving right on screen
    const proj = projectAzElToScreen(188, 32, basis, vFov, aspect);
    const dummyFlight: TrackedFlight = {
      id: "UAL123-SFO-JFK",
      flightStatus: "active",
      flightDate: "2026-11-27",
      airline: { name: "United Airlines", iata: "UA", icao: "UAL" },
      flightNumber: "UA123",
      iataCode: "UA123",
      icaoCode: "UAL123",
      codeshared: null,
      aircraft: { registration: "N123UA", iata: "B77W", icao: "B77W", icao24: "A05F12" },
      departure: {
        airport: "San Francisco Intl",
        timezone: "America/Los_Angeles",
        iata: "SFO",
        icao: "KSFO",
        terminal: "3",
        gate: "F11",
        baggage: null,
        delayMinutes: 0,
        scheduled: null,
        estimated: null,
        actual: null,
      },
      arrival: {
        airport: "John F. Kennedy Intl",
        timezone: "America/New_York",
        iata: "JFK",
        icao: "KJFK",
        terminal: "7",
        gate: null,
        baggage: null,
        delayMinutes: 0,
        scheduled: null,
        estimated: null,
        actual: null,
      },
      live: {
        latitude: 37.5,
        longitude: -122.2,
        altitudeMeters: 10_200,
        directionDeg: 90,
        speedKmh: 840,
        verticalSpeedMs: 0,
        isGround: false,
        updatedAt: null,
      },
      distanceKm: 18,
    };

    const projected: ProjectedFlight = {
      flight: dummyFlight,
      extrapolated: {
        latitude: 37.5,
        longitude: -122.2,
        altitudeMeters: 10_200,
        ageSeconds: 0,
      },
      azimuthDeg: 188,
      elevationDeg: 32,
      groundDistanceKm: 18,
      slantRangeKm: 20.7,
      angularVelocityAzDegPerSec: 0.6,
      angularVelocityElDegPerSec: 0,
      screenX: proj.screenX,
      screenY: proj.screenY,
      screenVx: 0.03,
      screenVy: 0,
      inFront: true,
      inView: true,
      edgeAngleRad: 0,
    };

    // Visual CV track appears at center (az=180°, el=30°) due to +8° magnetometer drift
    const cvTrack: CvDetection = {
      id: 1,
      x: 0.5,
      y: 0.5,
      width: 0.05,
      height: 0.05,
      vx: 0.028,
      vy: 0.002,
      confidence: 0.88,
      snr: 9.5,
      ageFrames: 12,
      source: "hybrid",
      isManualLock: false,
      trail: [],
    };

    const fusion = fuseCvTracksWithFlights({
      projectedFlights: [projected],
      cvTracks: [cvTrack],
      basis,
      verticalFovDeg: vFov,
      aspectRatio: aspect,
    });

    expect(fusion.targets).toHaveLength(1);
    expect(fusion.targets[0].lockMode).toBe("hybrid-adsb");
    expect(fusion.targets[0].flight?.flight.flightNumber).toBe("UA123");
    expect(fusion.compassTrimSuggestion).not.toBeNull();
    expect(fusion.compassTrimSuggestion!.deltaAzDeg).toBeCloseTo(8, 0);
  });
});

describe("/api/flights route handler", () => {
  it("returns 400 INVALID_PARAMS for out-of-range coordinates", async () => {
    const req = new NextRequest("http://localhost:3000/api/flights?lat=999&lon=0");
    const res = await flightsGet(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe("INVALID_PARAMS");
  });

  it("returns 400 INVALID_PARAMS for malformed airport override", async () => {
    const req = new NextRequest(
      "http://localhost:3000/api/flights?lat=37.77&lon=-122.42&airport=1234"
    );
    const res = await flightsGet(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe("INVALID_PARAMS");
  });

  it("returns 503 MISSING_API_KEY when AVIATIONSTACK_API_KEY is unset", async () => {
    const prevKey = process.env.AVIATIONSTACK_API_KEY;
    delete process.env.AVIATIONSTACK_API_KEY;
    try {
      const req = new NextRequest(
        "http://localhost:3000/api/flights?lat=37.77&lon=-122.42"
      );
      const res = await flightsGet(req);
      expect(res.status).toBe(503);
      const body = await res.json();
      expect(body.code).toBe("MISSING_API_KEY");
    } finally {
      if (prevKey !== undefined) {
        process.env.AVIATIONSTACK_API_KEY = prevKey;
      }
    }
  });
});
