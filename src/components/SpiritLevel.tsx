import React, { useEffect, useRef, useState } from 'react';
import { Lock, RotateCcw, Target, Unlock } from 'lucide-react';
import { clamp } from '../lib/orientationMath';
import type { LiveTelemetry } from '../types/compass';

interface SpiritLevelProps {
  subscribeFrame: (fn: (telemetry: LiveTelemetry) => void) => () => void;
  onHapticSnap?: () => void;
}

const SIZE = 360;
const CX = 180;
const CY = 180;
const MAX_BUBBLE_RADIUS = 112;
const LEVEL_TOLERANCE_DEG = 0.6;
const EDGE_ENTER_TILT_DEG = 58;
const EDGE_EXIT_TILT_DEG = 46;

interface ZeroOffset {
  pitch: number;
  roll: number;
  edgeRoll: number;
}

/**
 * Dedicated 60fps Spirit Level (Nível de Bolha) component.
 * - Flat Surface Mode (< 58° tilt): 2D dual-axis bullseye spirit level with concentric degree rings
 * - Edge / Wall Clinometer Mode (≥ 58° tilt): 1D rotating horizon bar for shelves, frames & walls
 * - Supports Relative Zero (Tare) calibration and Hold/Freeze reading for tight spaces.
 * All 60Hz transforms and numeric readouts update imperatively via DOM refs (zero React re-renders).
 */
