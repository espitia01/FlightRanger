"use client";

import type { FusedTarget } from "@/types/flight";

interface PolarRadarProps {
  targets: FusedTarget[];
  headingDeg: number;
  horizontalFovDeg: number;
  radiusKm: number;
  selectedTargetId: string | null;
  onSelectTarget: (targetId: string) => void;
}

const DEG_TO_RAD = Math.PI / 180;

export function PolarRadar({
  targets,
  headingDeg,
  horizontalFovDeg,
  radiusKm,
  selectedTargetId,
  onSelectTarget,
}: PolarRadarProps) {
  const size = 220;
  const cx = size / 2;
  const cy = size / 2;
  const maxR = 88;

  const halfFov = Math.min(70, Math.max(15, horizontalFovDeg / 2));
  const leftRad = (headingDeg - halfFov - 90) * DEG_TO_RAD;
  const rightRad = (headingDeg + halfFov - 90) * DEG_TO_RAD;
  const x1 = cx + Math.cos(leftRad) * maxR;
  const y1 = cy + Math.sin(leftRad) * maxR;
  const x2 = cx + Math.cos(rightRad) * maxR;
  const y2 = cy + Math.sin(rightRad) * maxR;
  const fovPath = `M ${cx} ${cy} L ${x1.toFixed(1)} ${y1.toFixed(1)} A ${maxR} ${maxR} 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)} Z`;

  const flightTargets = targets.filter((t) => t.flight !== null);

  return (
    <div className="flex flex-col items-center">
      <svg
        viewBox={`0 0 ${size} ${size}`}
        className="h-52 w-52 select-none"
        role="img"
        aria-label="Overhead sky radar"
      >
        <defs>
          <radialGradient id="radarBg" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="rgba(6, 182, 212, 0.12)" />
            <stop offset="100%" stopColor="rgba(2, 6, 23, 0.9)" />
          </radialGradient>
        </defs>

        <circle
          cx={cx}
          cy={cy}
          r={maxR}
          fill="url(#radarBg)"
          stroke="rgba(148, 163, 184, 0.28)"
          strokeWidth="1"
        />
        <circle
          cx={cx}
          cy={cy}
          r={maxR * 0.66}
          fill="none"
          stroke="rgba(148, 163, 184, 0.14)"
          strokeDasharray="3 4"
        />
        <circle
          cx={cx}
          cy={cy}
          r={maxR * 0.33}
          fill="none"
          stroke="rgba(148, 163, 184, 0.14)"
          strokeDasharray="3 4"
        />

        {/* Cross axes */}
        <line
          x1={cx}
          y1={cy - maxR}
          x2={cx}
          y2={cy + maxR}
          stroke="rgba(148, 163, 184, 0.12)"
        />
        <line
          x1={cx - maxR}
          y1={cy}
          x2={cx + maxR}
          y2={cy}
          stroke="rgba(148, 163, 184, 0.12)"
        />

        {/* Camera FOV cone */}
        <path
          d={fovPath}
          fill="rgba(34, 211, 238, 0.15)"
          stroke="rgba(34, 211, 238, 0.55)"
          strokeWidth="1"
        />

        {/* Cardinals */}
        <text
          x={cx}
          y={14}
          textAnchor="middle"
          className="fill-cyan-400 font-mono text-[10px] font-bold"
        >
          N
        </text>
        <text
          x={size - 10}
          y={cy + 3.5}
          textAnchor="middle"
          className="fill-slate-400 font-mono text-[9px]"
        >
          E
        </text>
        <text
          x={cx}
          y={size - 6}
          textAnchor="middle"
          className="fill-slate-400 font-mono text-[9px]"
        >
          S
        </text>
        <text
          x={10}
          y={cy + 3.5}
          textAnchor="middle"
          className="fill-slate-400 font-mono text-[9px]"
        >
          W
        </text>

        {/* Observer dot */}
        <circle cx={cx} cy={cy} r="3" fill="#22d3ee" />

        {/* Live flights */}
        {flightTargets.map((target) => {
          const pf = target.flight;
          if (!pf) return null;
          const distNorm = Math.min(1, pf.groundDistanceKm / Math.max(10, radiusKm));
          const rad = (pf.azimuthDeg - 90) * DEG_TO_RAD;
          const px = cx + Math.cos(rad) * distNorm * maxR;
          const py = cy + Math.sin(rad) * distNorm * maxR;
          const isSelected = target.id === selectedTargetId;
          const isFused =
            target.lockMode === "hybrid-adsb" ||
            target.lockMode === "ml-adsb" ||
            target.lockMode === "cv-adsb";

          return (
            <g
              key={target.id}
              transform={`translate(${px.toFixed(1)}, ${py.toFixed(1)})`}
              onClick={() => onSelectTarget(target.id)}
              className="cursor-pointer"
            >
              {isSelected && (
                <circle
                  r="9"
                  fill="none"
                  stroke={isFused ? "#34d399" : "#22d3ee"}
                  strokeWidth="1.4"
                />
              )}
              <circle
                r={isSelected ? "4.5" : "3.5"}
                fill={isFused ? "#34d399" : "#38bdf8"}
              />
              <text
                x="6"
                y="3"
                className="fill-slate-200 font-mono text-[8.5px] font-semibold"
              >
                {pf.flight.flightNumber}
              </text>
            </g>
          );
        })}
      </svg>

      <div className="mt-1 flex items-center gap-4 font-mono text-[10px] text-slate-400">
        <span>RANGE {radiusKm} KM</span>
        <span className="flex items-center gap-1 text-emerald-300">
          <span className="inline-block h-2 w-2 rounded-full bg-emerald-400" />
          CV LOCK
        </span>
        <span className="flex items-center gap-1 text-sky-300">
          <span className="inline-block h-2 w-2 rounded-full bg-sky-400" />
          ADS-B
        </span>
      </div>
    </div>
  );
}
