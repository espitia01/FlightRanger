import type { CvDetection, CvTrackSource } from "@/types/flight";

export interface MlBoxInput {
  x: number;
  y: number;
  width: number;
  height: number;
  score: number;
  timestampMs: number;
}

export interface SkyTrackerOptions {
  width?: number;
  height?: number;
  sensitivity?: number; // 0.1 (strict) .. 1.0 (sensitive)
  maxTracks?: number;
}

interface InternalTrack {
  id: number;
  x: number; // working pixels
  y: number; // working pixels
  width: number; // working pixels
  height: number; // working pixels
  vx: number; // working px / sec
  vy: number; // working px / sec
  confidence: number;
  snr: number;
  ageFrames: number;
  missedFrames: number;
  source: CvTrackSource;
  isManualLock: boolean;
  lastMlMs: number;
  template: Float32Array | null;
  trail: Array<{ x: number; y: number }>;
}

interface ExtractedBlob {
  x: number;
  y: number;
  width: number;
  height: number;
  area: number;
  snr: number;
}

const PATCH_RADIUS = 6; // 13x13 template patch
const PATCH_SIZE = PATCH_RADIUS * 2 + 1;
const PATCH_LEN = PATCH_SIZE * PATCH_SIZE;

function extractNormalizedPatch(
  luma: Float32Array,
  width: number,
  height: number,
  cx: number,
  cy: number
): Float32Array | null {
  const ix = Math.round(cx);
  const iy = Math.round(cy);
  if (
    ix < PATCH_RADIUS ||
    iy < PATCH_RADIUS ||
    ix >= width - PATCH_RADIUS ||
    iy >= height - PATCH_RADIUS
  ) {
    return null;
  }

  const patch = new Float32Array(PATCH_LEN);
  let sum = 0;
  let k = 0;
  for (let dy = -PATCH_RADIUS; dy <= PATCH_RADIUS; dy++) {
    const rowOffset = (iy + dy) * width + ix;
    for (let dx = -PATCH_RADIUS; dx <= PATCH_RADIUS; dx++) {
      const val = luma[rowOffset + dx];
      patch[k++] = val;
      sum += val;
    }
  }

  const mean = sum / PATCH_LEN;
  let variance = 0;
  for (let i = 0; i < PATCH_LEN; i++) {
    const d = patch[i] - mean;
    patch[i] = d;
    variance += d * d;
  }

  const norm = Math.sqrt(variance);
  if (norm < 12) return null; // Flat uniform sky patch — not lockable

  for (let i = 0; i < PATCH_LEN; i++) {
    patch[i] /= norm;
  }
  return patch;
}

function matchTemplateNcc(
  luma: Float32Array,
  width: number,
  height: number,
  template: Float32Array,
  predX: number,
  predY: number,
  searchRadius: number
): { x: number; y: number; score: number } | null {
  const minX = Math.max(PATCH_RADIUS, Math.round(predX - searchRadius));
  const maxX = Math.min(width - PATCH_RADIUS - 1, Math.round(predX + searchRadius));
  const minY = Math.max(PATCH_RADIUS, Math.round(predY - searchRadius));
  const maxY = Math.min(height - PATCH_RADIUS - 1, Math.round(predY + searchRadius));

  if (minX > maxX || minY > maxY) return null;

  let bestScore = -1;
  let bestX = predX;
  let bestY = predY;

  // Coarse step = 2 for speed, then refine around peak with step = 1
  for (let y = minY; y <= maxY; y += 2) {
    for (let x = minX; x <= maxX; x += 2) {
      const score = computeNccAt(luma, width, template, x, y);
      if (score > bestScore) {
        bestScore = score;
        bestX = x;
        bestY = y;
      }
    }
  }

  const rMinX = Math.max(minX, bestX - 2);
  const rMaxX = Math.min(maxX, bestX + 2);
  const rMinY = Math.max(minY, bestY - 2);
  const rMaxY = Math.min(maxY, bestY + 2);

  for (let y = rMinY; y <= rMaxY; y++) {
    for (let x = rMinX; x <= rMaxX; x++) {
      const score = computeNccAt(luma, width, template, x, y);
      if (score > bestScore) {
        bestScore = score;
        bestX = x;
        bestY = y;
      }
    }
  }

  return { x: bestX, y: bestY, score: bestScore };
}

