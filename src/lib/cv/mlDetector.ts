import type { MlBoxInput } from "@/lib/cv/skyTracker";

export type MlDetectorStatus = "idle" | "loading" | "ready" | "error";

interface CocoPrediction {
  bbox: [number, number, number, number];
  class: string;
  score: number;
}

interface CocoModel {
  detect: (
    img: HTMLVideoElement | HTMLCanvasElement,
    maxNumBoxes?: number,
    minScore?: number
  ) => Promise<CocoPrediction[]>;
}

/**
 * Lazily loaded TensorFlow.js COCO-SSD airplane detector.
 * Dynamically imports TF.js only when enabled so initial page load stays fast.
 */
export class MlAirplaneDetector {
  private model: CocoModel | null = null;
  private loadingPromise: Promise<void> | null = null;
  private status: MlDetectorStatus = "idle";
  private errorMessage: string | null = null;
  private busy = false;

  getStatus(): { status: MlDetectorStatus; errorMessage: string | null } {
    return { status: this.status, errorMessage: this.errorMessage };
  }

  async ensureLoaded(): Promise<boolean> {
    if (this.model) return true;
    if (this.loadingPromise) {
      await this.loadingPromise;
      return this.model !== null;
    }

    this.status = "loading";
    this.errorMessage = null;

    this.loadingPromise = (async () => {
      try {
        const [tf, cocoSsd] = await Promise.all([
          import("@tensorflow/tfjs"),
          import("@tensorflow-models/coco-ssd"),
        ]);
        await tf.ready();
        this.model = (await cocoSsd.load({
          base: "lite_mobilenet_v2",
        })) as unknown as CocoModel;
        this.status = "ready";
      } catch (err) {
        this.status = "error";
        this.errorMessage =
          err instanceof Error ? err.message : "Failed to initialize TF.js model.";
        this.model = null;
      } finally {
        this.loadingPromise = null;
      }
    })();

    await this.loadingPromise;
    return this.model !== null;
  }

  async detectAirplanes(
    source: HTMLVideoElement | HTMLCanvasElement,
    minScore = 0.22
  ): Promise<MlBoxInput[] | null> {
    if (!this.model || this.busy) return null;

    const width =
      source instanceof HTMLVideoElement ? source.videoWidth : source.width;
    const height =
      source instanceof HTMLVideoElement ? source.videoHeight : source.height;

    if (width <= 0 || height <= 0) return null;

    this.busy = true;
    try {
      const predictions = await this.model.detect(source, 10, minScore);
      const now = performance.now();
      const airplanes: MlBoxInput[] = [];

      for (const pred of predictions) {
        if (pred.class !== "airplane") continue;
        const [bx, by, bw, bh] = pred.bbox;
        airplanes.push({
          x: (bx + bw * 0.5) / width,
          y: (by + bh * 0.5) / height,
          width: bw / width,
          height: bh / height,
          score: pred.score,
          timestampMs: now,
        });
      }

      return airplanes;
    } catch {
      return null;
    } finally {
      this.busy = false;
    }
  }
}
