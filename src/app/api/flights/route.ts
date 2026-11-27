import { NextRequest, NextResponse } from "next/server";
import { AviationStackError, queryNearbyFlights } from "@/lib/aviationstack";
import type { FlightQueryScope, FlightsApiError } from "@/types/flight";

const VALID_SCOPES = new Set<FlightQueryScope>([
  "nearby_airports",
  "global_active",
  "combined",
]);

function jsonError(body: FlightsApiError, status: number): NextResponse<FlightsApiError> {
  return NextResponse.json(body, { status });
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;

  const latParam = searchParams.get("lat");
  const lonParam = searchParams.get("lon");
  const radiusParam = searchParams.get("radiusKm");
  const scopeParam = (searchParams.get("scope") ?? "nearby_airports") as FlightQueryScope;
  const airportParam = searchParams.get("airport")?.trim() ?? "";
  const forceParam = searchParams.get("force") === "1";

  const latitude = latParam != null ? Number(latParam) : Number.NaN;
  const longitude = lonParam != null ? Number(lonParam) : Number.NaN;

  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    return jsonError(
      {
        error: "Invalid GPS coordinates",
        code: "INVALID_PARAMS",
        message: "Provide valid numeric lat (-90..90) and lon (-180..180) query parameters.",
      },
      400
    );
  }

  const parsedRadius = radiusParam != null ? Number(radiusParam) : 150;
  const radiusKm = Number.isFinite(parsedRadius)
    ? Math.max(10, Math.min(500, parsedRadius))
    : 150;

  const scope: FlightQueryScope = VALID_SCOPES.has(scopeParam)
    ? scopeParam
    : "nearby_airports";

  if (airportParam && !/^[A-Za-z]{3}$/.test(airportParam)) {
    return jsonError(
      {
        error: "Invalid airport IATA code",
        code: "INVALID_PARAMS",
        message: "Airport override must be a 3-letter IATA code (e.g., SFO, JFK, LHR).",
      },
      400
    );
  }

  try {
    const data = await queryNearbyFlights({
      latitude,
      longitude,
      radiusKm,
      scope,
      airportOverride: airportParam || undefined,
      forceRefresh: forceParam,
    });

    return NextResponse.json(data, {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    if (err instanceof AviationStackError) {
      return jsonError(
        {
          error: err.apiCode,
          code: err.apiCode,
          message: err.message,
        },
        err.statusCode
      );
    }

    const message =
      err instanceof Error ? err.message : "Unexpected error querying AviationStack.";
    return jsonError(
      {
        error: "UPSTREAM_ERROR",
        code: "UPSTREAM_ERROR",
        message,
      },
      502
    );
  }
}
