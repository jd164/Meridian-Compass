import type { CompassRegime, SignalStability } from '../types/compass';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

/**
 * Hysteresis thresholds & horizontal reliability gate ported directly from
 * Kr0oked/Compass (`CompassReadingCalculator.kt`).
 */
export const ROSE_TO_SIGHTING_ENTER_DEGREES = 70;
export const SIGHTING_TO_ROSE_EXIT_DEGREES = 52;
export const SIGHTING_TO_HINT_ENTER_DEGREES = 130;
export const HINT_TO_SIGHTING_EXIT_DEGREES = 110;
export const RELIABLE_MIN_HORIZONTAL_COMPONENT = 0.3;

/** Exponential low-pass weight for magnetic field magnitude (`MagneticFieldStrengthFilter.kt`). */
export const MAGNETIC_FIELD_SMOOTHING_FACTOR = 0.25;

/**
 * 3x3 row-major rotation matrix mapping screen/device coordinates to Earth ENU (East, North, Up).
 * Columns are device/screen axes expressed in Earth [East, North, Up]:
 * - col 0 (r[0], r[3], r[6]) = +X (right edge)
 * - col 1 (r[1], r[4], r[7]) = +Y (top edge)
 * - col 2 (r[2], r[5], r[8]) = +Z (front screen normal; -col 2 is rear camera optical axis)
 */
export type Mat3 = [
  number, number, number,
  number, number, number,
  number, number, number,
];

export interface CompassCalculation {
  flatMagneticDeg: number;
  arMagneticDeg: number;
  /** Screen-normal tilt from zenith: 0° flat face-up, 90° vertical upright, 180° face-down */
  tiltDeg: number;
  /** Flat spirit-level forward/back pitch (-90..+90) */
  pitchDeg: number;
  /** Roll angle matching `CompassReadingCalculator`: atan2(-r[6], r[8]) */
  rollDeg: number;
  /** Horizon roll angle when held upright in AR mode */
  arHorizonRollDeg: number;
  /** Rear-camera elevation above/below horizon in AR mode */
  arElevationDeg: number;
  /** Active regime with per-boundary hysteresis */
  regime: CompassRegime;
  /** Horizontal projection norm of the active reference axis (0..1) */
  horizontalComponent: number;
  /** True when not face-down (`hint`) and active horizontal projection >= 0.30 */
  reliable: boolean;
}