function computeNccAt(
  luma: Float32Array,
  width: number,
  template: Float32Array,
  cx: number,
  cy: number
): number {
  let sum = 0;
  for (let dy = -PATCH_RADIUS; dy <= PATCH_RADIUS; dy++) {
    const row = (cy + dy) * width + cx;
    for (let dx = -PATCH_RADIUS; dx <= PATCH_RADIUS; dx++) {
      sum += luma[row + dx];
    }
  }
  const mean = sum / PATCH_LEN;

  let dot = 0;
  let energy = 0;
  let k = 0;
  for (let dy = -PATCH_RADIUS; dy <= PATCH_RADIUS; dy++) {
    const row = (cy + dy) * width + cx;
    for (let dx = -PATCH_RADIUS; dx <= PATCH_RADIUS; dx++) {
      const v = luma[row + dx] - mean;
      dot += v * template[k++];
      energy += v * v;
    }
  }

  if (energy < 64) return -1;
  return dot / Math.sqrt(energy);
}

/**
 * Fast separable 1D-horizontal + 1D-vertical box blur in O(W*H) time.
 */
function separableBoxBlur(
  src: Float32Array,
  tmp: Float32Array,
  dst: Float32Array,
  width: number,
  height: number,
  radius: number
): void {
  const diam = radius * 2 + 1;

  // Horizontal pass
  for (let y = 0; y < height; y++) {
    const row = y * width;
    let sum = 0;
    for (let k = -radius; k <= radius; k++) {
      const idx = Math.max(0, Math.min(width - 1, k));
      sum += src[row + idx];
    }
    tmp[row] = sum / diam;
    for (let x = 1; x < width; x++) {
      const addIdx = Math.min(width - 1, x + radius);
      const subIdx = Math.max(0, x - radius - 1);
      sum += src[row + addIdx] - src[row + subIdx];
      tmp[row + x] = sum / diam;
    }
  }

  // Vertical pass
  for (let x = 0; x < width; x++) {
    let sum = 0;
    for (let k = -radius; k <= radius; k++) {
      const yIdx = Math.max(0, Math.min(height - 1, k));
      sum += tmp[yIdx * width + x];
    }
    dst[x] = sum / diam;
    for (let y = 1; y < height; y++) {
      const addY = Math.min(height - 1, y + radius);
      const subY = Math.max(0, y - radius - 1);
      sum += tmp[addY * width + x] - tmp[subY * width + x];
      dst[y * width + x] = sum / diam;
    }
  }
}

/**
 * Estimates global camera ego-motion shift (dx, dy) in working pixels via sparse SAD
 * search so camera panning across clouds doesn't generate false motion detections.
 */
function estimateGlobalShift(
  prev: Float32Array,
  curr: Float32Array,
  width: number,
  height: number,
  maxShift = 6
): { dx: number; dy: number } {
  let bestSad = Infinity;
  let bestDx = 0;
  let bestDy = 0;

  const marginX = maxShift + 12;
  const marginY = maxShift + 10;
  const stepX = 12;
  const stepY = 10;

  for (let dy = -maxShift; dy <= maxShift; dy += 2) {
    for (let dx = -maxShift; dx <= maxShift; dx += 2) {
      let sad = 0;
      for (let y = marginY; y < height - marginY; y += stepY) {
        const currRow = y * width;
        const prevRow = (y - dy) * width;
        for (let x = marginX; x < width - marginX; x += stepX) {
          sad += Math.abs(curr[currRow + x] - prev[prevRow + (x - dx)]);
        }
      }
      if (sad < bestSad) {
        bestSad = sad;
        bestDx = dx;
        bestDy = dy;
      }
    }
  }

  // Refine around coarse winner
  const cDx = bestDx;
  const cDy = bestDy;
  for (let dy = Math.max(-maxShift, cDy - 1); dy <= Math.min(maxShift, cDy + 1); dy++) {
    for (let dx = Math.max(-maxShift, cDx - 1); dx <= Math.min(maxShift, cDx + 1); dx++) {
      let sad = 0;
      for (let y = marginY; y < height - marginY; y += stepY) {
        const currRow = y * width;
        const prevRow = (y - dy) * width;
        for (let x = marginX; x < width - marginX; x += stepX) {
          sad += Math.abs(curr[currRow + x] - prev[prevRow + (x - dx)]);
        }
      }
      if (sad < bestSad) {
        bestSad = sad;
        bestDx = dx;
        bestDy = dy;
      }
    }
  }

  return { dx: bestDx, dy: bestDy };
}

