import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CameraOff, Lock, RefreshCw, Unlock } from 'lucide-react';
import {
  clamp,
  getCardinal16,
  normalizeAngle,
  shortestAngleDelta,
} from '../lib/orientationMath';
import type { LiveTelemetry, NorthMode } from '../types/compass';

interface ARViewfinderProps {
  subscribeFrame: (fn: (telemetry: LiveTelemetry) => void) => () => void;
  lockedBearing: number | null;
  northMode: NorthMode;
  formattedCoords: string | null;
  onToggleLock: () => void;
}

const PX_PER_DEG = 4.2;

export const ARViewfinder: React.FC<ARViewfinderProps> = ({
  subscribeFrame,
  lockedBearing,
  northMode,
  formattedCoords,
  onToggleLock,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraState, setCameraState] = useState<'loading' | 'active' | 'fallback'>('loading');
  const [cameraMessage, setCameraMessage] = useState<string | null>(null);

  // 60fps imperative HUD refs
  const tapeStripRef = useRef<HTMLDivElement | null>(null);
  const horizonGroupRef = useRef<HTMLDivElement | null>(null);
  const headingTextRef = useRef<HTMLSpanElement | null>(null);
  const cardinalTextRef = useRef<HTMLSpanElement | null>(null);
  const elevationTextRef = useRef<HTMLSpanElement | null>(null);
  const lockDeltaRef = useRef<HTMLSpanElement | null>(null);
  const lockedChevronRef = useRef<HTMLDivElement | null>(null);

  const lockedBearingRef = useRef<number | null>(lockedBearing);
  lockedBearingRef.current = lockedBearing;

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCamera = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraState('fallback');
      setCameraMessage('Rear camera unavailable on this browser. Showing horizon reticle.');
      return;
    }

    stopCamera();
    setCameraState('loading');
    setCameraMessage(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setCameraState('active');
    } catch (err) {
      setCameraState('fallback');
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError') {
        setCameraMessage('Camera permission denied. Allow camera access or use the horizon reticle.');
      } else {
        setCameraMessage('No rear camera detected. Using synthetic horizon sighting reticle.');
      }
    }
  }, [stopCamera]);

  useEffect(() => {
    void startCamera();
    return () => stopCamera();
  }, [startCamera, stopCamera]);

  // Build seamless 3x-repeated azimuth tape (-180° to +540° every 5°) so crossing North never snaps
  const tapeMarks = useMemo(() => {
    const items: Array<{ key: string; degRaw: number; degNorm: number; label: string | null; isNorth: boolean; major: boolean }> = [];
    for (let deg = -180; deg <= 540; deg += 5) {
      const norm = normalizeAngle(deg);
      const major = norm % 15 === 0;
      let label: string | null = null;
      if (norm === 0) label = 'N';
      else if (norm === 45) label = 'NE';
      else if (norm === 90) label = 'E';
      else if (norm === 135) label = 'SE';
      else if (norm === 180) label = 'S';
      else if (norm === 225) label = 'SW';
      else if (norm === 270) label = 'W';
      else if (norm === 315) label = 'NW';
      else if (norm % 30 === 0) label = String(norm);

      items.push({
        key: `t-${deg}`,
        degRaw: deg,
        degNorm: norm,
        label,
        isNorth: norm === 0,
        major,
      });
    }
    return items;
  }, []);

  // 60fps imperative HUD update loop driven by gimbal-lock-free rear-camera projection
  useEffect(() => {
    return subscribeFrame((t) => {
      const heading = normalizeAngle(t.activeHeadingDeg);
      const rounded = Math.round(heading) % 360;

      // Slide azimuth tape so `heading` sits dead-center under the fixed sight index
      if (tapeStripRef.current) {
        const offsetPx = -(heading + 180) * PX_PER_DEG;
        tapeStripRef.current.style.transform = `translate3d(${offsetPx.toFixed(2)}px, 0, 0)`;
      }

      // Counter-rotate horizon reticle by real 3D arHorizonRollDeg and shift vertically by elevation
      if (horizonGroupRef.current) {
        const elevPx = clamp(t.arElevationDeg * 1.8, -56, 56);
        horizonGroupRef.current.style.transform = `translate3d(0, ${elevPx.toFixed(1)}px, 0) rotate(${(-t.arHorizonRollDeg).toFixed(2)}deg)`;
      }

      if (headingTextRef.current) {
        headingTextRef.current.textContent = `${rounded}°`;
      }
      if (cardinalTextRef.current) {
        cardinalTextRef.current.textContent = getCardinal16(rounded);
      }
      if (elevationTextRef.current) {
        const elev = Math.round(t.arElevationDeg);
        elevationTextRef.current.textContent = `${elev > 0 ? '+' : ''}${elev}° Pitch`;
      }

      const locked = lockedBearingRef.current;
      if (locked !== null) {
        const delta = shortestAngleDelta(heading, locked);
        if (lockedChevronRef.current) {
          const clampedPx = clamp(delta * PX_PER_DEG, -145, 145);
          lockedChevronRef.current.style.opacity = '1';
          lockedChevronRef.current.style.transform = `translate3d(${clampedPx.toFixed(1)}px, 0, 0)`;
        }
        if (lockDeltaRef.current) {
          const rDelta = Math.round(delta);
          lockDeltaRef.current.textContent =
            rDelta === 0
              ? `Target ${locked}° · Aligned`
              : `Target ${locked}° · ${Math.abs(rDelta)}° ${rDelta > 0 ? 'Right' : 'Left'}`;
        }
      } else if (lockedChevronRef.current) {
        lockedChevronRef.current.style.opacity = '0';
      }
    });
  }, [subscribeFrame]);

  return (
    <div className="relative w-full max-w-[440px] h-[min(64vh,490px)] min-h-[380px] rounded-2xl overflow-hidden bg-[#0A0D14] border border-[#222631] select-none">
      {/* Live Rear Camera Feed */}
      <video
        ref={videoRef}
        playsInline
        muted
        autoPlay
        className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-300 ${
          cameraState === 'active' ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Synthetic Horizon Fallback (when rear camera is unavailable/denied) */}
      {cameraState !== 'active' && (
        <div className="absolute inset-0 bg-gradient-to-b from-[#0E1624] via-[#131C2B] to-[#090B10]">
          <div
            className="absolute inset-0 opacity-20"
            style={{
              backgroundImage:
                'linear-gradient(to right, rgba(255,255,255,0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.14) 1px, transparent 1px)',
              backgroundSize: '40px 40px',
            }}
          />
        </div>
      )}

      {/* Top Scrim + 60fps Azimuth Tape */}
      <div className="absolute top-0 inset-x-0 pt-3 pb-5 bg-gradient-to-b from-black/80 via-black/45 to-transparent z-10">
        <div className="relative h-12 overflow-hidden">
          {/* Fixed Center Sighting Pointer */}
          <div className="absolute left-1/2 top-0 -translate-x-1/2 z-20 flex flex-col items-center pointer-events-none">
            <div className="w-0 h-0 border-l-[5px] border-r-[5px] border-t-[7px] border-l-transparent border-r-transparent border-t-[#E84026]" />
            <div className="w-[1.5px] h-7 bg-white/90" />
          </div>

          {/* Course Blue Locked-Bearing Target Chevron */}
          <div
            ref={lockedChevronRef}
            style={{ opacity: 0, willChange: 'transform' }}
            className="absolute left-1/2 bottom-0 -ml-2 z-20 pointer-events-none flex flex-col items-center"
          >
            <div className="w-0 h-0 border-l-[5px] border-r-[5px] border-b-[7px] border-l-transparent border-r-transparent border-b-[#2C73FF]" />
          </div>

          {/* Sliding Tape Anchored at 50% */}
          <div className="absolute left-1/2 top-2 bottom-0">
            <div
              ref={tapeStripRef}
              style={{ willChange: 'transform' }}
              className="relative h-full"
            >
              {tapeMarks.map((m) => (
                <div
                  key={m.key}
                  style={{ left: `${(m.degRaw + 180) * PX_PER_DEG}px` }}
                  className="absolute top-0 -translate-x-1/2 flex flex-col items-center"
                >
                  <div
                    className={
                      m.isNorth
                        ? 'w-[2px] h-3.5 bg-[#E84026]'
                        : m.major
                          ? 'w-[1.5px] h-3 bg-white/85'
                          : 'w-[1px] h-2 bg-white/40'
                    }
                  />
                  {m.label && (
                    <span
                      className={`mt-1 text-[11px] font-mono-tabular ${
                        m.isNorth
                          ? 'text-[#EF4B32] font-bold'
                          : m.label.length <= 2 && isNaN(Number(m.label))
                            ? 'text-white font-semibold'
                            : 'text-white/70'
                      }`}
                    >
                      {m.label}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Center 3D Pitch/Roll Optical Sighting Reticle */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
        <div
          ref={horizonGroupRef}
          style={{ willChange: 'transform' }}
          className="relative flex items-center justify-center w-64 h-24"
        >
          {/* Left Horizon Wing */}
          <div className="w-16 h-[1.5px] bg-white/80 mr-6 shadow-sm" />
          {/* Center Optical Ring */}
          <div className="w-8 h-8 rounded-full border border-white/85 flex items-center justify-center">
            <div className="w-1.5 h-1.5 rounded-full bg-[#E84026]" />
          </div>
          {/* Right Horizon Wing */}
          <div className="w-16 h-[1.5px] bg-white/80 ml-6 shadow-sm" />
        </div>
      </div>

      {/* Camera Fallback Banner + Retry Control */}
      {cameraState === 'fallback' && cameraMessage && (
        <div className="absolute top-[72px] inset-x-4 z-20 flex items-center justify-between gap-3 rounded-xl bg-black/65 backdrop-blur-md border border-white/15 px-3.5 py-2.5 text-xs text-white/90">
          <div className="flex items-center gap-2 min-w-0">
            <CameraOff className="w-4 h-4 shrink-0 text-white/70" aria-hidden="true" />
            <span className="truncate">{cameraMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => void startCamera()}
            className="min-h-[36px] px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Retry
          </button>
        </div>
      )}

      {/* Bottom Scrim Telemetry & Bearing Lock Bar */}
      <div className="absolute bottom-0 inset-x-0 px-4 pt-10 pb-4 bg-gradient-to-t from-black/90 via-black/60 to-transparent z-10">
        <div className="flex items-end justify-between gap-3">
          <div>
            <div className="flex items-baseline gap-2">
              <span
                ref={cardinalTextRef}
                className="text-xl font-semibold text-white tracking-tight"
              >
                N
              </span>
              <span
                ref={headingTextRef}
                className="font-mono-tabular text-4xl leading-none font-semibold text-white"
              >
                0°
              </span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-white/75 font-mono-tabular">
              <span>{northMode === 'true' ? 'True (AR Camera)' : 'Magnetic (AR Camera)'}</span>
              <span aria-hidden="true">·</span>
              <span ref={elevationTextRef}>0° Pitch</span>
            </div>
            {formattedCoords && (
              <div className="mt-1 text-[11px] text-white/65 font-mono-tabular">
                {formattedCoords}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onToggleLock}
            className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
              lockedBearing !== null
                ? 'bg-[#0A59F7] text-white'
                : 'bg-white/15 hover:bg-white/25 text-white border border-white/20 backdrop-blur-md'
            }`}
          >
            {lockedBearing !== null ? (
              <>
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                <span ref={lockDeltaRef} className="font-mono-tabular">
                  Target {lockedBearing}°
                </span>
              </>
            ) : (
              <>
                <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Lock Sight</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
