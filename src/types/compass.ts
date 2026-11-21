export type ThemeMode = 'system' | 'light' | 'dark';
export type NorthMode = 'true' | 'magnetic';
export type CoordFormat = 'dms' | 'decimal';
export type UnitSystem = 'metric' | 'imperial';
export type ViewMode = 'flat' | 'ar' | 'level';

/**
 * Orientation regime modeled on Kr0oked/Compass (`CompassRegime`):
 * - `rose`: screen roughly horizontal (rotating compass dial)
 * - `sighting`: screen roughly vertical (upright AR camera sighting)
 * - `hint`: screen roughly face-down (>130° tilt, rose bearing not meaningful)
 */
export type CompassRegime = 'rose' | 'sighting' | 'hint';

export type SensorBackend =
  | 'absolute-sensor'
  | 'deviceorientation-absolute'
  | 'deviceorientation'
  | 'simulator'
  | 'detecting';

export type SignalStability = 'stable' | 'moderate' | 'interference' | 'waiting';

export interface SavedBearing {
  id: string;
  label: string;
  degrees: number;
  cardinal: string;
  createdAt: number;
}

export interface CompassPreferences {
  theme: ThemeMode;
  northMode: NorthMode;
  manualDeclinationDeg: number;
  coordFormat: CoordFormat;
  unitSystem: UnitSystem;
  autoTiltAR: boolean;
  wakeLockEnabled: boolean;
  hapticsEnabled: boolean;
  savedBearings: SavedBearing[];
}

export interface GpsTelemetry {
  status: 'idle' | 'locating' | 'active' | 'denied' | 'unavailable' | 'error';
  latitude: number | null;
  longitude: number | null;
  accuracyMeters: number | null;
  altitudeMeters: number | null;
  altitudeAccuracyMeters: number | null;
  wmmDeclinationDeg: number | null;
  /** Expected geomagnetic total field strength in µT from WMM2025 (f / 1000) */
  expectedFieldUt: number | null;
  declinationYear: number | null;
  errorMessage: string | null;
  updatedAt: number | null;
}

/**
 * High-frequency mutable telemetry updated at up to 60Hz inside refs
 * without triggering React re-renders.
 */
export interface LiveTelemetry {
  /** Smoothed flat magnetic heading (0–360) */
  flatMagneticDeg: number;
  /** Smoothed upright rear-camera magnetic heading (0–360) */
  arMagneticDeg: number;
  /** Active display heading (magnetic or true north depending on preference + view mode) */
  activeHeadingDeg: number;
  /** Continuous unwrapped heading angle for zero-glitch CSS rotation */
  unwrappedDialDeg: number;
  /** Screen-normal tilt from zenith: 0° flat face-up, 90° vertical, 180° face-down */
  tiltDeg: number;
  /** Device pitch angle (-90 flat down, 0 flat horizontal, +90 vertical upright) */
  pitchDeg: number;
  /** Device roll angle (-180..+180, 0 level) */
  rollDeg: number;
  /** Horizon roll angle when held upright in AR mode */
  arHorizonRollDeg: number;
  /** Camera elevation angle above/below horizon in AR mode */
  arElevationDeg: number;
  /** Active orientation regime (rose / sighting / hint) with hysteresis */
  regime: CompassRegime;
  /** True when active axis horizontal projection >= 0.30 and not face-down */
  reliable: boolean;
  /** True when |pitch| <= 1.0° and |roll| <= 1.0° and face-up */
  isLevel: boolean;
  /** Circular standard deviation heuristic (degrees) over recent samples */
  jitterStdDeg: number;
  /** Live smoothed magnetometer magnitude in µT when browser exposes Magnetometer API */
  measuredFieldUt: number | null;
  /** Whether at least one valid reading has arrived */
  hasReading: boolean;
}

export interface SimulatorState {
  enabled: boolean;
  headingDeg: number;
  pitchDeg: number;
  rollDeg: number;
  simulateInterference: boolean;
}
