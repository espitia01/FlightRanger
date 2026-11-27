export interface ObserverLocation {
  latitude: number;
  longitude: number;
  altitudeMeters: number;
  accuracyMeters: number | null;
  source: "gps" | "manual";
  updatedAt: number;
}

export interface AirportInfo {
  iata: string;
  icao: string;
  name: string;
  city: string;
  country: string;
  latitude: number;
  longitude: number;
  distanceKm?: number;
}

export interface FlightEndpoint {
  airport: string | null;
  timezone: string | null;
  iata: string | null;
  icao: string | null;
  terminal: string | null;
  gate: string | null;
  baggage: string | null;
  delayMinutes: number | null;
  scheduled: string | null;
  estimated: string | null;
  actual: string | null;
}

export interface FlightLiveTelemetry {
  latitude: number;
  longitude: number;
  altitudeMeters: number;
  directionDeg: number;
  speedKmh: number;
  verticalSpeedMs: number;
  isGround: boolean;
  updatedAt: string | null;
}

export interface TrackedFlight {
  id: string;
  flightStatus: string;
  flightDate: string | null;
  airline: {
    name: string;
    iata: string | null;
    icao: string | null;
  };
  flightNumber: string;
  iataCode: string | null;
  icaoCode: string | null;
  codeshared: {
    airlineName: string | null;
    flightIata: string | null;
  } | null;
  aircraft: {
    registration: string | null;
    iata: string | null;
    icao: string | null;
    icao24: string | null;
  };
  departure: FlightEndpoint;
  arrival: FlightEndpoint;
  live: FlightLiveTelemetry;
  distanceKm: number;
}

export interface UnlocatedFlightSummary {
  id: string;
  airlineName: string;
  flightNumber: string;
  departureIata: string | null;
  departureAirport: string | null;
  arrivalIata: string | null;
  arrivalAirport: string | null;
  status: string;
}

export type FlightQueryScope = "nearby_airports" | "global_active" | "combined";

export interface FlightsApiMeta {
  observer: {
    latitude: number;
    longitude: number;
  };
  radiusKm: number;
  scope: FlightQueryScope;
  queriedAirports: AirportInfo[];
  nearestAirports: AirportInfo[];
  totalFetched: number;
  withLiveTelemetry: number;
  withinRadius: number;
  cached: boolean;
  cacheTtlSeconds: number;
  fetchedAt: string;
  apiCallsMade: number;
  protocol: "http" | "https";
}

export interface FlightsApiResponse {
  flights: TrackedFlight[];
  unlocatedFlights: UnlocatedFlightSummary[];
  meta: FlightsApiMeta;
}

export interface FlightsApiError {
  error: string;
  code:
    | "MISSING_API_KEY"
    | "INVALID_PARAMS"
    | "UPSTREAM_AUTH_ERROR"
    | "UPSTREAM_RATE_LIMIT"
    | "UPSTREAM_ERROR";
  message: string;
}

export interface DevicePose {
  /** True-North compass azimuth the back camera is pointing toward, in [0, 360). */
  headingDeg: number;
  /** Pitch angle of camera optical axis above the horizon, in [-90, +90]. */
  pitchDeg: number;
  /** Roll rotation around optical axis, in [-180, +180]. */
  rollDeg: number;
  /** Whether compass heading came from an absolute source or manual aim. */
  source: "sensors" | "manual";
  /** True when live sensor events have been received. */
  hasLiveSensors: boolean;
}

export interface ProjectedFlight {
  flight: TrackedFlight;
  extrapolated: {
    latitude: number;
    longitude: number;
    altitudeMeters: number;
    ageSeconds: number;
  };
  azimuthDeg: number;
  elevationDeg: number;
  groundDistanceKm: number;
  slantRangeKm: number;
  angularVelocityAzDegPerSec: number;
  angularVelocityElDegPerSec: number;
  /** Normalized viewport X in [0, 1] when in front of camera. */
  screenX: number;
  /** Normalized viewport Y in [0, 1] when in front of camera. */
  screenY: number;
  /** Projected apparent screen velocity in normalized units/sec. */
  screenVx: number;
  screenVy: number;
  inFront: boolean;
  inView: boolean;
  /** Radians from screen center toward off-screen flight. */
  edgeAngleRad: number;
}

export type CvTrackSource = "cv-sky" | "tfjs-ml" | "hybrid" | "manual-lock";

export interface CvDetection {
  id: number;
  x: number;
  y: number;
  width: number;
  height: number;
  vx: number;
  vy: number;
  confidence: number;
  snr: number;
  ageFrames: number;
  source: CvTrackSource;
  isManualLock: boolean;
  trail: Array<{ x: number; y: number }>;
}

export type FusionLockMode =
  | "hybrid-adsb"
  | "ml-adsb"
  | "cv-adsb"
  | "sensor-only"
  | "cv-unmatched";

export interface FusedTarget {
  id: string;
  flight: ProjectedFlight | null;
  cvTrack: CvDetection | null;
  x: number;
  y: number;
  width: number;
  height: number;
  lockMode: FusionLockMode;
  matchScore: number;
  angularErrorDeg: number | null;
  deltaAzDeg: number | null;
  deltaElDeg: number | null;
}

export interface CalibrationSettings {
  headingOffsetDeg: number;
  pitchOffsetDeg: number;
  verticalFovDeg: number;
  radiusKm: number;
  scope: FlightQueryScope;
  airportOverride: string;
  pollIntervalSec: 0 | 30 | 60;
  cvEnabled: boolean;
  mlEnabled: boolean;
  cvSensitivity: number;
  showCvDebug: boolean;
  manualAim: boolean;
}
