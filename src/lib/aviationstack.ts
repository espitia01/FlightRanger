import {
  findAirportByIata,
  findNearestAirports,
  haversineDistanceKm,
} from "@/lib/airports";
import type {
  AirportInfo,
  FlightEndpoint,
  FlightQueryScope,
  FlightsApiResponse,
  TrackedFlight,
  UnlocatedFlightSummary,
} from "@/types/flight";

interface RawAviationStackEndpoint {
  airport?: string | null;
  timezone?: string | null;
  iata?: string | null;
  icao?: string | null;
  terminal?: string | null;
  gate?: string | null;
  baggage?: string | null;
  delay?: number | null;
  scheduled?: string | null;
  estimated?: string | null;
  actual?: string | null;
}

interface RawAviationStackFlight {
  flight_date?: string | null;
  flight_status?: string | null;
  departure?: RawAviationStackEndpoint | null;
  arrival?: RawAviationStackEndpoint | null;
  airline?: {
    name?: string | null;
    iata?: string | null;
    icao?: string | null;
  } | null;
  flight?: {
    number?: string | null;
    iata?: string | null;
    icao?: string | null;
    codeshared?: {
      airline_name?: string | null;
      flight_iata?: string | null;
    } | null;
  } | null;
  aircraft?: {
    registration?: string | null;
    iata?: string | null;
    icao?: string | null;
    icao24?: string | null;
  } | null;
  live?: {
    updated?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    altitude?: number | null;
    direction?: number | null;
    speed_horizontal?: number | null;
    speed_vertical?: number | null;
    is_ground?: boolean | null;
  } | null;
}

interface RawAviationStackResponse {
  pagination?: {
    limit?: number;
    offset?: number;
    count?: number;
    total?: number;
  };
  data?: RawAviationStackFlight[];
  error?: {
    code?: string | number;
    message?: string;
  };
}

export class AviationStackError extends Error {
  readonly statusCode: number;
  readonly apiCode:
    | "MISSING_API_KEY"
    | "UPSTREAM_AUTH_ERROR"
    | "UPSTREAM_RATE_LIMIT"
    | "UPSTREAM_ERROR";

  constructor(
    message: string,
    statusCode: number,
    apiCode:
      | "MISSING_API_KEY"
      | "UPSTREAM_AUTH_ERROR"
      | "UPSTREAM_RATE_LIMIT"
      | "UPSTREAM_ERROR"
  ) {
    super(message);
    this.name = "AviationStackError";
    this.statusCode = statusCode;
    this.apiCode = apiCode;
  }
}

interface CacheEntry {
  expiresAt: number;
  response: FlightsApiResponse;
}

const CACHE_TTL_MS = 30_000;
const MAX_CACHE_ENTRIES = 64;
const responseCache = new Map<string, CacheEntry>();

// Remembers if the configured AviationStack plan rejects HTTPS so subsequent requests
// go straight to HTTP without paying a wasted round-trip.
let forceHttpFallback = false;

function normalizeEndpoint(raw?: RawAviationStackEndpoint | null): FlightEndpoint {
  return {
    airport: raw?.airport ?? null,
    timezone: raw?.timezone ?? null,
    iata: raw?.iata ?? null,
    icao: raw?.icao ?? null,
    terminal: raw?.terminal ?? null,
    gate: raw?.gate ?? null,
    baggage: raw?.baggage ?? null,
    delayMinutes: typeof raw?.delay === "number" ? raw.delay : null,
    scheduled: raw?.scheduled ?? null,
    estimated: raw?.estimated ?? null,
    actual: raw?.actual ?? null,
  };
}

function buildFlightId(raw: RawAviationStackFlight, index: number): string {
  const icao = raw.flight?.icao?.trim();
  const iata = raw.flight?.iata?.trim();
  const num = raw.flight?.number?.trim();
  const dep = raw.departure?.iata?.trim() ?? "UNK";
  const arr = raw.arrival?.iata?.trim() ?? "UNK";
  const icao24 = raw.aircraft?.icao24?.trim();
  if (icao) return `${icao}-${dep}-${arr}`;
  if (iata) return `${iata}-${dep}-${arr}`;
  if (icao24) return `${icao24}-${dep}-${arr}`;
  if (num) return `${raw.airline?.iata ?? "FL"}${num}-${dep}-${arr}`;
  return `flight-${dep}-${arr}-${index}`;
}

