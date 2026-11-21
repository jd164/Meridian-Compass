import { useCallback, useEffect, useState } from 'react';
import type { CompassPreferences, SavedBearing, ThemeMode } from '../types/compass';
import { getCardinal16, normalizeAngle } from '../lib/orientationMath';

const STORAGE_KEY = 'meridian_compass_prefs_v1';

const DEFAULT_PREFERENCES: CompassPreferences = {
  theme: 'system',
  northMode: 'true',
  manualDeclinationDeg: 0,
  coordFormat: 'dms',
  unitSystem: 'metric',
  autoTiltAR: true,
  wakeLockEnabled: true,
  hapticsEnabled: true,
  savedBearings: [],
};

function loadPreferences(): CompassPreferences {
  if (typeof window === 'undefined') return DEFAULT_PREFERENCES;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<CompassPreferences>;
    return {
      ...DEFAULT_PREFERENCES,
      ...parsed,
      savedBearings: Array.isArray(parsed.savedBearings) ? parsed.savedBearings : [],
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

function applyThemeToDOM(theme: ThemeMode): 'light' | 'dark' {
  const prefersDark =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  const resolved: 'light' | 'dark' =
    theme === 'dark' ? 'dark' : theme === 'light' ? 'light' : prefersDark ? 'dark' : 'light';

  if (typeof document !== 'undefined') {
    document.documentElement.classList.toggle('dark', resolved === 'dark');
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', resolved === 'dark' ? '#07080A' : '#F5F6F8');
    }
  }
  return resolved;
}

export function usePreferences() {
  const [preferences, setPreferences] = useState<CompassPreferences>(loadPreferences);
  const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>(() =>
    applyThemeToDOM(preferences.theme)
  );

  // Persist changes to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
    } catch {
      // Ignore storage quota errors in restricted browsing modes
    }
  }, [preferences]);

  // Keep DOM .dark class and <meta name="theme-color"> synchronized with preference & OS theme
  useEffect(() => {
    setResolvedTheme(applyThemeToDOM(preferences.theme));
    if (preferences.theme !== 'system') return;

    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = () => setResolvedTheme(applyThemeToDOM('system'));
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, [preferences.theme]);

  const updatePreference = useCallback(
    <K extends keyof CompassPreferences>(key: K, value: CompassPreferences[K]) => {
      setPreferences((prev) => ({ ...prev, [key]: value }));
    },
    []
  );

  const cycleTheme = useCallback(() => {
    setPreferences((prev) => {
      const next: ThemeMode =
        prev.theme === 'system' ? 'light' : prev.theme === 'light' ? 'dark' : 'system';
      return { ...prev, theme: next };
    });
  }, []);

  const addSavedBearing = useCallback((degrees: number, customLabel?: string) => {
    const normalized = Math.round(normalizeAngle(degrees)) % 360;
    const cardinal = getCardinal16(normalized);
    const trimmed = customLabel?.trim();
    const item: SavedBearing = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      label: trimmed || `Bearing ${normalized}° ${cardinal}`,
      degrees: normalized,
      cardinal,
      createdAt: Date.now(),
    };
    setPreferences((prev) => ({
      ...prev,
      savedBearings: [item, ...prev.savedBearings].slice(0, 20),
    }));
    return item;
  }, []);

  const removeSavedBearing = useCallback((id: string) => {
    setPreferences((prev) => ({
      ...prev,
      savedBearings: prev.savedBearings.filter((b) => b.id !== id),
    }));
  }, []);

  return {
    preferences,
    resolvedTheme,
    updatePreference,
    cycleTheme,
    addSavedBearing,
    removeSavedBearing,
  };
}
