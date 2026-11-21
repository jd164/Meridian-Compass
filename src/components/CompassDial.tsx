import React, { useEffect, useMemo, useRef } from 'react';
import { Lock, Unlock } from 'lucide-react';
import {
  buildBearingArcPath,
  clamp,
  getCardinal16,
  normalizeAngle,
  shortestAngleDelta,
} from '../lib/orientationMath';
import type { LiveTelemetry, NorthMode } from '../types/compass';

interface CompassDialProps {
  subscribeFrame: (fn: (telemetry: LiveTelemetry) => void) => () => void;
  lockedBearing: number | null;
  northMode: NorthMode;
  declinationLabel: string;
  simulatorEnabled: boolean;
  onToggleLock: () => void;
  onSimulatorDragHeading: (headingDeg: number) => void;
}

const SIZE = 360;
const CX = 180;
const CY = 180;
const OUTER_TICK_R = 148;
const ARC_RADIUS = 148;
const MAX_BUBBLE_OFFSET = 25;

export const CompassDial: React.FC<CompassDialProps> = ({
  subscribeFrame,
  lockedBearing,
  northMode,
  declinationLabel,
  simulatorEnabled,
  onToggleLock,
  onSimulatorDragHeading,
}) => {
  // Imperative DOM refs updated at 60fps without triggering React re-renders
  const rotatingDialRef = useRef<SVGGElement | null>(null);
  const lockArcPathRef = useRef<SVGPathElement | null>(null);
  const lockMarkerGroupRef = useRef<SVGGElement | null>(null);
  const levelBubbleRef = useRef<SVGGElement | null>(null);
  const levelOuterRingRef = useRef<SVGCircleElement | null>(null);
  const headingNumRef = useRef<HTMLSpanElement | null>(null);
  const cardinalTextRef = useRef<HTMLSpanElement | null>(null);
  const lockDeltaTextRef = useRef<HTMLSpanElement | null>(null);
  const tiltStatusTextRef = useRef<HTMLSpanElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const lockedBearingRef = useRef<number | null>(lockedBearing);
  lockedBearingRef.current = lockedBearing;

  // Pointer tracking for tap-to-lock vs simulator dial drag
  const dragStateRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    startPointerAngle: number;
    startHeading: number;
  }>({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    startPointerAngle: 0,
    startHeading: 0,
  });
  const latestHeadingRef = useRef(0);

  // Precompute static 360° horological ticks & labels once
  const dialGeometry = useMemo(() => {
    const ticks: Array<{
      deg: number;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      kind: 'north' | 'cardinal' | 'major' | 'medium' | 'minor';
    }> = [];

    const degreeLabels: Array<{ deg: number; x: number; y: number }> = [];
    const cardinalLabels: Array<{ text: string; deg: number; x: number; y: number; isNorth: boolean }> = [];

    for (let deg = 0; deg < 360; deg += 2) {
      const rad = ((deg - 90) * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);

      const isNorth = deg === 0;
      const isCardinal = deg % 90 === 0;
      const isMajor = deg % 30 === 0;
      const isMedium = deg % 10 === 0;

      const length = isNorth ? 17 : isCardinal ? 15 : isMajor ? 13 : isMedium ? 9.5 : 5.5;
      const rOuter = OUTER_TICK_R;
      const rInner = rOuter - length;

      ticks.push({
        deg,
        x1: CX + rOuter * cos,
        y1: CY + rOuter * sin,
        x2: CX + rInner * cos,
        y2: CY + rInner * sin,
        kind: isNorth ? 'north' : isCardinal ? 'cardinal' : isMajor ? 'major' : isMedium ? 'medium' : 'minor',
      });

      if (isMajor) {
        const rNum = 117;
        degreeLabels.push({
          deg,
          x: CX + rNum * cos,
          y: CY + rNum * sin,
        });
      }
    }

    const cardinals = [
      { text: 'N', deg: 0, isNorth: true },
      { text: 'E', deg: 90, isNorth: false },
      { text: 'S', deg: 180, isNorth: false },
      { text: 'W', deg: 270, isNorth: false },
    ];
    for (const c of cardinals) {
      const rad = ((c.deg - 90) * Math.PI) / 180;
      const rCard = 88;
      cardinalLabels.push({
        ...c,
        x: CX + rCard * Math.cos(rad),
        y: CY + rCard * Math.sin(rad),
      });
    }

    return { ticks, degreeLabels, cardinalLabels };
  }, []);

  // Subscribe to the 60fps requestAnimationFrame telemetry stream
  useEffect(() => {
    return subscribeFrame((t) => {
      latestHeadingRef.current = t.activeHeadingDeg;
      const rounded = Math.round(normalizeAngle(t.activeHeadingDeg)) % 360;

      // 1. Rotate dial smoothly using continuous unwrapped angle (zero 359->0 snap!)
      if (rotatingDialRef.current) {
        rotatingDialRef.current.style.transform = `rotate(${-t.unwrappedDialDeg.toFixed(3)}deg)`;
      }

      // 2. Update Course Blue locked-bearing deviation arc & marker in screen frame
      const locked = lockedBearingRef.current;
      if (locked !== null) {
        const delta = shortestAngleDelta(t.activeHeadingDeg, locked);
        if (lockArcPathRef.current) {
          lockArcPathRef.current.setAttribute(
            'd',
            buildBearingArcPath(CX, CY, ARC_RADIUS, 0, delta)
          );
          lockArcPathRef.current.style.opacity = Math.abs(delta) >= 0.4 ? '1' : '0';
        }
        if (lockMarkerGroupRef.current) {
          lockMarkerGroupRef.current.style.transform = `rotate(${delta.toFixed(2)}deg)`;
          lockMarkerGroupRef.current.style.opacity = '1';
        }
        if (lockDeltaTextRef.current) {
          const roundedDelta = Math.round(delta);
          if (roundedDelta === 0) {
            lockDeltaTextRef.current.textContent = `On Course · ${locked}°`;
          } else {
            // If locked bearing is clockwise (+delta), user needs to turn right to meet it
            const dir = roundedDelta > 0 ? 'Turn R' : 'Turn L';
            lockDeltaTextRef.current.textContent = `Locked ${locked}° · ${Math.abs(roundedDelta)}° ${dir}`;
          }
        }
      } else {
        if (lockArcPathRef.current) {
          lockArcPathRef.current.setAttribute('d', '');
          lockArcPathRef.current.style.opacity = '0';
        }
        if (lockMarkerGroupRef.current) {
          lockMarkerGroupRef.current.style.opacity = '0';
        }
      }

      // 3. Update integrated center spirit level bubble via compositor translate3d
      const maxTiltDeg = 30;
      const rawDx = clamp(t.rollDeg / maxTiltDeg, -1, 1) * MAX_BUBBLE_OFFSET;
      const rawDy = clamp(-t.pitchDeg / maxTiltDeg, -1, 1) * MAX_BUBBLE_OFFSET;
      const dist = Math.hypot(rawDx, rawDy);
      const scale = dist > MAX_BUBBLE_OFFSET ? MAX_BUBBLE_OFFSET / dist : 1;
      const dx = rawDx * scale;
      const dy = rawDy * scale;

      if (levelBubbleRef.current) {
        levelBubbleRef.current.style.transform = `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0)`;
        levelBubbleRef.current.dataset.level = t.isLevel ? 'true' : 'false';
      }
      if (levelOuterRingRef.current) {
        levelOuterRingRef.current.dataset.level = t.isLevel ? 'true' : 'false';
      }

      // 4. Update tabular digital heading, cardinal, and spirit level readout text nodes
      if (headingNumRef.current) {
        headingNumRef.current.textContent = `${rounded}°`;
      }
      if (cardinalTextRef.current) {
        cardinalTextRef.current.textContent = getCardinal16(rounded);
      }
      if (tiltStatusTextRef.current) {
        if (t.regime === 'hint') {
          tiltStatusTextRef.current.textContent = 'Hold level or upright';
          tiltStatusTextRef.current.dataset.level = 'false';
        } else if (!t.reliable && t.hasReading) {
          tiltStatusTextRef.current.textContent = `Tilt ${Math.round(t.tiltDeg)}° · Hold flatter`;
          tiltStatusTextRef.current.dataset.level = 'false';
        } else {
          const combinedTilt = Math.hypot(t.pitchDeg, t.rollDeg);
          tiltStatusTextRef.current.textContent = t.isLevel
            ? 'Level · 0.0°'
            : `Tilt ${combinedTilt.toFixed(1)}°`;
          tiltStatusTextRef.current.dataset.level = t.isLevel ? 'true' : 'false';
        }
      }
    });
  }, [subscribeFrame]);

  const getPointerAngleFromCenter = (clientX: number, clientY: number): number => {
    const svg = svgRef.current;
    if (!svg) return 0;
    const rect = svg.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    return (Math.atan2(clientY - cy, clientX - cx) * 180) / Math.PI;
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    dragStateRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      startPointerAngle: getPointerAngleFromCenter(e.clientX, e.clientY),
      startHeading: latestHeadingRef.current,
    };
    if (simulatorEnabled) {
      e.currentTarget.setPointerCapture(e.pointerId);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const ds = dragStateRef.current;
    if (!ds.active || !simulatorEnabled) return;
    const dist = Math.hypot(e.clientX - ds.startX, e.clientY - ds.startY);
    if (dist > 8) {
      ds.moved = true;
      const currentAngle = getPointerAngleFromCenter(e.clientX, e.clientY);
      const deltaAngle = shortestAngleDelta(ds.startPointerAngle, currentAngle);
      // Dragging the dial counter-clockwise rotates the phone clockwise (heading increases)
      onSimulatorDragHeading(normalizeAngle(ds.startHeading - deltaAngle));
    }
  };

  const handlePointerUp = () => {
    const ds = dragStateRef.current;
    if (!ds.active) return;
    ds.active = false;
    if (!ds.moved) {
      onToggleLock();
    }
  };

  return (
    <div className="flex flex-col items-center justify-center w-full select-none">
      {/* Primary Tabular Heading Readout */}
      <div className="flex flex-col items-center mb-3 sm:mb-4">
        <div className="flex items-baseline gap-2.5">
          <span
            ref={cardinalTextRef}
            className="text-2xl sm:text-[26px] font-semibold tracking-tight text-[#111318] dark:text-[#F4F6FA]"
          >
            N
          </span>
          <span
            ref={headingNumRef}
            className="font-mono-tabular text-[52px] sm:text-[58px] leading-none font-semibold tracking-tight text-[#111318] dark:text-[#F4F6FA]"
          >
            0°
          </span>
        </div>

        {/* Clean Unboxed Metadata Line (Zero-Pill Discipline) */}
        <div className="mt-1.5 flex items-center gap-2 text-xs text-[#5B6270] dark:text-[#8D95A5]">
          <span>{northMode === 'true' ? 'True North' : 'Magnetic North'}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-tabular">{declinationLabel}</span>
          <span aria-hidden="true">·</span>
          <span
            ref={tiltStatusTextRef}
            data-level="true"
            className="font-mono-tabular transition-colors data-[level=true]:text-[#16A34A] dark:data-[level=true]:text-[#22C55E] data-[level=true]:font-medium"
          >
            Level · 0.0°
          </span>
        </div>
      </div>

      {/* Precision 360° Horological SVG Compass Dial */}
      <div className="relative w-full max-w-[336px] sm:max-w-[368px] aspect-square flex items-center justify-center">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${SIZE} ${SIZE}`}
          role="button"
          tabIndex={0}
          aria-label={
            lockedBearing !== null
              ? `Compass dial locked at ${lockedBearing} degrees. Press to unlock bearing.`
              : 'Compass dial. Press to lock current bearing.'
          }
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onToggleLock();
            }
          }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={() => {
            dragStateRef.current.active = false;
          }}
          className={`w-full h-full touch-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0A59F7] rounded-full ${
            simulatorEnabled ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
          }`}
        >
          {/* Outer subtle bezel surface */}
          <circle
            cx={CX}
            cy={CY}
            r={164}
            className="fill-[#FFFFFF] dark:fill-[#101218] stroke-[#E2E6EC] dark:stroke-[#222631]"
            strokeWidth="1.25"
          />

          {/* Subtle inner reference ring */}
          <circle
            cx={CX}
            cy={CY}
            r={104}
            fill="none"
            className="stroke-[#E8ECF2] dark:stroke-[#1B1F2A]"
            strokeWidth="1"
          />

          {/* Fixed Top Lubber Line (Index Needle at 12 o'clock) */}
          <line
            x1={CX}
            y1={12}
            x2={CX}
            y2={35}
            className="stroke-[#111318] dark:stroke-[#F4F6FA]"
            strokeWidth="2.75"
            strokeLinecap="round"
          />

          {/* Rotating 360° Dial Group (Driven at 60fps via CSS transform) */}
          <g
            ref={rotatingDialRef}
            style={{
              transformOrigin: `${CX}px ${CY}px`,
              willChange: 'transform',
            }}
          >
            {/* 180 Precision Graduation Ticks */}
            {dialGeometry.ticks.map((tick) => {
              if (tick.kind === 'north') {
                return (
                  <line
                    key={tick.deg}
                    x1={tick.x1}
                    y1={tick.y1}
                    x2={tick.x2}
                    y2={tick.y2}
                    stroke="#E84026"
                    strokeWidth="2.8"
                    strokeLinecap="round"
                  />
                );
              }
              if (tick.kind === 'cardinal') {
                return (
                  <line
                    key={tick.deg}
                    x1={tick.x1}
                    y1={tick.y1}
                    x2={tick.x2}
                    y2={tick.y2}
                    className="stroke-[#111318] dark:stroke-[#F4F6FA]"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />
                );
              }
              if (tick.kind === 'major') {
                return (
                  <line
                    key={tick.deg}
                    x1={tick.x1}
                    y1={tick.y1}
                    x2={tick.x2}
                    y2={tick.y2}
                    className="stroke-[#2D3340] dark:stroke-[#CFD6E4]"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                  />
                );
              }
              if (tick.kind === 'medium') {
                return (
                  <line
                    key={tick.deg}
                    x1={tick.x1}
                    y1={tick.y1}
                    x2={tick.x2}
                    y2={tick.y2}
                    className="stroke-[#8B93A3] dark:stroke-[#5E677A]"
                    strokeWidth="1.15"
                  />
                );
              }
              return (
                <line
                  key={tick.deg}
                  x1={tick.x1}
                  y1={tick.y1}
                  x2={tick.x2}
                  y2={tick.y2}
                  className="stroke-[#CFD5DF] dark:stroke-[#2D3342]"
                  strokeWidth="0.9"
                />
              );
            })}

            {/* Signature North Crimson Index Triangle */}
            <polygon
              points={`${CX},21 ${CX - 5.5},30 ${CX + 5.5},30`}
              fill="#E84026"
            />

            {/* 30° Degree Numerals */}
            {dialGeometry.degreeLabels.map((lbl) => (
              <text
                key={lbl.deg}
                x={lbl.x}
                y={lbl.y}
                textAnchor="middle"
                dominantBaseline="central"
                transform={`rotate(${lbl.deg}, ${lbl.x}, ${lbl.y})`}
                className="font-mono-tabular fill-[#5B6270] dark:fill-[#8D95A5] text-[10.5px] font-medium"
              >
                {lbl.deg}
              </text>
            ))}

            {/* Cardinal Letters (N, E, S, W) */}
            {dialGeometry.cardinalLabels.map((c) => (
              <text
                key={c.text}
                x={c.x}
                y={c.y}
                textAnchor="middle"
                dominantBaseline="central"
                transform={`rotate(${c.deg}, ${c.x}, ${c.y})`}
                className={
                  c.isNorth
                    ? 'fill-[#E84026] text-[22px] font-bold tracking-tight'
                    : 'fill-[#111318] dark:fill-[#F4F6FA] text-[19px] font-semibold tracking-tight'
                }
              >
                {c.text}
              </text>
            ))}
          </g>

          {/* Course Blue Locked-Bearing Deviation Arc (Screen-Frame Overlay, 60fps imperative) */}
          <path
            ref={lockArcPathRef}
            d=""
            fill="none"
            className="stroke-[#0A59F7] dark:stroke-[#2C73FF]"
            strokeWidth="4.5"
            strokeLinecap="round"
            style={{ opacity: 0 }}
          />

          {/* Course Blue Locked-Bearing Perimeter Target Marker */}
          <g
            ref={lockMarkerGroupRef}
            style={{
              transformOrigin: `${CX}px ${CY}px`,
              opacity: 0,
              willChange: 'transform',
            }}
          >
            <line
              x1={CX}
              y1={24}
              x2={CX}
              y2={42}
              className="stroke-[#0A59F7] dark:stroke-[#2C73FF]"
              strokeWidth="3"
              strokeLinecap="round"
            />
            <circle
              cx={CX}
              cy={22}
              r={3.5}
              className="fill-[#0A59F7] dark:fill-[#2C73FF]"
            />
          </g>

          {/* Integrated Center Spirit Level (Dual Concentric Crosshairs) */}
          <g>
            {/* Fixed Center Target Ring + Hairline Crosshair */}
            <circle
              ref={levelOuterRingRef}
              cx={CX}
              cy={CY}
              r={46}
              data-level="true"
              className="fill-[#F5F6F8]/80 dark:fill-[#161922]/85 stroke-[#D4DAE4] dark:stroke-[#2A303E] transition-colors data-[level=true]:stroke-[#16A34A]/60 dark:data-[level=true]:stroke-[#22C55E]/60"
              strokeWidth="1.25"
            />
            <line
              x1={CX - 54}
              y1={CY}
              x2={CX + 54}
              y2={CY}
              className="stroke-[#D0D6E0] dark:stroke-[#282E3C]"
              strokeWidth="1"
            />
            <line
              x1={CX}
              y1={CY - 54}
              x2={CX}
              y2={CY + 54}
              className="stroke-[#D0D6E0] dark:stroke-[#282E3C]"
              strokeWidth="1"
            />

            {/* Moving Inner Spirit Bubble Ring (60fps translate3d) */}
            <g
              ref={levelBubbleRef}
              data-level="true"
              style={{ willChange: 'transform' }}
              className="group"
            >
              <circle
                cx={CX}
                cy={CY}
                r={19}
                className="fill-[#111318]/[0.06] dark:fill-[#F4F6FA]/[0.08] stroke-[#5B6270] dark:stroke-[#8D95A5] group-data-[level=true]:fill-[#16A34A]/15 dark:group-data-[level=true]:fill-[#22C55E]/15 group-data-[level=true]:stroke-[#16A34A] dark:group-data-[level=true]:stroke-[#22C55E] transition-colors"
                strokeWidth="1.5"
              />
              <line
                x1={CX - 8}
                y1={CY}
                x2={CX + 8}
                y2={CY}
                className="stroke-[#111318] dark:stroke-[#F4F6FA] group-data-[level=true]:stroke-[#16A34A] dark:group-data-[level=true]:stroke-[#22C55E]"
                strokeWidth="1.4"
              />
              <line
                x1={CX}
                y1={CY - 8}
                x2={CX}
                y2={CY + 8}
                className="stroke-[#111318] dark:stroke-[#F4F6FA] group-data-[level=true]:stroke-[#16A34A] dark:group-data-[level=true]:stroke-[#22C55E]"
                strokeWidth="1.4"
              />
            </g>

            {/* Fixed Center Pin Dot */}
            <circle
              cx={CX}
              cy={CY}
              r={2.2}
              className="fill-[#111318] dark:fill-[#F4F6FA]"
            />
          </g>
        </svg>
      </div>

      {/* Tap-to-Lock Course Action & Delta Line */}
      <div className="mt-3 flex items-center justify-center min-h-[44px]">
        <button
          type="button"
          onClick={onToggleLock}
          className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-medium flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A59F7] ${
            lockedBearing !== null
              ? 'bg-[#0A59F7]/10 dark:bg-[#2C73FF]/15 text-[#0A59F7] dark:text-[#6CA0FF] border border-[#0A59F7]/25 dark:border-[#2C73FF]/30'
              : 'text-[#5B6270] dark:text-[#8D95A5] hover:text-[#111318] dark:hover:text-[#F4F6FA] hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
          }`}
        >
          {lockedBearing !== null ? (
            <>
              <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span ref={lockDeltaTextRef} className="font-mono-tabular">
                Locked {lockedBearing}°
              </span>
            </>
          ) : (
            <>
              <Unlock className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Tap dial to lock bearing</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};