function titleCaseAirline(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .map((w) => (w.length > 0 ? w[0].toUpperCase() + w.slice(1) : w))
    .join(" ");
}

function physicalAircraftKey(raw: RawAviationStackFlight): string | null {
  const icao24 = raw.aircraft?.icao24?.trim().toUpperCase();
  if (icao24) return `icao24:${icao24}`;

  const opFlight = raw.flight?.codeshared?.flight_iata?.trim().toUpperCase();
  const dep = raw.departure?.iata?.trim().toUpperCase() ?? "";
  const arr = raw.arrival?.iata?.trim().toUpperCase() ?? "";
  if (opFlight) return `op:${opFlight}:${dep}:${arr}`;

  const live = raw.live;
  if (
    live &&
    typeof live.latitude === "number" &&
    typeof live.longitude === "number"
  ) {
    return `pos:${live.latitude.toFixed(4)},${live.longitude.toFixed(4)},${Math.round(live.altitude ?? 0)}`;
  }

  return null;
}

export function normalizeAndFilterAviationStackFlights(params: {
  rawFlights: RawAviationStackFlight[];
  observerLat: number;
  observerLon: number;
  radiusKm: number;
}): {
  flights: TrackedFlight[];
  unlocatedFlights: UnlocatedFlightSummary[];
  totalUnique: number;
  withLiveTelemetry: number;
} {
  const { rawFlights, observerLat, observerLon, radiusKm } = params;
  const seen = new Set<string>();
  const flightsByPhysicalKey = new Map<string, { flight: TrackedFlight; isCodeshare: boolean }>();
  const unlocatedFlights: UnlocatedFlightSummary[] = [];
  let withLiveTelemetry = 0;

  for (let i = 0; i < rawFlights.length; i++) {
    const raw = rawFlights[i];
    const id = buildFlightId(raw, i);
    if (seen.has(id)) continue;
    seen.add(id);

    const rawAirlineName = raw.airline?.name?.trim() || "Unknown Airline";
    const rawFlightNumber =
      raw.flight?.iata?.trim() ||
      raw.flight?.icao?.trim() ||
      raw.flight?.number?.trim() ||
      "N/A";

    const live = raw.live;
    const hasCoords =
      live != null &&
      typeof live.latitude === "number" &&
      Number.isFinite(live.latitude) &&
      typeof live.longitude === "number" &&
      Number.isFinite(live.longitude);

    if (!hasCoords || !live) {
      if (unlocatedFlights.length < 25) {
        unlocatedFlights.push({
          id,
          airlineName: rawAirlineName,
          flightNumber: rawFlightNumber,
          departureIata: raw.departure?.iata ?? null,
          departureAirport: raw.departure?.airport ?? null,
          arrivalIata: raw.arrival?.iata ?? null,
          arrivalAirport: raw.arrival?.airport ?? null,
          status: raw.flight_status ?? "active",
        });
      }
      continue;
    }

    withLiveTelemetry++;

    // Exclude aircraft currently parked/taxiing on the ground
    if (live.is_ground === true) continue;

    const distanceKm = haversineDistanceKm(
      observerLat,
      observerLon,
      live.latitude as number,
      live.longitude as number
    );

    if (distanceKm > radiusKm) continue;

    const isCodeshare = Boolean(raw.flight?.codeshared?.flight_iata);
    const operatingFlightNum = raw.flight?.codeshared?.flight_iata?.trim().toUpperCase();
    const operatingAirline = raw.flight?.codeshared?.airline_name?.trim()
      ? titleCaseAirline(raw.flight.codeshared.airline_name)
      : null;

    const displayFlightNumber = operatingFlightNum || rawFlightNumber;
    const displayAirlineName = operatingAirline || rawAirlineName;

    const tracked: TrackedFlight = {
      id: operatingFlightNum
        ? `${operatingFlightNum}-${raw.departure?.iata ?? "UNK"}-${raw.arrival?.iata ?? "UNK"}`
        : id,
      flightStatus: raw.flight_status ?? "active",
      flightDate: raw.flight_date ?? null,
      airline: {
        name: displayAirlineName,
        iata: operatingFlightNum ? operatingFlightNum.slice(0, 2) : (raw.airline?.iata ?? null),
        icao: raw.airline?.icao ?? null,
      },
      flightNumber: displayFlightNumber,
      iataCode: operatingFlightNum ?? raw.flight?.iata ?? null,
      icaoCode: raw.flight?.icao ?? null,
      codeshared: isCodeshare
        ? {
            airlineName: rawAirlineName,
            flightIata: rawFlightNumber,
          }
        : null,
      aircraft: {
        registration: raw.aircraft?.registration ?? null,
        iata: raw.aircraft?.iata ?? null,
        icao: raw.aircraft?.icao ?? null,
        icao24: raw.aircraft?.icao24 ?? null,
      },
      departure: normalizeEndpoint(raw.departure),
      arrival: normalizeEndpoint(raw.arrival),
      live: {
        latitude: live.latitude as number,
        longitude: live.longitude as number,
        altitudeMeters:
          typeof live.altitude === "number" && Number.isFinite(live.altitude)
            ? live.altitude
            : 0,
        directionDeg:
          typeof live.direction === "number" && Number.isFinite(live.direction)
            ? live.direction
            : 0,
        speedKmh:
          typeof live.speed_horizontal === "number" &&
          Number.isFinite(live.speed_horizontal)
            ? live.speed_horizontal
            : 0,
        // AviationStack reports speed_vertical in km/h (same as speed_horizontal); convert to m/s
        verticalSpeedMs:
          typeof live.speed_vertical === "number" && Number.isFinite(live.speed_vertical)
            ? live.speed_vertical / 3.6
            : 0,
        isGround: Boolean(live.is_ground),
        updatedAt: live.updated ?? null,
      },
      distanceKm: Math.round(distanceKm * 10) / 10,
    };

    const physKey = physicalAircraftKey(raw) ?? tracked.id;
    const existing = flightsByPhysicalKey.get(physKey);
    // Prefer the direct operating flight record over marketing codeshares of the same airframe
    if (!existing || (existing.isCodeshare && !isCodeshare)) {
      flightsByPhysicalKey.set(physKey, { flight: tracked, isCodeshare });
    }
  }

  const flights = Array.from(flightsByPhysicalKey.values())
    .map((entry) => entry.flight)
    .sort((a, b) => a.distanceKm - b.distanceKm);

  return {
    flights,
    unlocatedFlights,
    totalUnique: seen.size,
    withLiveTelemetry,
  };
}