export function normalizeAngle(deg: number): number {
  const n = deg % 360;
  return n < 0 ? n + 360 : n;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Shortest signed angular difference from `fromDeg` to `toDeg`, in [-180, +180].
 * Positive = clockwise / right; Negative = counter-clockwise / left.
 */
export function shortestAngleDelta(fromDeg: number, toDeg: number): number {
  let diff = ((toDeg - fromDeg + 540) % 360) - 180;
  if (diff === -180) diff = 180;
  return diff;
}

/**
 * Circular interval membership test ported from Kr0oked/Compass (`MathUtils.isAzimuthBetweenTwoPoints`).
 */
export function isAzimuthBetweenTwoPoints(
  azimuthDeg: number,
  pointADeg: number,
  pointBDeg: number
): boolean {
  const a = normalizeAngle(pointADeg);
  const b = normalizeAngle(pointBDeg);
  const az = normalizeAngle(azimuthDeg);
  const aToB = (b - a + 360) % 360;
  const aToAzimuth = (az - a + 360) % 360;
  return (aToB <= 180) !== (aToAzimuth > aToB);
}

export function getClosestNumberFromInterval(value: number, interval: number): number {
  return Math.round(value / interval) * interval;
}

/**
 * Exponential low-pass filter on calibrated magnetometer magnitude (µT),
 * ported directly from Kr0oked/Compass (`MagneticFieldStrengthFilter.kt`).
 */
export function nextMagneticFieldStrength(
  previousUt: number | null,
  x: number,
  y: number,
  z: number
): number {
  const magnitude = Math.hypot(x, y, z);
  return previousUt === null
    ? magnitude
    : previousUt + MAGNETIC_FIELD_SMOOTHING_FACTOR * (magnitude - previousUt);
}

/**
 * Read current screen orientation angle in degrees (0, 90, 180, 270).
 */
export function getScreenOrientationAngle(): number {
  if (typeof window === 'undefined') return 0;
  if (window.screen?.orientation && typeof window.screen.orientation.angle === 'number') {
    return normalizeAngle(window.screen.orientation.angle);
  }
  const legacy = (window as unknown as { orientation?: number }).orientation;
  return typeof legacy === 'number' ? normalizeAngle(legacy) : 0;
}

/**
 * Convert a unit quaternion [x, y, z, w] from W3C AbsoluteOrientationSensor (device -> Earth ENU)
 * into a 3x3 row-major rotation matrix matching Android `SensorManager.getRotationMatrixFromVector`.
 */
export function quaternionToMat3(q: readonly [number, number, number, number]): Mat3 {
  const [x, y, z, w] = q;
  const xx = x * x;
  const yy = y * y;
  const zz = z * z;
  const xy = x * y;
  const xz = x * z;
  const yz = y * z;
  const wx = w * x;
  const wy = w * y;
  const wz = w * z;

  return [
    1 - 2 * (yy + zz), 2 * (xy - wz),     2 * (xz + wy),
    2 * (xy + wz),     1 - 2 * (xx + zz), 2 * (yz - wx),
    2 * (xz - wy),     2 * (yz + wx),     1 - 2 * (xx + yy),
  ];
}

/**
 * Convert W3C DeviceOrientationEvent intrinsic Z-X'-Y'' Euler angles (alpha, beta, gamma in deg)
 * into a 3x3 row-major rotation matrix (device -> Earth ENU).
 */
export function eulerToMat3(alphaDeg: number, betaDeg: number, gammaDeg: number): Mat3 {
  const z = alphaDeg * DEG2RAD;
  const x = betaDeg * DEG2RAD;
  const y = gammaDeg * DEG2RAD;

  const cX = Math.cos(x);
  const cY = Math.cos(y);
  const cZ = Math.cos(z);
  const sX = Math.sin(x);
  const sY = Math.sin(y);
  const sZ = Math.sin(z);

  return [
    cZ * cY - sZ * sX * sY, -cX * sZ, cY * sZ * sX + cZ * sY,
    cY * sZ + cZ * sX * sY,  cZ * cX, sZ * sY - cZ * cY * sX,
    -cX * sY,                sX,      cX * cY,
  ];
}

/**
 * Remap a device->ENU rotation matrix to follow current display rotation (0, 90, 180, 270),
 * equivalent to Kr0oked/Compass `MathUtils.remappedRotationMatrix` via `SensorManager.remapCoordinateSystem`.
 */
export function remapRotationMatrixForDisplay(R: Mat3, screenAngleDeg: number): Mat3 {
  const snapped = (Math.round(normalizeAngle(screenAngleDeg) / 90) * 90) % 360;
  if (snapped === 0) return R;
  if (snapped === 90) {
    // ROTATION_90: new +X = -oldY, new +Y = +oldX, +Z unchanged
    return [
      -R[1], R[0], R[2],
      -R[4], R[3], R[5],
      -R[7], R[6], R[8],
    ];
  }
  if (snapped === 180) {
    // ROTATION_180: new +X = -oldX, new +Y = -oldY, +Z unchanged
    return [
      -R[0], -R[1], R[2],
      -R[3], -R[4], R[5],
      -R[6], -R[7], R[8],
    ];
  }
  // ROTATION_270: new +X = +oldY, new +Y = -oldX, +Z unchanged
  return [
    R[1], -R[0], R[2],
    R[4], -R[3], R[5],
    R[7], -R[6], R[8],
  ];
}

/**
 * Regime transition state machine with per-boundary hysteresis,
 * ported directly from Kr0oked/Compass (`CompassReadingCalculator.nextRegime`).
 */
export function nextCompassRegime(
  previous: CompassRegime,
  tiltDeg: number,
  sightingModeEnabled: boolean
): CompassRegime {
  if (!sightingModeEnabled) {
    if (previous === 'hint') {
      return tiltDeg < SIGHTING_TO_ROSE_EXIT_DEGREES ? 'rose' : 'hint';
    }
    return tiltDeg > SIGHTING_TO_HINT_ENTER_DEGREES ? 'hint' : 'rose';
  }

  switch (previous) {
    case 'rose':
      if (tiltDeg > SIGHTING_TO_HINT_ENTER_DEGREES) return 'hint';
      if (tiltDeg > ROSE_TO_SIGHTING_ENTER_DEGREES) return 'sighting';
      return 'rose';
    case 'sighting':
      if (tiltDeg > SIGHTING_TO_HINT_ENTER_DEGREES) return 'hint';
      if (tiltDeg < SIGHTING_TO_ROSE_EXIT_DEGREES) return 'rose';
      return 'sighting';
    case 'hint':
      if (tiltDeg < SIGHTING_TO_ROSE_EXIT_DEGREES) return 'rose';
      if (tiltDeg < HINT_TO_SIGHTING_EXIT_DEGREES) return 'sighting';
      return 'hint';
  }
}

/**
 * Pure rotation-matrix compass solver modeled directly on Kr0oked/Compass (`CompassReadingCalculator.next`).
 * Computes flat rose azimuth, gimbal-lock-free rear-camera sighting bearing, screen-normal tilt (0..180°),
 * roll, 3-regime hysteresis state, and the >= 0.30 horizontal component reliability gate.
 */
export function calculateCompassReading(
  deviceToEnu: Mat3,
  screenAngleDeg: number,
  previousRegime: CompassRegime,
  sightingModeEnabled: boolean,
  activeViewMode: 'flat' | 'ar',
  fallbackFlatDeg = 0,
  fallbackArDeg = 0
): CompassCalculation {
  const r = remapRotationMatrixForDisplay(deviceToEnu, screenAngleDeg);

  // Column 1 (r[1], r[4], r[7]) = screen +Y (top edge)
  const topHorizNorm = Math.hypot(r[1], r[4]);
  // Negative Column 2 (-r[2], -r[5], -r[8]) = rear camera optical axis (-Z)
  const camHorizNorm = Math.hypot(r[2], r[5]);

  const flatMagneticDeg =
    topHorizNorm >= 0.05
      ? normalizeAngle(Math.atan2(r[1], r[4]) * RAD2DEG)
      : fallbackFlatDeg;

  const arMagneticDeg =
    camHorizNorm >= 0.05
      ? normalizeAngle(Math.atan2(-r[2], -r[5]) * RAD2DEG)
      : fallbackArDeg;

  // Screen-normal tilt from zenith: 0° flat face-up, 90° vertical upright, 180° face-down
  const tiltDeg = Math.acos(clamp(r[8], -1, 1)) * RAD2DEG;

  // Flat pitch (for spirit level Y-axis) & Kr0oked/Compass roll formula atan2(-r[6], r[8])
  const pitchDeg = Math.asin(clamp(r[7], -1, 1)) * RAD2DEG;
  const rollDeg = Math.atan2(-r[6], r[8]) * RAD2DEG;

  // Upright AR horizon roll & elevation above/below horizon
  const arHorizonRollDeg =
    Math.hypot(r[6], r[7]) > 0.15 ? Math.atan2(r[6], r[7]) * RAD2DEG : 0;
  const arElevationDeg = Math.asin(clamp(-r[8], -1, 1)) * RAD2DEG;

  const regime = nextCompassRegime(previousRegime, tiltDeg, sightingModeEnabled);

  // Evaluate horizontal projection reliability for the active viewing mode
  const effectiveRegime: CompassRegime =
    regime === 'hint' ? 'hint' : activeViewMode === 'ar' ? 'sighting' : 'rose';
  const horizontalComponent =
    effectiveRegime === 'rose'
      ? topHorizNorm
      : effectiveRegime === 'sighting'
        ? camHorizNorm
        : 0;
  const reliable =
    effectiveRegime !== 'hint' && horizontalComponent >= RELIABLE_MIN_HORIZONTAL_COMPONENT;

  return {
    flatMagneticDeg,
    arMagneticDeg,
    tiltDeg,
    pitchDeg,
    rollDeg,
    arHorizonRollDeg,
    arElevationDeg,
    regime,
    horizontalComponent,
    reliable,
  };
}

/**
 * Circular low-pass filter on angles (0..360) with shortest-arc smoothing.
 */
export function smoothAngle(currentDeg: number, targetDeg: number, alpha: number): number {
  const delta = shortestAngleDelta(currentDeg, targetDeg);
  return normalizeAngle(currentDeg + delta * alpha);
}

/**
 * Compute circular standard deviation in degrees from an array of heading unit-vector samples.
 * Used honestly as a "Signal Stability" heuristic (browsers cannot access OS magnetometer calibration state).
 */
export function computeCircularStdDeg(samples: readonly { cos: number; sin: number }[]): number {
  if (samples.length < 6) return 0;
  let sumC = 0;
  let sumS = 0;
  for (let i = 0; i < samples.length; i++) {
    sumC += samples[i].cos;
    sumS += samples[i].sin;
  }
  const R = Math.min(1, Math.hypot(sumC, sumS) / samples.length);
  if (R >= 0.999999) return 0;
  const stdRad = Math.sqrt(-2 * Math.log(Math.max(R, 1e-6)));
  return stdRad * RAD2DEG;
}

export function classifyStability(stdDeg: number, hasReading: boolean): SignalStability {
  if (!hasReading) return 'waiting';
  if (stdDeg <= 2.8) return 'stable';
  if (stdDeg <= 8.5) return 'moderate';
  return 'interference';
}

const CARDINALS_16 = [
  'N', 'NNE', 'NE', 'ENE',
  'E', 'ESE', 'SE', 'SSE',
  'S', 'SSW', 'SW', 'WSW',
  'W', 'WNW', 'NW', 'NNW',
] as const;

export function getCardinal16(deg: number): string {
  const idx = Math.round(normalizeAngle(deg) / 22.5) % 16;
  return CARDINALS_16[idx];
}

export function formatDMS(value: number, isLat: boolean): string {
  const hemi = isLat ? (value >= 0 ? 'N' : 'S') : value >= 0 ? 'E' : 'W';
  const abs = Math.abs(value);
  const d = Math.floor(abs);
  const minFloat = (abs - d) * 60;
  const m = Math.floor(minFloat);
  const s = Math.round((minFloat - m) * 60);
  if (s === 60) {
    return `${d}°${String(m + 1).padStart(2, '0')}'00"${hemi}`;
  }
  return `${d}°${String(m).padStart(2, '0')}'${String(s).padStart(2, '0')}"${hemi}`;
}

export function formatDecimalCoord(value: number, isLat: boolean): string {
  const hemi = isLat ? (value >= 0 ? 'N' : 'S') : value >= 0 ? 'E' : 'W';
  return `${Math.abs(value).toFixed(5)}° ${hemi}`;
}

export function formatDeclination(deg: number): string {
  const abs = Math.abs(deg).toFixed(1);
  if (Math.abs(deg) < 0.05) return '0.0°';
  return deg > 0 ? `+${abs}° E` : `-${abs}° W`;
}

/**
 * Build an SVG arc path in dial-local coordinates (where 0° is at top (cx, cy - r), clockwise positive)
 * spanning from `startDeg` across signed `deltaDeg` (-180..+180).
 */
export function buildBearingArcPath(
  cx: number,
  cy: number,
  radius: number,
  startDeg: number,
  deltaDeg: number
): string {
  if (Math.abs(deltaDeg) < 0.4) return '';
  const clampedDelta = clamp(deltaDeg, -179.5, 179.5);
  const endDeg = startDeg + clampedDelta;

  const startRad = (startDeg - 90) * DEG2RAD;
  const endRad = (endDeg - 90) * DEG2RAD;

  const x1 = cx + radius * Math.cos(startRad);
  const y1 = cy + radius * Math.sin(startRad);
  const x2 = cx + radius * Math.cos(endRad);
  const y2 = cy + radius * Math.sin(endRad);

  const sweepFlag = clampedDelta >= 0 ? 1 : 0;
  const largeArcFlag = Math.abs(clampedDelta) > 180 ? 1 : 0;

  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${radius} ${radius} 0 ${largeArcFlag} ${sweepFlag} ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}
