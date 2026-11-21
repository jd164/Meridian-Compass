import { useCallback, useEffect, useRef, useState } from 'react';
import { magneticField } from 'magvar';
import type { GpsTelemetry } from '../types/compass';

const INITIAL_GPS: GpsTelemetry = {
  status: 'idle',
  latitude: null,
  longitude: null,
  accuracyMeters: null,
  altitudeMeters: null,
  altitudeAccuracyMeters: null,
  wmmDeclinationDeg: null,
  expectedFieldUt: null,
  declinationYear: null,
  errorMessage: null,
  updatedAt: null,
};

/**
 * Watches live GPS coordinates and altitude via Web Geolocation API and computes
 * offline World Magnetic Model 2025 (WMM2025) declination and expected total
 * geomagnetic field strength (µT) using `magvar`, matching Kr0oked/Compass MathUtils.
 * Strictly preserves `null` for unavailable altitude rather than inventing estimates.
 */
export function useGeolocation() {
  const [gps, setGps] = useState<GpsTelemetry>(INITIAL_GPS);
  const watchIdRef = useRef<number | null>(null);

  const stopWatching = useCallback(() => {
    if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
  }, []);

  const startWatching = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGps((prev) => ({
        ...prev,
        status: 'unavailable',
        errorMessage: 'Geolocation is not supported in this browser.',
      }));
      return;
    }

    stopWatching();
    setGps((prev) => ({ ...prev, status: prev.latitude !== null ? 'active' : 'locating', errorMessage: null }));

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const { latitude, longitude, accuracy, altitude, altitudeAccuracy } = pos.coords;
        const altKm = typeof altitude === 'number' && Number.isFinite(altitude) ? altitude / 1000 : 0;
        const now = new Date();
        let decl: number | null = null;
        let expectedFieldUt: number | null = null;
        try {
          const field = magneticField(latitude, longitude, altKm, now);
          if (Number.isFinite(field.declination)) {
            decl = field.declination;
          }
          if (Number.isFinite(field.f)) {
            // WMM reports nanotesla; convert to microtesla (µT)
            expectedFieldUt = field.f / 1000;
          }
        } catch {
          decl = null;
          expectedFieldUt = null;
        }

        setGps({
          status: 'active',
          latitude,
          longitude,
          accuracyMeters: Number.isFinite(accuracy) ? accuracy : null,
          altitudeMeters: typeof altitude === 'number' && Number.isFinite(altitude) ? altitude : null,
          altitudeAccuracyMeters:
            typeof altitudeAccuracy === 'number' && Number.isFinite(altitudeAccuracy)
              ? altitudeAccuracy
              : null,
          wmmDeclinationDeg: decl,
          expectedFieldUt,
          declinationYear: now.getUTCFullYear(),
          errorMessage: null,
          updatedAt: pos.timestamp || Date.now(),
        });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setGps((prev) => ({
            ...prev,
            status: 'denied',
            errorMessage: 'Location permission denied. Enable location for GPS & WMM2025 True North.',
          }));
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          setGps((prev) => ({
            ...prev,
            status: 'error',
            errorMessage: 'GPS signal unavailable. Move near a window or outdoors.',
          }));
        } else {
          setGps((prev) => ({
            ...prev,
            status: 'error',
            errorMessage: 'Waiting for satellite fix…',
          }));
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 5000,
        timeout: 15000,
      }
    );
  }, [stopWatching]);

  useEffect(() => {
    startWatching();
    return () => stopWatching();
  }, [startWatching, stopWatching]);

  return {
    gps,
    retryLocation: startWatching,
  };
}