/**
 * Real-time sky-object computer vision detector and multi-target visual lock tracker.
 * Combines local sky-background contrast subtraction, ego-motion compensated frame
 * differencing, connected-component blob extraction, NCC template tracking, and
 * asynchronous TF.js ML bounding box fusion.
 */
export class SkyTracker {
  readonly width: number;
  readonly height: number;
  private sensitivity: number;
  private maxTracks: number;

  private luma: Float32Array;
  private prevLuma: Float32Array | null = null;
  private blurTmp: Float32Array;
  private bg: Float32Array;
  private saliency: Float32Array;
  private mask: Uint8Array;
  private visited: Uint8Array;
  private queue: Int32Array;

  private tracks: InternalTrack[] = [];
  private nextTrackId = 1;
  private lastTimestampMs = 0;
  private pendingManualLock: { normX: number; normY: number } | null = null;

  constructor(options: SkyTrackerOptions = {}) {
    this.width = options.width ?? 256;
    this.height = options.height ?? 144;
    this.sensitivity = options.sensitivity ?? 0.55;
    this.maxTracks = options.maxTracks ?? 12;

    const n = this.width * this.height;
    this.luma = new Float32Array(n);
    this.blurTmp = new Float32Array(n);
    this.bg = new Float32Array(n);
    this.saliency = new Float32Array(n);
    this.mask = new Uint8Array(n);
    this.visited = new Uint8Array(n);
    this.queue = new Int32Array(n);
  }

  setSensitivity(sensitivity: number): void {
    this.sensitivity = Math.max(0.1, Math.min(1.0, sensitivity));
  }

  reset(): void {
    this.prevLuma = null;
    this.tracks = [];
    this.pendingManualLock = null;
    this.lastTimestampMs = 0;
  }

  /**
   * Requests an immediate NCC visual template lock on the user-tapped normalized point.
   */
  requestManualLock(normX: number, normY: number): void {
    this.pendingManualLock = {
      normX: Math.max(0.05, Math.min(0.95, normX)),
      normY: Math.max(0.05, Math.min(0.95, normY)),
    };
  }

  clearManualLock(): void {
    this.tracks = this.tracks.filter((t) => !t.isManualLock);
    this.pendingManualLock = null;
  }

  /**
   * Fuses asynchronous neural airplane detections from TF.js COCO-SSD into active tracks.
   */
  ingestMlDetections(boxes: MlBoxInput[]): void {
    for (const box of boxes) {
      const px = box.x * this.width;
      const py = box.y * this.height;
      const pw = Math.max(8, box.width * this.width);
      const ph = Math.max(8, box.height * this.height);

      let bestTrack: InternalTrack | null = null;
      let bestDist = Math.max(pw, ph) * 0.9 + 14;

      for (const track of this.tracks) {
        const dist = Math.hypot(track.x - px, track.y - py);
        if (dist < bestDist) {
          bestDist = dist;
          bestTrack = track;
        }
      }

      if (bestTrack) {
        bestTrack.x = bestTrack.x * 0.45 + px * 0.55;
        bestTrack.y = bestTrack.y * 0.45 + py * 0.55;
        bestTrack.width = pw;
        bestTrack.height = ph;
        bestTrack.confidence = Math.max(bestTrack.confidence, box.score);
        bestTrack.source = bestTrack.source === "cv-sky" || bestTrack.isManualLock
          ? "hybrid"
          : "tfjs-ml";
        bestTrack.lastMlMs = box.timestampMs;
        bestTrack.missedFrames = 0;
        if (this.prevLuma) {
          const tpl = extractNormalizedPatch(
            this.luma,
            this.width,
            this.height,
            bestTrack.x,
            bestTrack.y
          );
          if (tpl) bestTrack.template = tpl;
        }
      } else {
        const tpl = this.prevLuma
          ? extractNormalizedPatch(this.luma, this.width, this.height, px, py)
          : null;
        this.tracks.push({
          id: this.nextTrackId++,
          x: px,
          y: py,
          width: pw,
          height: ph,
          vx: 0,
          vy: 0,
          confidence: box.score,
          snr: 8,
          ageFrames: 3,
          missedFrames: 0,
          source: "tfjs-ml",
          isManualLock: false,
          lastMlMs: box.timestampMs,
          template: tpl,
          trail: [{ x: px / this.width, y: py / this.height }],
        });
      }
    }
  }