export const SpiritLevel: React.FC<SpiritLevelProps> = ({
  subscribeFrame,
  onHapticSnap,
}) => {
  const [surfaceMode, setSurfaceMode] = useState<'flat' | 'edge'>('flat');
  const [isHeld, setIsHeld] = useState(false);
  const [zeroOffset, setZeroOffset] = useState<ZeroOffset | null>(null);

  // Refs synced to low-frequency state for the 60fps imperative loop
  const surfaceModeRef = useRef<'flat' | 'edge'>('flat');
  const isHeldRef = useRef(false);
  const zeroOffsetRef = useRef<ZeroOffset | null>(null);
  const onHapticSnapRef = useRef(onHapticSnap);
  isHeldRef.current = isHeld;
  zeroOffsetRef.current = zeroOffset;
  onHapticSnapRef.current = onHapticSnap;

  // Latest raw sample ref for Set Zero capture
  const latestRawRef = useRef({ pitch: 0, roll: 0, edgeRoll: 0 });
  const wasAlignedRef = useRef(false);

  // 60fps imperative DOM/SVG refs
  const mainAngleRef = useRef<HTMLSpanElement | null>(null);
  const statusLabelRef = useRef<HTMLSpanElement | null>(null);
  const axisXRef = useRef<HTMLSpanElement | null>(null);
  const axisYRef = useRef<HTMLSpanElement | null>(null);
  const bullseyeBubbleRef = useRef<SVGGElement | null>(null);
  const bullseyeCounterRef = useRef<SVGGElement | null>(null);
  const bullseyeOuterRingRef = useRef<SVGCircleElement | null>(null);
  const edgeHorizonGroupRef = useRef<SVGGElement | null>(null);
  const edgeBubbleRef = useRef<SVGGElement | null>(null);
  const edgeTargetRingRef = useRef<SVGCircleElement | null>(null);

  useEffect(() => {
    return subscribeFrame((t) => {
      if (isHeldRef.current) return;

      latestRawRef.current = {
        pitch: t.pitchDeg,
        roll: t.rollDeg,
        edgeRoll: t.arHorizonRollDeg,
      };

      // Hysteresis between 2D Flat Bullseye and 1D Edge/Wall Clinometer
      let mode = surfaceModeRef.current;
      if (mode === 'flat' && t.tiltDeg >= EDGE_ENTER_TILT_DEG) {
        mode = 'edge';
        surfaceModeRef.current = 'edge';
        setSurfaceMode('edge');
      } else if (mode === 'edge' && t.tiltDeg <= EDGE_EXIT_TILT_DEG) {
        mode = 'flat';
        surfaceModeRef.current = 'flat';
        setSurfaceMode('flat');
      }

      const offset = zeroOffsetRef.current;

      if (mode === 'flat') {
        const adjPitch = t.pitchDeg - (offset?.pitch ?? 0);
        const adjRoll = t.rollDeg - (offset?.roll ?? 0);
        const totalTilt = Math.hypot(adjPitch, adjRoll);
        const aligned = Math.abs(adjPitch) <= LEVEL_TOLERANCE_DEG && Math.abs(adjRoll) <= LEVEL_TOLERANCE_DEG;

        if (aligned && !wasAlignedRef.current) {
          onHapticSnapRef.current?.();
        }
        wasAlignedRef.current = aligned;

        if (mainAngleRef.current) {
          mainAngleRef.current.textContent = `${totalTilt.toFixed(1)}°`;
          mainAngleRef.current.dataset.level = aligned ? 'true' : 'false';
        }
        if (statusLabelRef.current) {
          statusLabelRef.current.textContent = aligned ? 'Level' : '2D Surface Level';
          statusLabelRef.current.dataset.level = aligned ? 'true' : 'false';
        }
        if (axisXRef.current) {
          const sign = adjRoll > 0.05 ? '+' : '';
          axisXRef.current.textContent = `${sign}${adjRoll.toFixed(1)}°`;
        }
        if (axisYRef.current) {
          const sign = adjPitch > 0.05 ? '+' : '';
          axisYRef.current.textContent = `${sign}${adjPitch.toFixed(1)}°`;
        }

        // Map ±30° smoothly onto bullseye radius with nonlinear center sensitivity
        const maxRange = 30;
        const rawDx = clamp(adjRoll / maxRange, -1, 1) * MAX_BUBBLE_RADIUS;
        const rawDy = clamp(-adjPitch / maxRange, -1, 1) * MAX_BUBBLE_RADIUS;
        const dist = Math.hypot(rawDx, rawDy);
        const scale = dist > MAX_BUBBLE_RADIUS ? MAX_BUBBLE_RADIUS / dist : 1;
        const dx = rawDx * scale;
        const dy = rawDy * scale;

        if (bullseyeBubbleRef.current) {
          bullseyeBubbleRef.current.style.transform = `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0)`;
          bullseyeBubbleRef.current.dataset.level = aligned ? 'true' : 'false';
        }
        if (bullseyeCounterRef.current) {
          bullseyeCounterRef.current.style.transform = `translate3d(${(-dx * 0.5).toFixed(2)}px, ${(-dy * 0.5).toFixed(2)}px, 0)`;
          bullseyeCounterRef.current.dataset.level = aligned ? 'true' : 'false';
        }
        if (bullseyeOuterRingRef.current) {
          bullseyeOuterRingRef.current.dataset.level = aligned ? 'true' : 'false';
        }
      } else {
        // 1D Edge / Wall Clinometer Mode
        let edgeAngle = t.arHorizonRollDeg - (offset?.edgeRoll ?? 0);
        // Normalize into [-180, 180]
        edgeAngle = ((edgeAngle + 540) % 360) - 180;

        // Check alignment near 0° (horizontal) or ±90° (plumb vertical)
        const distToHoriz = Math.abs(edgeAngle);
        const distToVert = Math.abs(Math.abs(edgeAngle) - 90);
        const alignedHoriz = distToHoriz <= LEVEL_TOLERANCE_DEG;
        const alignedVert = distToVert <= LEVEL_TOLERANCE_DEG;
        const aligned = alignedHoriz || alignedVert;

        if (aligned && !wasAlignedRef.current) {
          onHapticSnapRef.current?.();
        }
        wasAlignedRef.current = aligned;

        if (mainAngleRef.current) {
          const sign = edgeAngle > 0.05 ? '+' : '';
          mainAngleRef.current.textContent = `${sign}${edgeAngle.toFixed(1)}°`;
          mainAngleRef.current.dataset.level = aligned ? 'true' : 'false';
        }
        if (statusLabelRef.current) {
          statusLabelRef.current.textContent = alignedVert
            ? 'Plumb Vertical (90°)'
            : alignedHoriz
              ? 'Level (0°)'
              : 'Edge Clinometer';
          statusLabelRef.current.dataset.level = aligned ? 'true' : 'false';
        }
        if (axisXRef.current) {
          const sign = edgeAngle > 0.05 ? '+' : '';
          axisXRef.current.textContent = `${sign}${edgeAngle.toFixed(1)}°`;
        }
        if (axisYRef.current) {
          const elev = t.arElevationDeg;
          const sign = elev > 0.05 ? '+' : '';
          axisYRef.current.textContent = `${sign}${elev.toFixed(1)}°`;
        }

        if (edgeHorizonGroupRef.current) {
          edgeHorizonGroupRef.current.style.transform = `rotate(${(-edgeAngle).toFixed(2)}deg)`;
          edgeHorizonGroupRef.current.dataset.level = aligned ? 'true' : 'false';
        }
        if (edgeBubbleRef.current) {
          const bubbleShiftX = clamp(edgeAngle / 30, -1, 1) * 96;
          edgeBubbleRef.current.style.transform = `translate3d(${bubbleShiftX.toFixed(2)}px, 0, 0)`;
          edgeBubbleRef.current.dataset.level = aligned ? 'true' : 'false';
        }
        if (edgeTargetRingRef.current) {
          edgeTargetRingRef.current.dataset.level = aligned ? 'true' : 'false';
        }
      }
    });
  }, [subscribeFrame]);

  const handleToggleZero = () => {
    if (zeroOffset) {
      setZeroOffset(null);
      onHapticSnap?.();
    } else {
      setZeroOffset({ ...latestRawRef.current });
      onHapticSnap?.();
    }
  };

  const handleToggleHold = () => {
    setIsHeld((prev) => !prev);
    onHapticSnap?.();
  };

  return (
    <div className="flex flex-col items-center justify-center w-full select-none">
      {/* Hero Tabular Inclination Readout */}
      <div className="flex flex-col items-center mb-3 sm:mb-4">
        <span
          ref={mainAngleRef}
          data-level="true"
          className="font-mono-tabular text-[52px] sm:text-[58px] leading-none font-semibold tracking-tight text-[#111318] dark:text-[#F4F6FA] transition-colors data-[level=true]:text-[#16A34A] dark:data-[level=true]:text-[#22C55E]"
        >
          0.0°
        </span>

        {/* Clean Unboxed Status & Axis Metadata */}
        <div className="mt-1.5 flex items-center gap-2 text-xs text-[#5B6270] dark:text-[#8D95A5]">
          <span
            ref={statusLabelRef}
            data-level="true"
            className="font-medium transition-colors data-[level=true]:text-[#16A34A] dark:data-[level=true]:text-[#22C55E]"
          >
            {surfaceMode === 'flat' ? 'Level' : 'Edge Clinometer'}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {zeroOffset ? 'Relative Zero' : 'True Gravity'}
          </span>
          {isHeld && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-[#0A59F7] dark:text-[#6CA0FF] font-medium">Held</span>
            </>
          )}
        </div>
      </div>

      {/* Precision Circular Spirit Level Stage (Matches CompassDial footprint) */}
      <div className="relative w-full max-w-[336px] sm:max-w-[368px] aspect-square flex items-center justify-center">
        <svg
          viewBox={`0 0 ${SIZE} ${SIZE}`}
          role="button"
          tabIndex={0}
          aria-label={isHeld ? 'Spirit level reading held. Press to resume.' : 'Spirit level dial. Press to hold reading.'}
          onClick={handleToggleHold}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              handleToggleHold();
            }
          }}
          className="w-full h-full touch-none cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0A59F7] rounded-full"
        >
          {/* Outer Instrument Bezel */}
          <circle
            ref={surfaceMode === 'flat' ? bullseyeOuterRingRef : edgeTargetRingRef}
            cx={CX}
            cy={CY}
            r={164}
            data-level="true"
            className="fill-[#FFFFFF] dark:fill-[#101218] stroke-[#E2E6EC] dark:stroke-[#222631] transition-colors data-[level=true]:stroke-[#16A34A]/65 dark:data-[level=true]:stroke-[#22C55E]/65"
            strokeWidth="1.5"
          />

          {surfaceMode === 'flat' ? (
            /* ===== 2D FLAT BULLSEYE SPIRIT LEVEL ===== */
            <g>
              {/* Concentric Calibrated Degree Rings (10°, 20°, 30°) */}
              <circle
                cx={CX}
                cy={CY}
                r={126}
                fill="none"
                className="stroke-[#E8ECF2] dark:stroke-[#1B1F2A]"
                strokeWidth="1"
              />
              <circle
                cx={CX}
                cy={CY}
                r={84}
                fill="none"
                className="stroke-[#E8ECF2] dark:stroke-[#1B1F2A]"
                strokeWidth="1"
                strokeDasharray="3 4"
              />
              <circle
                cx={CX}
                cy={CY}
                r={42}
                fill="none"
                className="stroke-[#D0D6E0] dark:stroke-[#2A303E]"
                strokeWidth="1.25"
              />

              {/* Full-Span Hairline Crosshairs */}
              <line
                x1={CX - 150}
                y1={CY}
                x2={CX + 150}
                y2={CY}
                className="stroke-[#E2E6EC] dark:stroke-[#202532]"
                strokeWidth="1"
              />
              <line
                x1={CX}
                y1={CY - 150}
                x2={CX}
                y2={CY + 150}
                className="stroke-[#E2E6EC] dark:stroke-[#202532]"
                strokeWidth="1"
              />

              {/* Degree Ring Labels */}
              <text
                x={CX + 46}
                y={CY - 6}
                className="font-mono-tabular fill-[#8D95A5] dark:fill-[#5E677A] text-[9.5px]"
              >
                10°
              </text>
              <text
                x={CX + 88}
                y={CY - 6}
                className="font-mono-tabular fill-[#8D95A5] dark:fill-[#5E677A] text-[9.5px]"
              >
                20°
              </text>
              <text
                x={CX + 130}
                y={CY - 6}
                className="font-mono-tabular fill-[#8D95A5] dark:fill-[#5E677A] text-[9.5px]"
              >
                30°
              </text>

              {/* Optical Counter-Disc (Subtle Huawei/Apple dual-circle alignment overlap) */}
              <g
                ref={bullseyeCounterRef}
                data-level="true"
                style={{ willChange: 'transform' }}
                className="group"
              >
                <circle
                  cx={CX}
                  cy={CY}
                  r={38}
                  className="fill-[#0A59F7]/[0.07] dark:fill-[#2C73FF]/[0.11] stroke-[#0A59F7]/30 dark:stroke-[#2C73FF]/35 group-data-[level=true]:fill-[#16A34A]/14 dark:group-data-[level=true]:fill-[#22C55E]/16 group-data-[level=true]:stroke-[#16A34A]/50 dark:group-data-[level=true]:stroke-[#22C55E]/50 transition-colors"
                  strokeWidth="1.2"
                />
              </g>

              {/* Primary Moving Spirit Bubble (60fps translate3d) */}
              <g
                ref={bullseyeBubbleRef}
                data-level="true"
                style={{ willChange: 'transform' }}
                className="group"
              >
                <circle
                  cx={CX}
                  cy={CY}
                  r={38}
                  className="fill-[#111318]/[0.06] dark:fill-[#F4F6FA]/[0.08] stroke-[#111318] dark:stroke-[#F4F6FA] group-data-[level=true]:fill-[#16A34A]/18 dark:group-data-[level=true]:fill-[#22C55E]/22 group-data-[level=true]:stroke-[#16A34A] dark:group-data-[level=true]:stroke-[#22C55E] transition-colors"
                  strokeWidth="1.8"
                />
                <line
                  x1={CX - 11}
                  y1={CY}
                  x2={CX + 11}
                  y2={CY}
                  className="stroke-[#111318] dark:stroke-[#F4F6FA] group-data-[level=true]:stroke-[#16A34A] dark:group-data-[level=true]:stroke-[#22C55E]"
                  strokeWidth="1.5"
                />
                <line
                  x1={CX}
                  y1={CY - 11}
                  x2={CX}
                  y2={CY + 11}
                  className="stroke-[#111318] dark:stroke-[#F4F6FA] group-data-[level=true]:stroke-[#16A34A] dark:group-data-[level=true]:stroke-[#22C55E]"
                  strokeWidth="1.5"
                />
              </g>

              {/* Center Fixed Pin */}
              <circle
                cx={CX}
                cy={CY}
                r={2.5}
                className="fill-[#111318] dark:fill-[#F4F6FA]"
              />
            </g>
          ) : (
            /* ===== 1D EDGE / WALL CLINOMETER LEVEL ===== */
            <g>
              {/* Fixed Outer Perimeter Reference Ticks (0°, ±15°, ±30°, ±45°, ±90°) */}
              {[-90, -45, -30, -15, 0, 15, 30, 45, 90].map((deg) => {
                const rad = (deg * Math.PI) / 180;
                const isMajor = deg === 0 || Math.abs(deg) === 90;
                const rOut = 152;
                const rIn = isMajor ? 136 : 143;
                return (
                  <g key={deg}>
                    <line
                      x1={CX + rOut * Math.cos(rad)}
                      y1={CY + rOut * Math.sin(rad)}
                      x2={CX + rIn * Math.cos(rad)}
                      y2={CY + rIn * Math.sin(rad)}
                      className={
                        isMajor
                          ? 'stroke-[#111318] dark:stroke-[#F4F6FA]'
                          : 'stroke-[#8B93A3] dark:stroke-[#5E677A]'
                      }
                      strokeWidth={isMajor ? 2.2 : 1.2}
                      strokeLinecap="round"
                    />
                    <line
                      x1={CX - rOut * Math.cos(rad)}
                      y1={CY - rOut * Math.sin(rad)}
                      x2={CX - rIn * Math.cos(rad)}
                      y2={CY - rIn * Math.sin(rad)}
                      className={
                        isMajor
                          ? 'stroke-[#111318] dark:stroke-[#F4F6FA]'
                          : 'stroke-[#8B93A3] dark:stroke-[#5E677A]'
                      }
                      strokeWidth={isMajor ? 2.2 : 1.2}
                      strokeLinecap="round"
                    />
                  </g>
                );
              })}

              {/* Fixed Horizontal Reference Sightline */}
              <line
                x1={CX - 144}
                y1={CY}
                x2={CX - 54}
                y2={CY}
                className="stroke-[#D0D6E0] dark:stroke-[#2A303E]"
                strokeWidth="1.25"
                strokeDasharray="4 4"
              />
              <line
                x1={CX + 54}
                y1={CY}
                x2={CX + 144}
                y2={CY}
                className="stroke-[#D0D6E0] dark:stroke-[#2A303E]"
                strokeWidth="1.25"
                strokeDasharray="4 4"
              />

              {/* Rotating True-Gravity Horizon Bar (60fps rotate) */}
              <g
                ref={edgeHorizonGroupRef}
                data-level="true"
                style={{
                  transformOrigin: `${CX}px ${CY}px`,
                  willChange: 'transform',
                }}
                className="group"
              >
                <line
                  x1={CX - 134}
                  y1={CY}
                  x2={CX + 134}
                  y2={CY}
                  className="stroke-[#0A59F7] dark:stroke-[#2C73FF] group-data-[level=true]:stroke-[#16A34A] dark:group-data-[level=true]:stroke-[#22C55E] transition-colors"
                  strokeWidth="3"
                  strokeLinecap="round"
                />
                {/* Vial Center Framing Marks */}
                <line
                  x1={CX - 22}
                  y1={CY - 12}
                  x2={CX - 22}
                  y2={CY + 12}
                  className="stroke-[#111318] dark:stroke-[#F4F6FA]"
                  strokeWidth="1.5"
                />
                <line
                  x1={CX + 22}
                  y1={CY - 12}
                  x2={CX + 22}
                  y2={CY + 12}
                  className="stroke-[#111318] dark:stroke-[#F4F6FA]"
                  strokeWidth="1.5"
                />
              </g>

              {/* Linear Vial Bubble (60fps translate3d) */}
              <g
                ref={edgeBubbleRef}
                data-level="true"
                style={{ willChange: 'transform' }}
                className="group"
              >
                <rect
                  x={CX - 18}
                  y={CY - 10}
                  width={36}
                  height={20}
                  rx={10}
                  className="fill-[#0A59F7]/20 dark:fill-[#2C73FF]/25 stroke-[#0A59F7] dark:stroke-[#2C73FF] group-data-[level=true]:fill-[#16A34A]/25 dark:group-data-[level=true]:fill-[#22C55E]/30 group-data-[level=true]:stroke-[#16A34A] dark:group-data-[level=true]:stroke-[#22C55E] transition-colors"
                  strokeWidth="1.75"
                />
              </g>
            </g>
          )}
        </svg>
      </div>

      {/* Dual-Axis Tabular Readouts + Hold & Set Zero Controls */}
      <div className="w-full max-w-[380px] mt-4 pt-4 border-t border-[#E2E6EC] dark:border-[#1E222D]">
        <div className="grid grid-cols-2 gap-4 text-center">
          <div>
            <div className="text-[11px] text-[#5B6270] dark:text-[#8D95A5]">
              {surfaceMode === 'flat' ? 'Roll (X-Axis)' : 'Edge Angle'}
            </div>
            <span
              ref={axisXRef}
              className="mt-0.5 block font-mono-tabular text-base font-semibold text-[#111318] dark:text-[#F4F6FA]"
            >
              0.0°
            </span>
          </div>
          <div>
            <div className="text-[11px] text-[#5B6270] dark:text-[#8D95A5]">
              {surfaceMode === 'flat' ? 'Pitch (Y-Axis)' : 'Forward Tilt'}
            </div>
            <span
              ref={axisYRef}
              className="mt-0.5 block font-mono-tabular text-base font-semibold text-[#111318] dark:text-[#F4F6FA]"
            >
              0.0°
            </span>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={handleToggleHold}
            className={`min-h-[44px] flex-1 px-4 py-2 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
              isHeld
                ? 'bg-[#0A59F7] text-white'
                : 'bg-[#FFFFFF] dark:bg-[#12141A] text-[#111318] dark:text-[#F4F6FA] border border-[#E2E6EC] dark:border-[#222631] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
            }`}
          >
            {isHeld ? (
              <>
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                Resume
              </>
            ) : (
              <>
                <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
                Hold Reading
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleToggleZero}
            className={`min-h-[44px] flex-1 px-4 py-2 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
              zeroOffset
                ? 'bg-[#111318] dark:bg-[#F4F6FA] text-white dark:text-[#111318]'
                : 'bg-[#FFFFFF] dark:bg-[#12141A] text-[#111318] dark:text-[#F4F6FA] border border-[#E2E6EC] dark:border-[#222631] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
            }`}
          >
            {zeroOffset ? (
              <>
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Reset 0°
              </>
            ) : (
              <>
                <Target className="w-3.5 h-3.5" aria-hidden="true" />
                Set Zero
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
