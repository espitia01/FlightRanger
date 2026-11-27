# Ranger — AR Sky Flight Tracker

Ranger is a Next.js webapp that opens your device camera, narrows live global airspace using your GPS location, projects real-time **AviationStack** flight telemetry onto your viewfinder, and fuses **Hybrid Computer Vision** (sky-contrast motion/NCC template tracking + optional TensorFlow.js COCO-SSD airplane detection) to visually lock onto passing aircraft and compensate for smartphone compass drift.

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```

2. Create `.env.local` from `.env.example` and add your AviationStack API key:
   ```bash
   cp .env.example .env.local
   ```
   ```env
   AVIATIONSTACK_API_KEY=your_aviationstack_key_here
   AVIATIONSTACK_USE_HTTPS=false
   ```
   > **Note on AviationStack plans:**
   > - `AVIATIONSTACK_API_KEY` stays server-only inside `/api/flights` and is never exposed to the browser.
   > - Leave `AVIATIONSTACK_USE_HTTPS=false` on the Free plan (the server proxies over HTTP while your browser stays on HTTPS). Set `AVIATIONSTACK_USE_HTTPS=true` on Basic+ plans (if rejected, Ranger automatically falls back to HTTP).
   > - Real-time `live` GPS telemetry (`latitude`, `longitude`, `altitude`, `direction`, `speed`) requires an AviationStack plan/feed that populates the `live` object on active flights. Any active nearby flights returned with `live: null` are listed transparently inside the **Sky Radar** drawer.

3. Run locally:
   ```bash
   npm run dev
   ```
   For testing camera, GPS, and compass sensors from a mobile phone over LAN (browsers require HTTPS for device sensors):
   ```bash
   npm run dev:https
   ```

## How It Works

1. **GPS Search-Space Narrowing (`/api/flights` + `src/lib/airports.ts`)**: Because AviationStack does not support native lat/lon bounding-box parameters, Ranger uses a bundled zero-latency index of major global airports to identify the nearest commercial hubs to your GPS coordinates, queries active arrivals & departures for the closest hub (or global active feed), caches responses for 30s to conserve API quota, and filters airborne aircraft by Haversine radius.
2. **3D Aerospace Projection & Dead Reckoning (`src/lib/geo.ts`, `src/lib/orientation.ts`)**: Converts WGS84 geodetic coordinates to ECEF/ENU to compute Earth-curvature-accurate azimuth, elevation, slant range, and apparent sky angular velocity, dead-reckoning aircraft smoothly at 60 FPS between API refreshes.
3. **Hybrid CV & Sensor Fusion (`src/lib/cv/`)**:
   - **Classical Sky Tracker**: Real-time separable background subtraction + ego-motion-compensated differencing + connected-component blob tracking + Normalized Cross-Correlation (NCC) tap-to-lock tracking for small high-altitude aircraft.
   - **Optional TensorFlow.js Airplane Detector**: Lazy-loaded COCO-SSD (`lite_mobilenet_v2`) fused with classical tracks for closer aircraft silhouettes.
   - **Compass Drift Compensation**: Associates CV visual tracks with projected AviationStack flights using angular separation and apparent motion-vector alignment, offering a 1-tap **Snap Compass** calibration when magnetometer drift is detected.