async function fetchAviationStackPage(
  queryParams: Record<string, string>,
  apiKey: string,
  preferHttps: boolean
): Promise<{ data: RawAviationStackFlight[]; protocol: "http" | "https" }> {
  const attempt = async (
    protocol: "http" | "https"
  ): Promise<RawAviationStackResponse> => {
    const url = new URL(`${protocol}://api.aviationstack.com/v1/flights`);
    url.searchParams.set("access_key", apiKey);
    for (const [key, value] of Object.entries(queryParams)) {
      url.searchParams.set(key, value);
    }

    const res = await fetch(url.toString(), {
      method: "GET",
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });

    const json = (await res.json().catch(() => null)) as RawAviationStackResponse | null;
    if (!json) {
      throw new AviationStackError(
        `AviationStack returned HTTP ${res.status} with non-JSON response.`,
        502,
        "UPSTREAM_ERROR"
      );
    }
    if (json.error) {
      const code = String(json.error.code ?? "upstream_error");
      const msg = json.error.message ?? `AviationStack error (${code})`;
      if (code === "https_access_restricted") {
        throw Object.assign(new Error(msg), { isHttpsRestricted: true });
      }
      if (
        code === "invalid_access_key" ||
        code === "missing_access_key" ||
        code === "inactive_user" ||
        code === "function_access_restricted"
      ) {
        throw new AviationStackError(msg, 401, "UPSTREAM_AUTH_ERROR");
      }
      if (code === "usage_limit_reached" || code === "rate_limit_reached") {
        throw new AviationStackError(msg, 429, "UPSTREAM_RATE_LIMIT");
      }
      throw new AviationStackError(msg, 502, "UPSTREAM_ERROR");
    }
    if (!res.ok) {
      throw new AviationStackError(
        `AviationStack request failed with HTTP ${res.status}.`,
        502,
        "UPSTREAM_ERROR"
      );
    }
    return json;
  };

  const initialProtocol: "http" | "https" =
    preferHttps && !forceHttpFallback ? "https" : "http";

  try {
    const payload = await attempt(initialProtocol);
    return { data: payload.data ?? [], protocol: initialProtocol };
  } catch (err) {
    if (
      initialProtocol === "https" &&
      err instanceof Error &&
      "isHttpsRestricted" in err
    ) {
      forceHttpFallback = true;
      const payload = await attempt("http");
      return { data: payload.data ?? [], protocol: "http" };
    }
    throw err;
  }
}

