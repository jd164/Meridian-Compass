declare module 'magvar' {
  export const MODEL_EPOCH: number;
  export const MODEL_VALID_UNTIL: number;

  /**
   * Compute WMM2025 magnetic declination (variation) in degrees.
   * Positive = East of True North; Negative = West of True North.
   */
  export function magvar(
    latitude: number,
    longitude: number,
    altitudeKm?: number,
    when?: number | Date
  ): number;

  export function magneticField(
    latitude: number,
    longitude: number,
    altitudeKm?: number,
    when?: number | Date
  ): {
    declination: number;
    inclination: number;
    x: number;
    y: number;
    z: number;
    h: number;
    f: number;
    decimalYear: number;
  };
}
