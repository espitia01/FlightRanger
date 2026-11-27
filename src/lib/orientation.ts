import {
  azElToUnitEnu,
  normalizeAngle360,
  unitEnuToAzEl,
  type Vec3,
} from "@/lib/geo";
import type { DevicePose } from "@/types/flight";

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

export interface CameraBasis {
  /** Unit vector pointing right across the camera viewport in World ENU. */
  right: Vec3;
  /** Unit vector pointing up across the camera viewport in World ENU. */
  up: Vec3;
  /** Unit vector along the rear camera optical axis in World ENU. */
  forward: Vec3;
}

export interface ScreenProjection {
  screenX: number;
  screenY: number;
  inFront: boolean;
  inView: boolean;
  edgeAngleRad: number;
}

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function normalize(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  if (len < 1e-9) return { x: 0, y: 1, z: 0 };
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function rotateAroundZ(v: Vec3, rad: number): Vec3 {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return {
    x: c * v.x - s * v.y,
    y: s * v.x + c * v.y,
    z: v.z,
  };
}

function rotateAroundAxis(v: Vec3, axis: Vec3, rad: number): Vec3 {
  const k = normalize(axis);
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const kCrossV = cross(k, v);
  const kDotV = dot(k, v);
  return {
    x: v.x * c + kCrossV.x * s + k.x * kDotV * (1 - c),
    y: v.y * c + kCrossV.y * s + k.y * kDotV * (1 - c),
    z: v.z * c + kCrossV.z * s + k.z * kDotV * (1 - c),
  };
}

/**
 * Builds an orthonormal ENU camera basis from heading (True North CW),
 * pitch (above horizon), and roll (CW around optical axis).
 */
export function buildCameraBasisFromPose(
  headingDeg: number,
  pitchDeg: number,
  rollDeg = 0
): CameraBasis {
  const clampedPitch = Math.max(-89.5, Math.min(89.5, pitchDeg));
  const forward = azElToUnitEnu(headingDeg, clampedPitch);
  const worldUp: Vec3 = { x: 0, y: 0, z: 1 };

  let right = cross(forward, worldUp);
  if (Math.hypot(right.x, right.y, right.z) < 1e-6) {
    right = { x: 1, y: 0, z: 0 };
  } else {
    right = normalize(right);
  }
  let up = normalize(cross(right, forward));

  if (Math.abs(rollDeg) > 1e-4) {
    const rollRad = rollDeg * DEG_TO_RAD;
    right = normalize(rotateAroundAxis(right, forward, rollRad));
    up = normalize(rotateAroundAxis(up, forward, rollRad));
  }

  return { right, up, forward };
}

/**
 * Converts a browser DeviceOrientationEvent (W3C Z-X'-Y'' Euler angles plus optional
 * iOS webkitCompassHeading and screen orientation angle) into an ENU rear-camera basis
 * and human-readable DevicePose.
 */
export function deviceOrientationToCameraBasis(params: {
  alpha: number | null;
  beta: number | null;
  gamma: number | null;
  webkitCompassHeading?: number | null;
  screenOrientationDeg?: number;
}): { basis: CameraBasis; pose: DevicePose } | null {
  const { beta, gamma, webkitCompassHeading, screenOrientationDeg = 0 } = params;
  if (beta == null || gamma == null) {
    return null;
  }

  const alphaDeg = params.alpha ?? 0;
  const a = alphaDeg * DEG_TO_RAD;
  const b = beta * DEG_TO_RAD;
  const g = gamma * DEG_TO_RAD;

  const cA = Math.cos(a);
  const sA = Math.sin(a);
  const cB = Math.cos(b);
  const sB = Math.sin(b);
  const cG = Math.cos(g);
  const sG = Math.sin(g);

  // Columns of W3C R = Rz(alpha) * Rx(beta) * Ry(gamma) in World ENU
  const deviceX: Vec3 = {
    x: cA * cG - sA * sB * sG,
    y: sA * cG + cA * sB * sG,
    z: -cB * sG,
  };
  const deviceY: Vec3 = {
    x: -sA * cB,
    y: cA * cB,
    z: sB,
  };
  const deviceZ: Vec3 = {
    x: cA * sG + sA * sB * cG,
    y: sA * sG - cA * sB * cG,
    z: cB * cG,
  };

  // Rear camera points along -deviceZ
  let forward = normalize({ x: -deviceZ.x, y: -deviceZ.y, z: -deviceZ.z });

  // Account for screen rotation (0 portrait, 90 landscape-left, -90/270 landscape-right)
  const screenRad = -screenOrientationDeg * DEG_TO_RAD;
  const cosS = Math.cos(screenRad);
  const sinS = Math.sin(screenRad);

  let right = normalize({
    x: deviceX.x * cosS - deviceY.x * sinS,
    y: deviceX.y * cosS - deviceY.y * sinS,
    z: deviceX.z * cosS - deviceY.z * sinS,
  });
  let up = normalize({
    x: deviceX.x * sinS + deviceY.x * cosS,
    y: deviceX.y * sinS + deviceY.y * cosS,
    z: deviceX.z * sinS + deviceY.z * cosS,
  });

  // On iOS Safari, webkitCompassHeading gives true/magnetic heading CW from North.
  // Align the horizontal yaw of our basis to webkitCompassHeading when present.
  if (typeof webkitCompassHeading === "number" && Number.isFinite(webkitCompassHeading)) {
    const currentAz = unitEnuToAzEl(forward).azimuthDeg;
    const desiredAz = normalizeAngle360(webkitCompassHeading);
    // Azimuth is CW around +Z, whereas rotateAroundZ is CCW around +Z
    const yawDeltaRad = -(desiredAz - currentAz) * DEG_TO_RAD;
    forward = normalize(rotateAroundZ(forward, yawDeltaRad));
    right = normalize(rotateAroundZ(right, yawDeltaRad));
    up = normalize(rotateAroundZ(up, yawDeltaRad));
  }

  const { azimuthDeg, elevationDeg } = unitEnuToAzEl(forward);
  const nominalRight = normalize(cross(forward, { x: 0, y: 0, z: 1 }));
  const nominalUp = normalize(cross(nominalRight, forward));
  const rollDeg = Math.atan2(dot(right, nominalUp), dot(right, nominalRight)) * RAD_TO_DEG;

  return {
    basis: { right, up, forward },
    pose: {
      headingDeg: azimuthDeg,
      pitchDeg: elevationDeg,
      rollDeg,
      source: "sensors",
      hasLiveSensors: true,
    },
  };
}

/**
 * Applies user compass heading & pitch calibration offsets to a camera basis.
 */
export function applyCalibrationOffset(
  basis: CameraBasis,
  headingOffsetDeg: number,
  pitchOffsetDeg: number
): { basis: CameraBasis; headingDeg: number; pitchDeg: number } {
  let { right, up, forward } = basis;

  if (Math.abs(headingOffsetDeg) > 1e-4) {
    const yawRad = -headingOffsetDeg * DEG_TO_RAD;
    right = normalize(rotateAroundZ(right, yawRad));
    up = normalize(rotateAroundZ(up, yawRad));
    forward = normalize(rotateAroundZ(forward, yawRad));
  }

  if (Math.abs(pitchOffsetDeg) > 1e-4) {
    const pitchRad = pitchOffsetDeg * DEG_TO_RAD;
    forward = normalize(rotateAroundAxis(forward, right, pitchRad));
    up = normalize(rotateAroundAxis(up, right, pitchRad));
  }

  const { azimuthDeg, elevationDeg } = unitEnuToAzEl(forward);
  return {
    basis: { right, up, forward },
    headingDeg: azimuthDeg,
    pitchDeg: elevationDeg,
  };
}

/**
 * Projects a sky direction (azimuth, elevation) onto normalized viewport coordinates [0, 1].
 */
export function projectAzElToScreen(
  azimuthDeg: number,
  elevationDeg: number,
  basis: CameraBasis,
  verticalFovDeg: number,
  aspectRatio: number
): ScreenProjection {
  const dir = azElToUnitEnu(azimuthDeg, elevationDeg);
  const cx = dot(dir, basis.right);
  const cy = dot(dir, basis.up);
  const cz = dot(dir, basis.forward);

  const edgeAngleRad = Math.atan2(-cy, cx);

  if (cz <= 0.02) {
    return {
      screenX: 0.5 + Math.cos(edgeAngleRad) * 2,
      screenY: 0.5 + Math.sin(edgeAngleRad) * 2,
      inFront: false,
      inView: false,
      edgeAngleRad,
    };
  }

  const tanHalfV = Math.tan((verticalFovDeg * 0.5) * DEG_TO_RAD);
  const tanHalfH = tanHalfV * Math.max(0.25, aspectRatio);

  const ndcX = cx / (cz * tanHalfH);
  const ndcY = cy / (cz * tanHalfV);

  const screenX = 0.5 + 0.5 * ndcX;
  const screenY = 0.5 - 0.5 * ndcY;
  const inView = screenX >= -0.04 && screenX <= 1.04 && screenY >= -0.04 && screenY <= 1.04;

  return {
    screenX,
    screenY,
    inFront: true,
    inView,
    edgeAngleRad: Math.atan2(screenY - 0.5, screenX - 0.5),
  };
}

/**
 * Inverse pinhole projection: maps a normalized screen pixel (x, y) in [0, 1]
 * back to World ENU sky (azimuthDeg, elevationDeg). Used for CV-to-ADS-B sensor
 * fusion and automatic compass drift estimation.
 */
export function screenPointToAzEl(
  screenX: number,
  screenY: number,
  basis: CameraBasis,
  verticalFovDeg: number,
  aspectRatio: number
): { azimuthDeg: number; elevationDeg: number } {
  const tanHalfV = Math.tan((verticalFovDeg * 0.5) * DEG_TO_RAD);
  const tanHalfH = tanHalfV * Math.max(0.25, aspectRatio);

  const ndcX = (screenX - 0.5) * 2;
  const ndcY = (0.5 - screenY) * 2;

  const cx = ndcX * tanHalfH;
  const cy = ndcY * tanHalfV;

  const worldDir = normalize({
    x: basis.forward.x + cx * basis.right.x + cy * basis.up.x,
    y: basis.forward.y + cx * basis.right.y + cy * basis.up.y,
    z: basis.forward.z + cx * basis.right.z + cy * basis.up.z,
  });

  return unitEnuToAzEl(worldDir);
}
