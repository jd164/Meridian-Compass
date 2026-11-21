import { useEffect, useRef, useState } from 'react';

/**
 * Keeps the Samsung OLED screen awake while the compass is open via the Screen Wake Lock API,
 * automatically re-acquiring the lock when returning from background tabs.
 */
export function useWakeLock(enabled: boolean) {
  const isSupported =
    typeof navigator !== 'undefined' &&
    'wakeLock' in navigator &&
    typeof navigator.wakeLock?.request === 'function';
  const [isActive, setIsActive] = useState(false);
  const sentinelRef = useRef<WakeLockSentinel | null>(null);

  useEffect(() => {
    if (!isSupported) {
      setIsActive(false);
      return;
    }

    let cancelled = false;

    const releaseLock = async () => {
      const current = sentinelRef.current;
      sentinelRef.current = null;
      if (current && !current.released) {
        try {
          await current.release();
        } catch {
          // Ignore release errors when document already lost visibility
        }
      }
      if (!cancelled) setIsActive(false);
    };

    const requestLock = async () => {
      if (!enabled || document.visibilityState !== 'visible' || cancelled) return;
      try {
        const sentinel = await navigator.wakeLock.request('screen');
        if (cancelled) {
          await sentinel.release();
          return;
        }
        sentinelRef.current = sentinel;
        setIsActive(true);
        const onRelease = () => {
          if (!cancelled) setIsActive(false);
        };
        sentinel.addEventListener('release', onRelease);
      } catch {
        if (!cancelled) setIsActive(false);
      }
    };

    if (enabled) {
      void requestLock();
    } else {
      void releaseLock();
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && enabled) {
        void requestLock();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      void releaseLock();
    };
  }, [enabled, isSupported]);

  return {
    isSupported,
    isActive,
  };
}
