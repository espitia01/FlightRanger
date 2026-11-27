import {
  formatCompassCardinal,
  metersToFeet,
  normalizeAngle360,
} from "@/lib/geo";
import { projectAzElToScreen, type CameraBasis } from "@/lib/orientation";
import type { FusedTarget } from "@/types/flight";

export interface HudRenderContext {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  basis: CameraBasis;
  headingDeg: number;
  pitchDeg: number;
  verticalFovDeg: number;
  targets: FusedTarget[];
  selectedTargetId: string | null;
  cvEnabled: boolean;
  timestampMs: number;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawCornerBrackets(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  halfW: number,
  halfH: number,
  cornerLen: number
): void {
  const x0 = cx - halfW;
  const x1 = cx + halfW;
  const y0 = cy - halfH;
  const y1 = cy + halfH;

  ctx.beginPath();
  // Top-left
  ctx.moveTo(x0, y0 + cornerLen);
  ctx.lineTo(x0, y0);
  ctx.lineTo(x0 + cornerLen, y0);
  // Top-right
  ctx.moveTo(x1 - cornerLen, y0);
  ctx.lineTo(x1, y0);
  ctx.lineTo(x1, y0 + cornerLen);
  // Bottom-right
  ctx.moveTo(x1, y1 - cornerLen);
  ctx.lineTo(x1, y1);
  ctx.lineTo(x1 - cornerLen, y1);
  // Bottom-left
  ctx.moveTo(x0 + cornerLen, y1);
  ctx.lineTo(x0, y1);
  ctx.lineTo(x0, y1 - cornerLen);
  ctx.stroke();
}

/**
 * Draws the live 60 FPS aerospace AR HUD overlay on top of the camera feed:
 * - Horizon & elevation pitch ladder
 * - Scrolling magnetic/true compass heading tape
 * - Center optical crosshair
 * - CV tracks, motion trails, ADS-B projected reticles, fused target locks & drift tethers
 * - Off-screen directional flight chevrons
 */
export function renderSkyHud(params: HudRenderContext): void {
  const {
    ctx,
    width,
    height,
    basis,
    headingDeg,
    pitchDeg,
    verticalFovDeg,
    targets,
    selectedTargetId,
    cvEnabled,
    timestampMs,
  } = params;

  ctx.clearRect(0, 0, width, height);
  if (width <= 0 || height <= 0) return;

  const aspect = width / height;

  // 1. Subtle horizon & elevation grid lines projected into camera space
  drawElevationLadder(ctx, width, height, basis, headingDeg, verticalFovDeg, aspect);

  // 2. Top compass heading tape
  drawCompassTape(ctx, width, headingDeg, pitchDeg);

  // 3. Center optical reticle
  drawCenterReticle(ctx, width, height, cvEnabled);

  // 4. Render targets (in-view markers + off-screen directional chevrons)
  for (const target of targets) {
    const isSelected = target.id === selectedTargetId;

    if (target.flight && !target.flight.inView && !target.cvTrack) {
      drawOffscreenChevron(ctx, width, height, target, isSelected);
      continue;
    }

    drawOnscreenTarget(ctx, width, height, target, isSelected, timestampMs);
  }
}

function drawElevationLadder(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  basis: CameraBasis,
  headingDeg: number,
  verticalFovDeg: number,
  aspect: number
): void {
  const elevations = [0, 15, 30, 45, 60, 75];
  ctx.save();
  ctx.font = "500 10px ui-monospace, Menlo, monospace";
  ctx.textBaseline = "middle";

  for (const el of elevations) {
    const pLeft = projectAzElToScreen(
      normalizeAngle360(headingDeg - 18),
      el,
      basis,
      verticalFovDeg,
      aspect
    );
    const pCenter = projectAzElToScreen(headingDeg, el, basis, verticalFovDeg, aspect);
    const pRight = projectAzElToScreen(
      normalizeAngle360(headingDeg + 18),
      el,
      basis,
      verticalFovDeg,
      aspect
    );

    if (!pCenter.inFront || pCenter.screenY < 0.1 || pCenter.screenY > 0.92) {
      continue;
    }

    const lx = pLeft.screenX * width;
    const ly = pLeft.screenY * height;
    const cx = pCenter.screenX * width;
    const cy = pCenter.screenY * height;
    const rx = pRight.screenX * width;
    const ry = pRight.screenY * height;

    const isHorizon = el === 0;
    ctx.strokeStyle = isHorizon
      ? "rgba(34, 211, 238, 0.34)"
      : "rgba(148, 163, 184, 0.2)";
    ctx.lineWidth = isHorizon ? 1.25 : 1;
    ctx.setLineDash(isHorizon ? [8, 6] : [3, 5]);

    // Left segment with center gap around reticle
    const gapRatio = 0.28;
    ctx.beginPath();
    ctx.moveTo(lx, ly);
    ctx.lineTo(lx + (cx - lx) * (1 - gapRatio), ly + (cy - ly) * (1 - gapRatio));
    ctx.moveTo(rx + (cx - rx) * (1 - gapRatio), ry + (cy - ry) * (1 - gapRatio));
    ctx.lineTo(rx, ry);
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.fillStyle = isHorizon
      ? "rgba(34, 211, 238, 0.72)"
      : "rgba(203, 213, 225, 0.45)";
    const label = isHorizon ? "HORIZON 0°" : `+${el}°`;
    ctx.textAlign = "left";
    ctx.fillText(label, rx + 6, ry);
  }

  ctx.restore();
}

function drawCompassTape(
  ctx: CanvasRenderingContext2D,
  width: number,
  headingDeg: number,
  pitchDeg: number
): void {
  const tapeY = 74;
  const tapeWidth = Math.min(340, width * 0.72);
  const left = (width - tapeWidth) / 2;
  const pxPerDeg = tapeWidth / 90; // 90 deg span visible on tape

  ctx.save();

  // Soft dark strip behind compass ticks
  drawRoundedRect(ctx, left - 10, tapeY - 14, tapeWidth + 20, 34, 10);
  ctx.fillStyle = "rgba(2, 6, 23, 0.46)";
  ctx.fill();
  ctx.strokeStyle = "rgba(148, 163, 184, 0.16)";
  ctx.lineWidth = 1;
  ctx.stroke();

  // Clip ticks to tape width
  ctx.beginPath();
  ctx.rect(left, tapeY - 12, tapeWidth, 30);
  ctx.clip();

  const startDeg = Math.floor((headingDeg - 45) / 5) * 5;
  const endDeg = Math.ceil((headingDeg + 45) / 5) * 5;

  ctx.font = "600 10px ui-monospace, Menlo, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";

  for (let d = startDeg; d <= endDeg; d += 5) {
    const x = width / 2 + (d - headingDeg) * pxPerDeg;
    const norm = normalizeAngle360(d);
    const isCardinal = norm % 90 === 0;
    const isMajor = norm % 15 === 0;

    ctx.strokeStyle = isCardinal
      ? "rgba(34, 211, 238, 0.9)"
      : isMajor
      ? "rgba(226, 232, 240, 0.6)"
      : "rgba(148, 163, 184, 0.35)";
    ctx.lineWidth = isCardinal ? 1.6 : 1;

    ctx.beginPath();
    ctx.moveTo(x, tapeY - 8);
    ctx.lineTo(x, tapeY - (isMajor ? 0 : 4));
    ctx.stroke();

    if (isMajor) {
      let text = String(norm).padStart(3, "0");
      if (norm === 0) text = "N";
      else if (norm === 45) text = "NE";
      else if (norm === 90) text = "E";
      else if (norm === 135) text = "SE";
      else if (norm === 180) text = "S";
      else if (norm === 225) text = "SW";
      else if (norm === 270) text = "W";
      else if (norm === 315) text = "NW";

      ctx.fillStyle = isCardinal ? "#22d3ee" : "rgba(226, 232, 240, 0.78)";
      ctx.fillText(text, x, tapeY + 2);
    }
  }

  ctx.restore();

  // Center indicator caret & digital heading/pitch pill
  ctx.save();
  ctx.fillStyle = "#22d3ee";
  ctx.beginPath();
  ctx.moveTo(width / 2, tapeY - 12);
  ctx.lineTo(width / 2 - 4, tapeY - 18);
  ctx.lineTo(width / 2 + 4, tapeY - 18);
  ctx.closePath();
  ctx.fill();

  const readout = `${String(Math.round(normalizeAngle360(headingDeg))).padStart(3, "0")}° ${formatCompassCardinal(headingDeg)} · EL ${pitchDeg >= 0 ? "+" : ""}${Math.round(pitchDeg)}°`;
  ctx.font = "600 10px ui-monospace, Menlo, monospace";
  const textW = ctx.measureText(readout).width;
  drawRoundedRect(ctx, width / 2 - textW / 2 - 8, tapeY + 23, textW + 16, 17, 6);
  ctx.fillStyle = "rgba(2, 6, 23, 0.65)";
  ctx.fill();
  ctx.fillStyle = "rgba(186, 230, 253, 0.92)";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(readout, width / 2, tapeY + 31.5);
  ctx.restore();
}

function drawCenterReticle(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  cvEnabled: boolean
): void {
  const cx = width / 2;
  const cy = height / 2;

  ctx.save();
  ctx.strokeStyle = cvEnabled
    ? "rgba(34, 211, 238, 0.45)"
    : "rgba(148, 163, 184, 0.35)";
  ctx.lineWidth = 1.25;

  // Inner subtle crosshair
  const gap = 8;
  const arm = 18;
  ctx.beginPath();
  ctx.moveTo(cx - arm, cy);
  ctx.lineTo(cx - gap, cy);
  ctx.moveTo(cx + gap, cy);
  ctx.lineTo(cx + arm, cy);
  ctx.moveTo(cx, cy - arm);
  ctx.lineTo(cx, cy - gap);
  ctx.moveTo(cx, cy + gap);
  ctx.lineTo(cx, cy + arm);
  ctx.stroke();

  // Center pinpoint
  ctx.fillStyle = "rgba(34, 211, 238, 0.7)";
  ctx.beginPath();
  ctx.arc(cx, cy, 1.8, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawOnscreenTarget(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  target: FusedTarget,
  isSelected: boolean,
  timestampMs: number
): void {
  const px = target.x * width;
  const py = target.y * height;

  const isFused =
    target.lockMode === "hybrid-adsb" ||
    target.lockMode === "ml-adsb" ||
    target.lockMode === "cv-adsb";
  const isUnmatchedCv = target.lockMode === "cv-unmatched";
  const isManual = Boolean(target.cvTrack?.isManualLock);

  const primaryColor = isFused
    ? "#34d399" // emerald-400 for visual+ADS-B lock
    : isUnmatchedCv
    ? isManual
      ? "#fbbf24" // amber-400 for manual visual lock
      : "rgba(56, 189, 248, 0.7)"
    : "#22d3ee"; // cyan-400 for sensor projection

  ctx.save();

  // 1. Draw CV motion trail when available
  if (target.cvTrack && target.cvTrack.trail.length > 2) {
    ctx.beginPath();
    const trail = target.cvTrack.trail;
    for (let i = 0; i < trail.length; i++) {
      const tx = trail[i].x * width;
      const ty = trail[i].y * height;
      if (i === 0) ctx.moveTo(tx, ty);
      else ctx.lineTo(tx, ty);
    }
    ctx.strokeStyle = isFused
      ? "rgba(52, 211, 153, 0.55)"
      : "rgba(251, 191, 36, 0.45)";
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }

  // 2. If CV-fused, draw subtle tether showing compass drift correction from raw projection
  if (isFused && target.flight && target.flight.inFront) {
    const rawX = target.flight.screenX * width;
    const rawY = target.flight.screenY * height;
    const sepPx = Math.hypot(rawX - px, rawY - py);
    if (sepPx > 14 && sepPx < Math.max(width, height) * 0.65) {
      ctx.strokeStyle = "rgba(52, 211, 153, 0.42)";
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(rawX, rawY);
      ctx.lineTo(px, py);
      ctx.stroke();
      ctx.setLineDash([]);

      // Small hollow diamond at raw sensor projection
      ctx.strokeStyle = "rgba(34, 211, 238, 0.55)";
      ctx.beginPath();
      ctx.moveTo(rawX, rawY - 5);
      ctx.lineTo(rawX + 5, rawY);
      ctx.lineTo(rawX, rawY + 5);
      ctx.lineTo(rawX - 5, rawY);
      ctx.closePath();
      ctx.stroke();
    }
  }

  // 3. Draw target reticle geometry
  const halfW = Math.max(18, Math.min(72, (target.width * width) * 0.5 + 8));
  const halfH = Math.max(18, Math.min(72, (target.height * height) * 0.5 + 8));
  const pulse = isSelected ? Math.sin(timestampMs / 220) * 3 : 0;

  if (isFused || isUnmatchedCv) {
    ctx.strokeStyle = primaryColor;
    ctx.lineWidth = isSelected ? 2.4 : isFused || isManual ? 1.8 : 1.25;
    drawCornerBrackets(ctx, px, py, halfW + pulse, halfH + pulse, Math.min(12, halfW * 0.55));

    // Tiny center lock dot
    ctx.fillStyle = primaryColor;
    ctx.beginPath();
    ctx.arc(px, py, isSelected ? 2.8 : 2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Sensor-only diamond reticle
    const r = isSelected ? 15 + pulse * 0.5 : 11;
    ctx.strokeStyle = isSelected ? "#67e8f9" : primaryColor;
    ctx.lineWidth = isSelected ? 2.2 : 1.6;
    ctx.beginPath();
    ctx.moveTo(px, py - r);
    ctx.lineTo(px + r, py);
    ctx.lineTo(px, py + r);
    ctx.lineTo(px - r, py);
    ctx.closePath();
    ctx.stroke();

    ctx.fillStyle = primaryColor;
    ctx.beginPath();
    ctx.arc(px, py, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // 4. Callout pill label
  const shouldLabel = target.flight !== null || isManual || isSelected || (target.cvTrack?.source === "tfjs-ml");
  if (shouldLabel) {
    let line1 = "";
    let line2 = "";
    let badge = "";

    if (target.flight) {
      const f = target.flight.flight;
      const route =
        f.departure.iata && f.arrival.iata
          ? `${f.departure.iata}→${f.arrival.iata}`
          : f.arrival.iata
          ? `→${f.arrival.iata}`
          : f.airline.name;
      line1 = `${f.flightNumber} · ${route}`;
      const altFt = metersToFeet(target.flight.extrapolated.altitudeMeters);
      const altText = altFt >= 18000 ? `FL${Math.round(altFt / 100)}` : `${altFt.toLocaleString()}ft`;
      line2 = `${altText} · ${target.flight.slantRangeKm.toFixed(1)}km`;

      if (target.lockMode === "hybrid-adsb") badge = "ML+CV";
      else if (target.lockMode === "ml-adsb") badge = "ML";
      else if (target.lockMode === "cv-adsb") badge = "CV";
    } else {
      line1 = isManual ? "VISUAL LOCK" : target.cvTrack?.source === "tfjs-ml" ? "AIRCRAFT (ML)" : "SKY TRACK";
      line2 = "NO ADS-B MATCH";
    }

    ctx.font = "700 11px ui-monospace, Menlo, monospace";
    const w1 = ctx.measureText(line1).width;
    ctx.font = "500 10px ui-monospace, Menlo, monospace";
    const w2 = ctx.measureText(line2).width;
    const badgeW = badge ? ctx.measureText(badge).width + 10 : 0;

    const boxW = Math.max(w1 + (badge ? badgeW + 6 : 0), w2) + 18;
    const boxH = 34;

    // Position pill neatly above reticle, clamping inside viewport bounds
    let bx = px - boxW / 2;
    let by = py - halfH - boxH - 10;
    if (by < 112) by = py + halfH + 10;
    bx = Math.max(10, Math.min(width - boxW - 10, bx));
    by = Math.max(110, Math.min(height - boxH - 110, by));

    drawRoundedRect(ctx, bx, by, boxW, boxH, 8);
    ctx.fillStyle = isSelected ? "rgba(2, 6, 23, 0.88)" : "rgba(2, 6, 23, 0.72)";
    ctx.fill();
    ctx.strokeStyle = isSelected ? primaryColor : "rgba(148, 163, 184, 0.35)";
    ctx.lineWidth = isSelected ? 1.6 : 1;
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.font = "700 11px ui-monospace, Menlo, monospace";
    ctx.fillStyle = "#f8fafc";
    ctx.fillText(line1, bx + 9, by + 5);

    if (badge) {
      const tagX = bx + boxW - badgeW - 6;
      drawRoundedRect(ctx, tagX, by + 4, badgeW, 13, 4);
      ctx.fillStyle = "rgba(52, 211, 153, 0.22)";
      ctx.fill();
      ctx.font = "700 9px ui-monospace, Menlo, monospace";
      ctx.fillStyle = "#6ee7b7";
      ctx.textAlign = "center";
      ctx.fillText(badge, tagX + badgeW / 2, by + 6);
    }

    ctx.textAlign = "left";
    ctx.font = "500 10px ui-monospace, Menlo, monospace";
    ctx.fillStyle = isFused ? "#a7f3d0" : "#94a3b8";
    ctx.fillText(line2, bx + 9, by + 19);
  }

  ctx.restore();
}

function drawOffscreenChevron(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  target: FusedTarget,
  isSelected: boolean
): void {
  if (!target.flight) return;

  const angle = target.flight.edgeAngleRad;
  const cx = width / 2;
  const cy = height / 2;
  const padX = 32;
  const padTop = 122;
  const padBottom = 132;

  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);

  const rx = width / 2 - padX;
  const ryTop = cy - padTop;
  const ryBot = height - padBottom - cy;
  const ry = sinA < 0 ? ryTop : ryBot;

  const tx = Math.abs(cosA) > 1e-4 ? rx / Math.abs(cosA) : Infinity;
  const ty = Math.abs(sinA) > 1e-4 ? ry / Math.abs(sinA) : Infinity;
  const t = Math.min(tx, ty);

  const ex = cx + cosA * t;
  const ey = cy + sinA * t;

  ctx.save();
  ctx.translate(ex, ey);
  ctx.rotate(angle);

  ctx.fillStyle = isSelected ? "#34d399" : "rgba(34, 211, 238, 0.78)";
  ctx.beginPath();
  ctx.moveTo(10, 0);
  ctx.lineTo(-5, -6);
  ctx.lineTo(-2, 0);
  ctx.lineTo(-5, 6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Compact callsign tag near edge chevron for selected or closest flights
  if (isSelected || target.flight.groundDistanceKm < 45) {
    ctx.save();
    ctx.font = "600 9.5px ui-monospace, Menlo, monospace";
    const label = `${target.flight.flight.flightNumber} ${Math.round(target.flight.slantRangeKm)}km`;
    const tw = ctx.measureText(label).width;
    const lx = Math.max(12, Math.min(width - tw - 18, ex - cosA * 22 - tw / 2));
    const ly = Math.max(padTop, Math.min(height - padBottom, ey - sinA * 18 - 8));

    drawRoundedRect(ctx, lx - 4, ly - 2, tw + 8, 15, 4);
    ctx.fillStyle = isSelected ? "rgba(6, 78, 59, 0.85)" : "rgba(2, 6, 23, 0.65)";
    ctx.fill();
    ctx.fillStyle = isSelected ? "#6ee7b7" : "#bae6fd";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText(label, lx, ly + 1);
    ctx.restore();
  }
}