  /**
   * Processes one RGBA video frame and returns tracked sky targets in normalized [0, 1] coords.
   * Optionally writes a visualization of the contrast/motion saliency mask into `debugRgba`.
   */
  processFrame(
    rgba: Uint8ClampedArray,
    timestampMs: number,
    debugRgba?: Uint8ClampedArray
  ): CvDetection[] {
    const w = this.width;
    const h = this.height;
    const n = w * h;

    const dtSec =
      this.lastTimestampMs > 0
        ? Math.max(0.016, Math.min(0.25, (timestampMs - this.lastTimestampMs) / 1000))
        : 0.033;
    this.lastTimestampMs = timestampMs;

    // 1. Convert RGBA to grayscale luma
    for (let i = 0, p = 0; i < n; i++, p += 4) {
      this.luma[i] = 0.2126 * rgba[p] + 0.7152 * rgba[p + 1] + 0.0722 * rgba[p + 2];
    }

    // 2. Local background via fast separable box blur
    separableBoxBlur(this.luma, this.blurTmp, this.bg, w, h, 7);

    // 3. Ego-motion compensated frame differencing
    let egoDx = 0;
    let egoDy = 0;
    const hasPrev = this.prevLuma !== null;
    if (hasPrev && this.prevLuma) {
      const shift = estimateGlobalShift(this.prevLuma, this.luma, w, h, 6);
      egoDx = shift.dx;
      egoDy = shift.dy;
    }

    // 4. Build contrast + compensated-motion saliency map
    let sumSal = 0;
    let sumSqSal = 0;
    const border = 4;

    for (let y = 0; y < h; y++) {
      const row = y * w;
      const inBorderY = y < border || y >= h - border;
      for (let x = 0; x < w; x++) {
        const idx = row + x;
        if (inBorderY || x < border || x >= w - border) {
          this.saliency[idx] = 0;
          continue;
        }

        const contrast = Math.abs(this.luma[idx] - this.bg[idx]);
        let sal = contrast;

        if (hasPrev && this.prevLuma) {
          const px = x - egoDx;
          const py = y - egoDy;
          if (px >= 0 && px < w && py >= 0 && py < h) {
            const motion = Math.abs(this.luma[idx] - this.prevLuma[py * w + px]);
            sal = contrast * 0.72 + motion * 0.28;
          }
        }

        this.saliency[idx] = sal;
        sumSal += sal;
        sumSqSal += sal * sal;
      }
    }

    const activePixels = (w - border * 2) * (h - border * 2);
    const meanSal = sumSal / Math.max(1, activePixels);
    const varianceSal = Math.max(0, sumSqSal / Math.max(1, activePixels) - meanSal * meanSal);
    const stdSal = Math.sqrt(varianceSal);

    // Higher sensitivity lowers the sigma multiplier
    const sigmaK = 4.8 - this.sensitivity * 2.1; // sensitivity 0.55 -> ~3.65 sigma
    const threshold = Math.max(10, meanSal + sigmaK * Math.max(stdSal, 1.5));

    // 5. Threshold and optionally render debug mask
    for (let i = 0; i < n; i++) {
      const s = this.saliency[i];
      const hot = s >= threshold ? 1 : 0;
      this.mask[i] = hot;

      if (debugRgba) {
        const p = i * 4;
        const scaled = Math.min(255, Math.round(s * 6));
        debugRgba[p] = hot ? 56 : Math.round(scaled * 0.15);
        debugRgba[p + 1] = hot ? 235 : Math.round(scaled * 0.55);
        debugRgba[p + 2] = hot ? 255 : scaled;
        debugRgba[p + 3] = 230;
      }
    }

    // 6. Initialize pending user manual visual lock if requested
    if (this.pendingManualLock) {
      const lx = this.pendingManualLock.normX * w;
      const ly = this.pendingManualLock.normY * h;
      this.pendingManualLock = null;

      // Replace any previous manual lock
      this.tracks = this.tracks.filter((t) => !t.isManualLock);

      // Snap slightly toward strongest local saliency peak within ±10 px
      let snapX = lx;
      let snapY = ly;
      let peakVal = 0;
      const r = 10;
      for (
        let y = Math.max(border, Math.round(ly - r));
        y <= Math.min(h - border - 1, Math.round(ly + r));
        y++
      ) {
        for (
          let x = Math.max(border, Math.round(lx - r));
          x <= Math.min(w - border - 1, Math.round(lx + r));
          x++
        ) {
          const val = this.saliency[y * w + x];
          if (val > peakVal) {
            peakVal = val;
            snapX = x;
            snapY = y;
          }
        }
      }
      if (peakVal < 8) {
        snapX = lx;
        snapY = ly;
      }

      const template = extractNormalizedPatch(this.luma, w, h, snapX, snapY);
      this.tracks.push({
        id: this.nextTrackId++,
        x: snapX,
        y: snapY,
        width: 14,
        height: 14,
        vx: 0,
        vy: 0,
        confidence: 0.9,
        snr: peakVal / Math.max(stdSal, 1),
        ageFrames: 5,
        missedFrames: 0,
        source: "manual-lock",
        isManualLock: true,
        lastMlMs: 0,
        template,
        trail: [{ x: snapX / w, y: snapY / h }],
      });
    }

    // 7. Extract compact sky-object candidate blobs
    const blobs = this.extractCandidateBlobs(stdSal);

    // 8. Predict existing tracks forward + run NCC template lock on manual/mature tracks
    const matchedBlobIndices = new Set<number>();

    for (const track of this.tracks) {
      const predX = track.x + track.vx * dtSec + egoDx;
      const predY = track.y + track.vy * dtSec + egoDy;
      let updated = false;

      // Priority A: NCC template matching for manual locks or tracks with strong template
      if (track.template && (track.isManualLock || track.ageFrames >= 3)) {
        const ncc = matchTemplateNcc(
          this.luma,
          w,
          h,
          track.template,
          predX,
          predY,
          track.isManualLock ? 14 : 9
        );
        const minNcc = track.isManualLock ? 0.42 : 0.62;
        if (ncc && ncc.score >= minNcc) {
          // If a detected blob is very close to the NCC peak, refine center with blob centroid
          let bestBlobIdx = -1;
          let bestBlobDist = 9;
          for (let b = 0; b < blobs.length; b++) {
            if (matchedBlobIndices.has(b)) continue;
            const d = Math.hypot(blobs[b].x - ncc.x, blobs[b].y - ncc.y);
            if (d < bestBlobDist) {
              bestBlobDist = d;
              bestBlobIdx = b;
            }
          }

          let measX = ncc.x;
          let measY = ncc.y;
          if (bestBlobIdx >= 0) {
            matchedBlobIndices.add(bestBlobIdx);
            const blob = blobs[bestBlobIdx];
            measX = ncc.x * 0.5 + blob.x * 0.5;
            measY = ncc.y * 0.5 + blob.y * 0.5;
            track.width = track.width * 0.7 + blob.width * 0.3;
            track.height = track.height * 0.7 + blob.height * 0.3;
            track.snr = blob.snr;
          }

          const rawVx = (measX - track.x - egoDx) / dtSec;
          const rawVy = (measY - track.y - egoDy) / dtSec;
          track.vx = track.vx * 0.72 + rawVx * 0.28;
          track.vy = track.vy * 0.72 + rawVy * 0.28;
          track.x = measX;
          track.y = measY;
          track.ageFrames++;
          track.missedFrames = 0;
          track.confidence = Math.min(
            0.99,
            track.confidence * 0.75 + Math.max(0.5, ncc.score) * 0.25
          );
          updated = true;

          // Gently adapt template when correlation is high
          if (ncc.score > 0.72) {
            const freshTpl = extractNormalizedPatch(this.luma, w, h, track.x, track.y);
            if (freshTpl) {
              let normSq = 0;
              for (let i = 0; i < PATCH_LEN; i++) {
                const blended = track.template[i] * 0.9 + freshTpl[i] * 0.1;
                track.template[i] = blended;
                normSq += blended * blended;
              }
              const inv = normSq > 1e-6 ? 1 / Math.sqrt(normSq) : 1;
              for (let i = 0; i < PATCH_LEN; i++) track.template[i] *= inv;
            }
          }
        }
      }

      // Priority B: Nearest gated blob association
      if (!updated) {
        let bestBlobIdx = -1;
        let bestDist = 18;
        for (let b = 0; b < blobs.length; b++) {
          if (matchedBlobIndices.has(b)) continue;
          const d = Math.hypot(blobs[b].x - predX, blobs[b].y - predY);
          if (d < bestDist) {
            bestDist = d;
            bestBlobIdx = b;
          }
        }

        if (bestBlobIdx >= 0) {
          matchedBlobIndices.add(bestBlobIdx);
          const blob = blobs[bestBlobIdx];
          const rawVx = (blob.x - track.x - egoDx) / dtSec;
          const rawVy = (blob.y - track.y - egoDy) / dtSec;
          track.vx = track.vx * 0.65 + rawVx * 0.35;
          track.vy = track.vy * 0.65 + rawVy * 0.35;
          track.x = blob.x;
          track.y = blob.y;
          track.width = track.width * 0.6 + blob.width * 0.4;
          track.height = track.height * 0.6 + blob.height * 0.4;
          track.snr = blob.snr;
          track.ageFrames++;
          track.missedFrames = 0;
          track.confidence = Math.min(0.95, 0.35 + Math.min(0.6, track.ageFrames * 0.08));
          if (!track.template) {
            track.template = extractNormalizedPatch(this.luma, w, h, track.x, track.y);
          }
          updated = true;
        }
      }

      if (!updated) {
        track.x = predX;
        track.y = predY;
        track.missedFrames++;
        track.confidence *= 0.88;
      }

      // Downgrade expired ML boost after 2.5s without ML refresh
      if (
        (track.source === "hybrid" || track.source === "tfjs-ml") &&
        timestampMs - track.lastMlMs > 2500
      ) {
        track.source = track.isManualLock ? "manual-lock" : "cv-sky";
      }

      // Append normalized trail point
      track.trail.push({ x: track.x / w, y: track.y / h });
      if (track.trail.length > 20) {
        track.trail.shift();
      }
    }

    // 9. Spawn new tracks for unmatched high-SNR blobs
    for (let b = 0; b < blobs.length; b++) {
      if (matchedBlobIndices.has(b)) continue;
      if (this.tracks.length >= this.maxTracks * 2) break;
      const blob = blobs[b];
      const template = extractNormalizedPatch(this.luma, w, h, blob.x, blob.y);
      this.tracks.push({
        id: this.nextTrackId++,
        x: blob.x,
        y: blob.y,
        width: blob.width,
        height: blob.height,
        vx: 0,
        vy: 0,
        confidence: Math.min(0.75, 0.25 + blob.snr * 0.05),
        snr: blob.snr,
        ageFrames: 1,
        missedFrames: 0,
        source: "cv-sky",
        isManualLock: false,
        lastMlMs: 0,
        template,
        trail: [{ x: blob.x / w, y: blob.y / h }],
      });
    }

    // 10. Prune lost or out-of-bounds tracks
    this.tracks = this.tracks.filter((track) => {
      const maxMissed = track.isManualLock ? 24 : 7;
      if (track.missedFrames > maxMissed) return false;
      if (
        track.x < -10 ||
        track.x > w + 10 ||
        track.y < -10 ||
        track.y > h + 10
      ) {
        return false;
      }
      return true;
    });

    // Save current luma for next frame
    if (!this.prevLuma) {
      this.prevLuma = new Float32Array(n);
    }
    this.prevLuma.set(this.luma);

    // Return mature or manual/ML tracks sorted by confidence
    return this.tracks
      .filter(
        (t) =>
          t.isManualLock ||
          t.source === "tfjs-ml" ||
          t.source === "hybrid" ||
          (t.ageFrames >= 3 && t.missedFrames <= 2)
      )
      .sort((a, b) => {
        if (a.isManualLock !== b.isManualLock) return a.isManualLock ? -1 : 1;
        return b.confidence - a.confidence;
      })
      .slice(0, this.maxTracks)
      .map((t) => ({
        id: t.id,
        x: t.x / w,
        y: t.y / h,
        width: Math.max(10, t.width) / w,
        height: Math.max(10, t.height) / h,
        vx: t.vx / w,
        vy: t.vy / h,
        confidence: Math.round(t.confidence * 100) / 100,
        snr: Math.round(t.snr * 10) / 10,
        ageFrames: t.ageFrames,
        source: t.source,
        isManualLock: t.isManualLock,
        trail: t.trail.slice(),
      }));
  }

