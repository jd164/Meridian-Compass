import { useCallback, useEffect, useRef, useState } from 'react';
import {
  calculateCompassReading,
  classifyStability,
  computeCircularStdDeg,
  eulerToMat3,
  getClosestNumberFromInterval,
  getScreenOrientationAngle,
  isAzimuthBetweenTwoPoints,
  nextMagneticFieldStrength,
  normalizeAngle,
  quaternionToMat3,
  shortestAngleDelta,
  smoothAngle,
} from '../lib/orientationMath';
import type {
  CompassRegime,
  LiveTelemetry,
  SensorBackend,
  SignalStability,
  SimulatorState,
  ViewMode,
} from '../types/compass';
import type {
  AbsoluteOrientationSensorInstance,
  DeviceOrientationEventConstructorWithPermission,
  DeviceOrientationEventWithWebKit,
  MagnetometerSensorInstance,
} from '../types/sensors';

type FrameSubscriber = (telemetry: LiveTelemetry) => void;

interface UseCompassEngineOptions {
  viewMode: ViewMode;
  declinationDeg: number;
  autoTiltAR: boolean;
  hapticsEnabled: boolean;
  simulator: SimulatorState;
  onAutoTiltViewMode: (nextMode: ViewMode) => void;
  onLevelSnap?: () => void;
  onBearingTick?: () => void;
}

const SMOOTH_FACTOR = 0.22;
const STABILITY_SAMPLE_WINDOW = 28;
/** Debounce window matching Kr0oked/Compass `SENSOR_ACCURACY_DEBOUNCE = 1.seconds`. */
const STABILITY_DEBOUNCE_MS = 1000;
/** Subtle web-haptic mark spacing using Kr0oked/Compass silent re-seed algorithm. */
const BEARING_HAPTIC_INTERVAL_DEG = 5;
const DEG2RAD = Math.PI / 180;

/**
 * 60fps imperative sensor fusion engine grounded in Kr0oked/Compass (`CompassReadingCalculator`,
 * `MathUtils`, `MagneticFieldStrengthFilter`, `CompassHaptics`):
 * - Primary: W3C AbsoluteOrientationSensor (unit quaternion -> 3x3 ENU matrix)
 * - Fallback: deviceorientationabsolute / deviceorientation (intrinsic Z-X'-Y'' -> 3x3 ENU matrix)
 * - Optional: W3C Magnetometer API (5Hz low-pass magnitude in µT via `nextMagneticFieldStrength`)
 * - Remaps matrix for `screen.orientation.angle` (0/90/180/270)
 * - 3-regime state machine (`rose` / `sighting` / `hint`) with 52°/70°/110°/130° hysteresis
 * - Horizontal projection reliability gate (>= 0.30) preventing near-zenith/face-down glitches
 * - Zero 60Hz React re-renders: writes telemetry into mutable refs & updates DOM inside rAF.
 */