export async function queryNearbyFlights(params: {
  latitude: number;
  longitude: number;
  radiusKm: number;
  scope: FlightQueryScope;
  airportOverride?: string;
  forceRefresh?: boolean;
}): Promise<FlightsApiResponse> {
  const apiKey = process.env.AVIATIONSTACK_API_KEY?.trim();
  if (!apiKey) {
    throw new AviationStackError(
      "AVIATIONSTACK_API_KEY is not configured. Add it to .env.local and restart the dev server.",
      503,
      "MISSING_API_KEY"
    );
  }

  const nearestAirports = findNearestAirports(params.latitude, params.longitude, 5);
  const overrideAirport: AirportInfo | null = params.airportOverride
    ? findAirportByIata(params.airportOverride) ?? {
        iata: params.airportOverride.trim().toUpperCase(),
        icao: "",
        name: `${params.airportOverride.trim().toUpperCase()} Airport`,
        city: "",
        country: "",
        latitude: params.latitude,
        longitude: params.longitude,
      }
    : null;

  const targetAirport = overrideAirport ?? nearestAirports[0] ?? null;

  const cacheKey = [
    params.latitude.toFixed(2),
    params.longitude.toFixed(2),
    Math.round(params.radiusKm),
    params.scope,
    targetAirport?.iata ?? "NONE",
  ].join("|");

  if (!params.forceRefresh) {
    const cached = responseCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return {
        ...cached.response,
        meta: {
          ...cached.response.meta,
          cached: true,
          apiCallsMade: 0,
        },
      };
    }
  }

  const preferHttps = process.env.AVIATIONSTACK_USE_HTTPS === "true";
  const queries: Array<Record<string, string>> = [];
  const queriedAirports: AirportInfo[] = [];

  if (
    (params.scope === "nearby_airports" || params.scope === "combined") &&
    targetAirport
  ) {
    queriedAirports.push(targetAirport);
    queries.push({
      flight_status: "active",
      arr_iata: targetAirport.iata,
      limit: "100",
    });
    queries.push({
      flight_status: "active",
      dep_iata: targetAirport.iata,
      limit: "100",
    });
  }

  if (params.scope === "global_active" || params.scope === "combined" || queries.length === 0) {
    queries.push({
      flight_status: "active",
      limit: "100",
    });
  }

  const results = await Promise.all(
    queries.map((q) => fetchAviationStackPage(q, apiKey, preferHttps))
  );

  const combinedRaw: RawAviationStackFlight[] = [];
  let usedProtocol: "http" | "https" = "http";
  for (const res of results) {
    usedProtocol = res.protocol;
    combinedRaw.push(...res.data);
  }

  const { flights, unlocatedFlights, totalUnique, withLiveTelemetry } =
    normalizeAndFilterAviationStackFlights({
      rawFlights: combinedRaw,
      observerLat: params.latitude,
      observerLon: params.longitude,
      radiusKm: params.radiusKm,
    });

  const payload: FlightsApiResponse = {
    flights,
    unlocatedFlights,
    meta: {
      observer: {
        latitude: params.latitude,
        longitude: params.longitude,
      },
      radiusKm: params.radiusKm,
      scope: params.scope,
      queriedAirports,
      nearestAirports,
      totalFetched: totalUnique,
      withLiveTelemetry,
      withinRadius: flights.length,
      cached: false,
      cacheTtlSeconds: CACHE_TTL_MS / 1000,
      fetchedAt: new Date().toISOString(),
      apiCallsMade: queries.length,
      protocol: usedProtocol,
    },
  };

  if (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey) responseCache.delete(oldestKey);
  }
  responseCache.set(cacheKey, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    response: payload,
  });

  return payload;
}