  private extractCandidateBlobs(stdSal: number): ExtractedBlob[] {
    const w = this.width;
    const h = this.height;
    const n = w * h;
    this.visited.fill(0);

    const blobs: ExtractedBlob[] = [];
    const denom = Math.max(stdSal, 1.5);

    for (let i = 0; i < n; i++) {
      if (this.mask[i] === 0 || this.visited[i] === 1) continue;

      let head = 0;
      let tail = 0;
      this.queue[tail++] = i;
      this.visited[i] = 1;

      let area = 0;
      let sumW = 0;
      let sumX = 0;
      let sumY = 0;
      let minX = w;
      let maxX = 0;
      let minY = h;
      let maxY = 0;
      let peakSal = 0;

      while (head < tail) {
        const idx = this.queue[head++];
        const y = Math.floor(idx / w);
        const x = idx - y * w;
        const sal = this.saliency[idx];

        area++;
        sumW += sal;
        sumX += x * sal;
        sumY += y * sal;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        if (sal > peakSal) peakSal = sal;

        // 4-connected neighbors
        if (x > 0 && this.mask[idx - 1] && !this.visited[idx - 1]) {
          this.visited[idx - 1] = 1;
          this.queue[tail++] = idx - 1;
        }
        if (x + 1 < w && this.mask[idx + 1] && !this.visited[idx + 1]) {
          this.visited[idx + 1] = 1;
          this.queue[tail++] = idx + 1;
        }
        if (y > 0 && this.mask[idx - w] && !this.visited[idx - w]) {
          this.visited[idx - w] = 1;
          this.queue[tail++] = idx - w;
        }
        if (y + 1 < h && this.mask[idx + w] && !this.visited[idx + w]) {
          this.visited[idx + w] = 1;
          this.queue[tail++] = idx + w;
        }
      }

      if (area < 3 || area > 650) continue;

      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;
      const aspect = Math.max(bw, bh) / Math.max(1, Math.min(bw, bh));
      // Reject thin edge lines (power lines, window frames, horizon artifacts)
      if (aspect > 4.5 && area > 20) continue;

      const cx = sumW > 0 ? sumX / sumW : (minX + maxX) / 2;
      const cy = sumW > 0 ? sumY / sumW : (minY + maxY) / 2;
      const snr = peakSal / denom;

      blobs.push({
        x: cx,
        y: cy,
        width: Math.max(6, bw + 4),
        height: Math.max(6, bh + 4),
        area,
        snr,
      });
    }

    blobs.sort((a, b) => b.snr - a.snr);
    return blobs.slice(0, 20);
  }
}