export function useCompassEngine({
  viewMode,
  declinationDeg,
  autoTiltAR,
  hapticsEnabled,
  simulator,
  onAutoTiltViewMode,
  onLevelSnap,
  onBearingTick,
}: UseCompassEngineOptions) {
  const [sensorBackend, setSensorBackend] = useState<SensorBackend>('detecting');
  const [signalStability, setSignalStability] = useState<SignalStability>('waiting');
  const [needsPermission, setNeedsPermission] = useState(false);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [noHardwareDetected, setNoHardwareDetected] = useState(false);
  const [sensorError, setSensorError] = useState<string | null>(null);

  const telemetryRef = useRef<LiveTelemetry>({
    flatMagneticDeg: 0,
    arMagneticDeg: 0,
    activeHeadingDeg: 0,
    unwrappedDialDeg: 0,
    tiltDeg: 0,
    pitchDeg: 0,
    rollDeg: 0,
    arHorizonRollDeg: 0,
    arElevationDeg: 0,
    regime: 'rose',
    reliable: true,
    isLevel: true,
    jitterStdDeg: 0,
    measuredFieldUt: null,
    hasReading: false,
  });

  // Raw unsmoothed targets populated by hardware callbacks or simulator
  const rawTargetRef = useRef({
    flatMagneticDeg: 0,
    arMagneticDeg: 0,
    tiltDeg: 0,
    pitchDeg: 0,
    rollDeg: 0,
    arHorizonRollDeg: 0,
    arElevationDeg: 0,
    regime: 'rose' as CompassRegime,
    reliable: true,
    hasReading: false,
  });

  const subscribersRef = useRef<Set<FrameSubscriber>>(new Set());
  const samplesRef = useRef<Array<{ cos: number; sin: number }>>([]);
  const measuredFieldUtRef = useRef<number | null>(null);

  // Debounced stability state (1000ms matching Kr0oked/Compass)
  const lastSampleEvalRef = useRef(0);
  const pendingStabilityRef = useRef<{ value: SignalStability; since: number }>({
    value: 'waiting',
    since: 0,
  });
  const committedStabilityRef = useRef<SignalStability>('waiting');

  const wasLevelRef = useRef(false);
  const lastRegimeForAutoTiltRef = useRef<CompassRegime>('rose');
  const hardwareActiveRef = useRef(false);
  // Silent re-seeding haptic detent anchor matching Kr0oked/Compass `CompassHaptics.kt`
  const lastHapticMarkRef = useRef<number | null>(null);

  // Keep dynamic options in refs so the 60fps rAF loop never restarts on prop changes
  const optionsRef = useRef({
    viewMode,
    declinationDeg,
    autoTiltAR,
    hapticsEnabled,
    simulator,
    onAutoTiltViewMode,
    onLevelSnap,
    onBearingTick,
  });
  optionsRef.current = {
    viewMode,
    declinationDeg,
    autoTiltAR,
    hapticsEnabled,
    simulator,
    onAutoTiltViewMode,
    onLevelSnap,
    onBearingTick,
  };

  const subscribeFrame = useCallback((fn: FrameSubscriber) => {
    subscribersRef.current.add(fn);
    fn(telemetryRef.current);
    return () => {
      subscribersRef.current.delete(fn);
    };
  }, []);

  const pushSampleForStability = useCallback((headingDeg: number) => {
    const rad = headingDeg * DEG2RAD;
    const buf = samplesRef.current;
    buf.push({ cos: Math.cos(rad), sin: Math.sin(rad) });
    if (buf.length > STABILITY_SAMPLE_WINDOW) {
      buf.shift();
    }
  }, []);

  const startHardwareSensors = useCallback(() => {
    if (typeof window === 'undefined') return () => {};

    let disposed = false;
    let absSensor: AbsoluteOrientationSensorInstance | null = null;
    let magSensor: MagnetometerSensorInstance | null = null;
    let usingAbsoluteEvent = false;

    const processMatrix = (
      deviceToEnu: ReturnType<typeof quaternionToMat3>,
      backend: SensorBackend,
      webkitFlatOverride?: number
    ) => {
      const opts = optionsRef.current;
      const screenAngle = getScreenOrientationAngle();
      const calc = calculateCompassReading(
        deviceToEnu,
        screenAngle,
        rawTargetRef.current.regime,
        opts.autoTiltAR,
        opts.viewMode === 'ar' ? 'ar' : 'flat',
        rawTargetRef.current.flatMagneticDeg,
        rawTargetRef.current.arMagneticDeg
      );

      // On iOS Safari (WebKit), webkitCompassHeading provides calibrated heading directly when flat
      if (
        typeof webkitFlatOverride === 'number' &&
        Number.isFinite(webkitFlatOverride) &&
        calc.tiltDeg < 55
      ) {
        calc.flatMagneticDeg = normalizeAngle(webkitFlatOverride);
      }

      rawTargetRef.current = {
        flatMagneticDeg: calc.flatMagneticDeg,
        arMagneticDeg: calc.arMagneticDeg,
        tiltDeg: calc.tiltDeg,
        pitchDeg: calc.pitchDeg,
        rollDeg: calc.rollDeg,
        arHorizonRollDeg: calc.arHorizonRollDeg,
        arElevationDeg: calc.arElevationDeg,
        regime: calc.regime,
        reliable: calc.reliable,
        hasReading: true,
      };

      if (calc.reliable) {
        pushSampleForStability(
          opts.viewMode === 'ar' ? calc.arMagneticDeg : calc.flatMagneticDeg
        );
      }

      if (!hardwareActiveRef.current) {
        hardwareActiveRef.current = true;
        setNoHardwareDetected(false);
        setSensorError(null);
        setSensorBackend(backend);
      }
    };

    const handleDeviceOrientation = (ev: Event) => {
      if (disposed || optionsRef.current.simulator.enabled) return;
      const e = ev as DeviceOrientationEventWithWebKit;

      if (ev.type === 'deviceorientationabsolute') {
        usingAbsoluteEvent = true;
      } else if (usingAbsoluteEvent) {
        return;
      }

      if (e.alpha === null && typeof e.webkitCompassHeading !== 'number') return;

      const R = eulerToMat3(e.alpha ?? 0, e.beta ?? 0, e.gamma ?? 0);
      processMatrix(
        R,
        ev.type === 'deviceorientationabsolute'
          ? 'deviceorientation-absolute'
          : 'deviceorientation',
        e.webkitCompassHeading
      );
    };

    const attachOrientationEvents = () => {
      window.addEventListener('deviceorientationabsolute', handleDeviceOrientation, true);
      window.addEventListener('deviceorientation', handleDeviceOrientation, true);
    };

    // Priority 1: W3C AbsoluteOrientationSensor (Chrome Android & Samsung Internet)
    if (typeof window.AbsoluteOrientationSensor === 'function') {
      try {
        absSensor = new window.AbsoluteOrientationSensor({
          frequency: 60,
          referenceFrame: 'device',
        });

        absSensor.addEventListener('reading', () => {
          if (disposed || optionsRef.current.simulator.enabled || !absSensor?.quaternion) return;
          processMatrix(quaternionToMat3(absSensor.quaternion), 'absolute-sensor');
        });

        absSensor.addEventListener('error', (event) => {
          if (disposed) return;
          if (event.error?.name === 'NotAllowedError') {
            setSensorError('Motion sensor permission blocked. Allow sensors in browser site settings.');
          }
          attachOrientationEvents();
        });

        absSensor.start();
      } catch {
        attachOrientationEvents();
      }
    } else {
      attachOrientationEvents();
    }

    // Optional calibrated Magnetometer magnitude in µT (~5Hz matching Android SENSOR_DELAY_NORMAL)
    if (typeof window.Magnetometer === 'function') {
      try {
        magSensor = new window.Magnetometer({ frequency: 5 });
        magSensor.addEventListener('reading', () => {
          if (
            disposed ||
            !magSensor ||
            magSensor.x === null ||
            magSensor.y === null ||
            magSensor.z === null
          ) {
            return;
          }
          measuredFieldUtRef.current = nextMagneticFieldStrength(
            measuredFieldUtRef.current,
            magSensor.x,
            magSensor.y,
            magSensor.z
          );
        });
        magSensor.addEventListener('error', () => {
          measuredFieldUtRef.current = null;
        });
        magSensor.start();
      } catch {
        measuredFieldUtRef.current = null;
      }
    }

    const detectTimer = window.setTimeout(() => {
      if (!disposed && !hardwareActiveRef.current) {
        setNoHardwareDetected(true);
        if (optionsRef.current.simulator.enabled) {
          setSensorBackend('simulator');
        }
      }
    }, 1600);

    return () => {
      disposed = true;
      window.clearTimeout(detectTimer);
      if (absSensor) {
        try {
          absSensor.stop();
        } catch {
          // Ignore stop errors
        }
      }
      if (magSensor) {
        try {
          magSensor.stop();
        } catch {
          // Ignore stop errors
        }
      }
      window.removeEventListener('deviceorientationabsolute', handleDeviceOrientation, true);
      window.removeEventListener('deviceorientation', handleDeviceOrientation, true);
    };
  }, [pushSampleForStability]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const DOE = window.DeviceOrientationEvent as unknown as
      | DeviceOrientationEventConstructorWithPermission
      | undefined;

    if (DOE && typeof DOE.requestPermission === 'function') {
      setNeedsPermission(true);
      return;
    }

    return startHardwareSensors();
  }, [startHardwareSensors]);

  const requestSensorPermission = useCallback(async () => {
    const DOE = window.DeviceOrientationEvent as unknown as
      | DeviceOrientationEventConstructorWithPermission
      | undefined;

    if (DOE && typeof DOE.requestPermission === 'function') {
      try {
        const result = await DOE.requestPermission();
        if (result === 'granted') {
          setNeedsPermission(false);
          setPermissionDenied(false);
          startHardwareSensors();
          return true;
        }
        setPermissionDenied(true);
        return false;
      } catch {
        setPermissionDenied(true);
        return false;
      }
    }
    setNeedsPermission(false);
    startHardwareSensors();
    return true;
  }, [startHardwareSensors]);

  useEffect(() => {
    if (simulator.enabled) {
      setSensorBackend('simulator');
    } else if (hardwareActiveRef.current) {
      setSensorBackend((prev) => (prev === 'simulator' ? 'absolute-sensor' : prev));
    }
  }, [simulator.enabled]);

  // Single 60fps requestAnimationFrame loop driving all DOM/SVG consumers imperatively
  useEffect(() => {
    let rafId = 0;

    const tick = (now: number) => {
      const opts = optionsRef.current;
      const t = telemetryRef.current;

      if (opts.simulator.enabled) {
        const jitter = opts.simulator.simulateInterference
          ? Math.sin(now * 0.023) * 14 + Math.cos(now * 0.051) * 9
          : 0;
        const simMag = normalizeAngle(opts.simulator.headingDeg + jitter);
        // Feed simulator through the EXACT same 3D Euler -> ENU matrix & Kr0oked/Compass solver!
        // Note: W3C alpha = (360 - heading) % 360 when flat
        const simAlpha = normalizeAngle(360 - simMag);
        const simMatrix = eulerToMat3(simAlpha, opts.simulator.pitchDeg, opts.simulator.rollDeg);
        const calc = calculateCompassReading(
          simMatrix,
          0,
          rawTargetRef.current.regime,
          opts.autoTiltAR,
          opts.viewMode === 'ar' ? 'ar' : 'flat',
          simMag,
          simMag
        );

        rawTargetRef.current = {
          flatMagneticDeg: calc.flatMagneticDeg,
          arMagneticDeg: calc.arMagneticDeg,
          tiltDeg: calc.tiltDeg,
          pitchDeg: calc.pitchDeg,
          rollDeg: calc.rollDeg,
          arHorizonRollDeg: calc.arHorizonRollDeg,
          arElevationDeg: calc.arElevationDeg,
          regime: calc.regime,
          reliable: calc.reliable,
          hasReading: true,
        };
        if (calc.reliable) {
          pushSampleForStability(
            opts.viewMode === 'ar' ? calc.arMagneticDeg : calc.flatMagneticDeg
          );
        }
      }

      const raw = rawTargetRef.current;
      t.measuredFieldUt = measuredFieldUtRef.current;

      if (raw.hasReading) {
        const prevRegime = t.regime;
        const prevReliable = t.reliable;

        t.tiltDeg += (raw.tiltDeg - t.tiltDeg) * SMOOTH_FACTOR;
        t.pitchDeg += (raw.pitchDeg - t.pitchDeg) * SMOOTH_FACTOR;
        t.rollDeg += (raw.rollDeg - t.rollDeg) * SMOOTH_FACTOR;
        t.arHorizonRollDeg += (raw.arHorizonRollDeg - t.arHorizonRollDeg) * SMOOTH_FACTOR;
        t.arElevationDeg += (raw.arElevationDeg - t.arElevationDeg) * SMOOTH_FACTOR;
        t.regime = raw.regime;
        t.reliable = raw.reliable;

        if (!t.hasReading) {
          t.flatMagneticDeg = raw.flatMagneticDeg;
          t.arMagneticDeg = raw.arMagneticDeg;
          const initialActive = normalizeAngle(
            (opts.viewMode === 'ar' ? raw.arMagneticDeg : raw.flatMagneticDeg) + opts.declinationDeg
          );
          t.activeHeadingDeg = initialActive;
          t.unwrappedDialDeg = initialActive;
          t.hasReading = true;
        } else if (raw.reliable) {
          // Only advance dial heading when active reference axis has >= 0.30 horizontal projection
          // (prevents erratic whipping near zenith or when face-down!)
          t.flatMagneticDeg = smoothAngle(t.flatMagneticDeg, raw.flatMagneticDeg, SMOOTH_FACTOR);
          t.arMagneticDeg = smoothAngle(t.arMagneticDeg, raw.arMagneticDeg, SMOOTH_FACTOR);

          const baseMag = opts.viewMode === 'ar' ? t.arMagneticDeg : t.flatMagneticDeg;
          const targetActive = normalizeAngle(baseMag + opts.declinationDeg);
          const stepDelta = shortestAngleDelta(t.activeHeadingDeg, targetActive);
          t.activeHeadingDeg = targetActive;
          t.unwrappedDialDeg += stepDelta;
        }

        // Silent re-seeding haptic detent logic ported from Kr0oked/Compass (`CompassHaptics.kt`)
        const hapticsAllowed =
          opts.hapticsEnabled && t.reliable && t.regime !== 'hint' && !opts.simulator.enabled;
        if (!hapticsAllowed || prevRegime !== t.regime || !prevReliable) {
          lastHapticMarkRef.current = hapticsAllowed
            ? normalizeAngle(
                getClosestNumberFromInterval(t.activeHeadingDeg, BEARING_HAPTIC_INTERVAL_DEG)
              )
            : null;
        } else if (lastHapticMarkRef.current === null) {
          lastHapticMarkRef.current = normalizeAngle(
            getClosestNumberFromInterval(t.activeHeadingDeg, BEARING_HAPTIC_INTERVAL_DEG)
          );
        } else {
          const insideCurrentMark = isAzimuthBetweenTwoPoints(
            t.activeHeadingDeg,
            lastHapticMarkRef.current - BEARING_HAPTIC_INTERVAL_DEG,
            lastHapticMarkRef.current + BEARING_HAPTIC_INTERVAL_DEG
          );
          if (!insideCurrentMark) {
            lastHapticMarkRef.current = normalizeAngle(
              getClosestNumberFromInterval(t.activeHeadingDeg, BEARING_HAPTIC_INTERVAL_DEG)
            );
            opts.onBearingTick?.();
          }
        }

        // Level alignment haptic snap for flat compass center level (SpiritLevel manages its own ±0.6° & 90° snaps)
        const isNowLevel =
          t.tiltDeg < 45 && Math.abs(t.pitchDeg) <= 1.0 && Math.abs(t.rollDeg) <= 1.0;
        if (isNowLevel && !wasLevelRef.current && opts.viewMode === 'flat') {
          opts.onLevelSnap?.();
        }
        wasLevelRef.current = isNowLevel;
        t.isLevel = isNowLevel;

        // Auto-Tilt AR driven by Kr0oked/Compass 3-regime hysteresis (enter 70°, exit 52°).
        // Never hijack the user away from the dedicated Spirit Level mode when they stand the phone on edge!
        if (opts.autoTiltAR && opts.viewMode !== 'level') {
          if (t.regime !== lastRegimeForAutoTiltRef.current) {
            lastRegimeForAutoTiltRef.current = t.regime;
            if (t.regime === 'sighting' && opts.viewMode !== 'ar') {
              opts.onAutoTiltViewMode('ar');
            } else if (t.regime === 'rose' && opts.viewMode !== 'flat') {
              opts.onAutoTiltViewMode('flat');
            }
          }
        } else {
          lastRegimeForAutoTiltRef.current = t.regime;
        }
      }

      // Evaluate circular variance every 250ms, debouncing tier changes by 1000ms (Kr0oked/Compass)
      if (now - lastSampleEvalRef.current >= 250) {
        lastSampleEvalRef.current = now;
        const stdDeg = computeCircularStdDeg(samplesRef.current);
        t.jitterStdDeg = stdDeg;
        const candidate = classifyStability(stdDeg, t.hasReading);

        if (candidate !== pendingStabilityRef.current.value) {
          pendingStabilityRef.current = { value: candidate, since: now };
        }
        const elapsed = now - pendingStabilityRef.current.since;
        // Commit immediately when transitioning out of initial 'waiting'; otherwise debounce 1000ms
        if (
          candidate !== committedStabilityRef.current &&
          (committedStabilityRef.current === 'waiting' || elapsed >= STABILITY_DEBOUNCE_MS)
        ) {
          committedStabilityRef.current = candidate;
          setSignalStability(candidate);
        }
      }

      subscribersRef.current.forEach((fn) => fn(t));

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [pushSampleForStability]);

  return {
    telemetryRef,
    subscribeFrame,
    sensorBackend,
    signalStability,
    needsPermission,
    permissionDenied,
    noHardwareDetected,
    sensorError,
    requestSensorPermission,
  };
}
