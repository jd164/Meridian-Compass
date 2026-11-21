import React, { useState } from 'react';
import {
  BookmarkPlus,
  Check,
  Download,
  Lock,
  Monitor,
  Moon,
  Smartphone,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { formatDeclination, normalizeAngle } from '../lib/orientationMath';
import type {
  CompassPreferences,
  GpsTelemetry,
  NorthMode,
  ThemeMode,
} from '../types/compass';

interface SettingsSheetProps {
  open: boolean;
  onClose: () => void;
  preferences: CompassPreferences;
  gps: GpsTelemetry;
  wakeLockSupported: boolean;
  wakeLockActive: boolean;
  isInstallable: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  isSamsungBrowser: boolean;
  currentHeadingDeg: number;
  onInstallPWA: () => Promise<boolean>;
  onUpdatePreference: <K extends keyof CompassPreferences>(
    key: K,
    value: CompassPreferences[K]
  ) => void;
  onSaveBearing: (degrees: number, label?: string) => void;
  onSelectSavedBearing: (degrees: number) => void;
  onDeleteSavedBearing: (id: string) => void;
}

export const SettingsSheet: React.FC<SettingsSheetProps> = ({
  open,
  onClose,
  preferences,
  gps,
  wakeLockSupported,
  wakeLockActive,
  isInstallable,
  isInstalled,
  isIOS,
  isSamsungBrowser,
  currentHeadingDeg,
  onInstallPWA,
  onUpdatePreference,
  onSaveBearing,
  onSelectSavedBearing,
  onDeleteSavedBearing,
}) => {
  const [waypointName, setWaypointName] = useState('');
  const [installFeedback, setInstallFeedback] = useState<string | null>(null);

  if (!open) return null;

  const hasWmm = gps.wmmDeclinationDeg !== null;
  const roundedHeading = Math.round(normalizeAngle(currentHeadingDeg)) % 360;

  const handleInstallClick = async () => {
    const accepted = await onInstallPWA();
    setInstallFeedback(accepted ? 'Installed to your home screen.' : null);
  };

  const handleSaveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveBearing(roundedHeading, waypointName);
    setWaypointName('');
  };

  const themes: Array<{ id: ThemeMode; label: string; Icon: typeof Sun }> = [
    { id: 'system', label: 'System', Icon: Monitor },
    { id: 'light', label: 'Light', Icon: Sun },
    { id: 'dark', label: 'Dark', Icon: Moon },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-sheet-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-[#FFFFFF] dark:bg-[#12141A] border-t sm:border border-[#E2E6EC] dark:border-[#222631] px-5 pt-3 pb-6 max-h-[88vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 rounded-full bg-[#D0D6E0] dark:bg-[#2E3442] mx-auto mb-3 sm:hidden" />

        <div className="flex items-center justify-between gap-3">
          <h2
            id="settings-sheet-title"
            className="text-lg font-semibold text-[#111318] dark:text-[#F4F6FA] tracking-tight"
          >
            Settings &amp; Setup
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-[#5B6270] dark:text-[#8D95A5] hover:text-[#111318] dark:hover:text-[#F4F6FA] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 1. Install on Samsung Galaxy (PWA) */}
        <section className="mt-4 pb-5 border-b border-[#E2E6EC] dark:border-[#222631]">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#111318] dark:text-[#F4F6FA]">
            <Smartphone className="w-4 h-4 text-[#0A59F7] dark:text-[#2C73FF]" aria-hidden="true" />
            <span>Install on Samsung Galaxy</span>
          </div>

          {isInstalled ? (
            <p className="mt-2 text-xs text-[#16A34A] dark:text-[#22C55E] flex items-center gap-1.5 font-medium">
              <Check className="w-4 h-4" aria-hidden="true" />
              Running as an installed standalone PWA (offline-ready).
            </p>
          ) : (
            <div className="mt-2.5 space-y-2.5">
              {isInstallable && (
                <button
                  type="button"
                  onClick={() => void handleInstallClick()}
                  className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-[#0A59F7] hover:bg-[#084AD1] text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  Install Meridian Compass
                </button>
              )}

              {installFeedback && (
                <p className="text-xs text-[#16A34A] dark:text-[#22C55E] font-medium">
                  {installFeedback}
                </p>
              )}

              <div className="text-xs text-[#5B6270] dark:text-[#8D95A5] space-y-1.5 leading-relaxed">
                {isIOS ? (
                  <p>
                    <strong className="text-[#111318] dark:text-[#F4F6FA] font-medium">
                      Safari on iOS:
                    </strong>{' '}
                    Tap Share, then select Add to Home Screen.
                  </p>
                ) : isSamsungBrowser ? (
                  <p>
                    <strong className="text-[#111318] dark:text-[#F4F6FA] font-medium">
                      Samsung Internet:
                    </strong>{' '}
                    Tap Menu (☰) → Add page to → Home screen for a full-screen One UI app icon.
                  </p>
                ) : (
                  <p>
                    <strong className="text-[#111318] dark:text-[#F4F6FA] font-medium">
                      Samsung One UI:
                    </strong>{' '}
                    In Chrome tap ⋮ → Install app; in Samsung Internet tap Menu (☰) → Add page to →
                    Home screen.
                  </p>
                )}
                <p>
                  <strong className="text-[#111318] dark:text-[#F4F6FA] font-medium">
                    HTTPS required:
                  </strong>{' '}
                  Hardware sensors, rear camera, Wake Lock, and PWA install require HTTPS (such as
                  the shared Cloud Run URL, Cloudflare Pages, Netlify, or Vercel).
                </p>
              </div>
            </div>
          )}
        </section>

        {/* 2. Appearance (Adaptive Dark / Light) */}
        <section className="py-5 border-b border-[#E2E6EC] dark:border-[#222631]">
          <span className="text-xs font-medium text-[#5B6270] dark:text-[#8D95A5]">
            Appearance
          </span>
          <div className="mt-2.5 grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#F0F2F6] dark:bg-[#0B0D12]">
            {themes.map(({ id, label, Icon }) => {
              const active = preferences.theme === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onUpdatePreference('theme', id)}
                  className={`min-h-[40px] rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#FFFFFF] dark:bg-[#1C202B] text-[#111318] dark:text-[#F4F6FA] shadow-xs'
                      : 'text-[#5B6270] dark:text-[#8D95A5] hover:text-[#111318] dark:hover:text-[#F4F6FA]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  {label}
                </button>
              );
            })}
          </div>
        </section>

        {/* 3. North Reference & Offline WMM2025 Declination */}
        <section className="py-5 border-b border-[#E2E6EC] dark:border-[#222631]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#5B6270] dark:text-[#8D95A5]">
              North Reference
            </span>
            <span className="font-mono-tabular text-xs text-[#5B6270] dark:text-[#8D95A5]">
              {hasWmm
                ? `WMM2025 ${formatDeclination(gps.wmmDeclinationDeg!)}`
                : `Manual ${formatDeclination(preferences.manualDeclinationDeg)}`}
            </span>
          </div>

          <div className="mt-2.5 grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F0F2F6] dark:bg-[#0B0D12]">
            {(['true', 'magnetic'] as NorthMode[]).map((mode) => {
              const active = preferences.northMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onUpdatePreference('northMode', mode)}
                  className={`min-h-[40px] rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#FFFFFF] dark:bg-[#1C202B] text-[#111318] dark:text-[#F4F6FA] shadow-xs'
                      : 'text-[#5B6270] dark:text-[#8D95A5] hover:text-[#111318] dark:hover:text-[#F4F6FA]'
                  }`}
                >
                  {mode === 'true' ? 'True North (WMM2025)' : 'Magnetic North'}
                </button>
              );
            })}
          </div>

          {/* Manual Declination Fallback only when True North is selected without GPS fix */}
          {preferences.northMode === 'true' && !hasWmm && (
            <div className="mt-3">
              <div className="flex items-center justify-between text-xs text-[#5B6270] dark:text-[#8D95A5]">
                <label htmlFor="manual-declination">Manual fallback declination (no GPS fix)</label>
                <span className="font-mono-tabular text-[#111318] dark:text-[#F4F6FA]">
                  {formatDeclination(preferences.manualDeclinationDeg)}
                </span>
              </div>
              <input
                id="manual-declination"
                type="range"
                min={-30}
                max={30}
                step={0.5}
                value={preferences.manualDeclinationDeg}
                onChange={(e) =>
                  onUpdatePreference('manualDeclinationDeg', Number(e.target.value))
                }
                className="mt-1.5 w-full accent-[#0A59F7]"
              />
            </div>
          )}
        </section>

        {/* 4. Instrument Behavior Toggles */}
        <section className="py-5 border-b border-[#E2E6EC] dark:border-[#222631] space-y-3.5">
          {/* Auto-Tilt AR */}
          <div className="flex items-center justify-between gap-4 min-h-[44px]">
            <div>
              <div className="text-sm font-medium text-[#111318] dark:text-[#F4F6FA]">
                Auto-Tilt AR Viewfinder
              </div>
              <div className="text-xs text-[#5B6270] dark:text-[#8D95A5]">
                Switch to camera sighting when tilted past 70° (returns below 52°)
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={preferences.autoTiltAR}
              onClick={() => onUpdatePreference('autoTiltAR', !preferences.autoTiltAR)}
              className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${
                preferences.autoTiltAR
                  ? 'bg-[#0A59F7]'
                  : 'bg-[#D0D6E0] dark:bg-[#2B3140]'
              }`}
            >
              <span
                className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                  preferences.autoTiltAR ? 'translate-x-5.5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>

          {/* Screen Wake Lock */}
          <div className="flex items-center justify-between gap-4 min-h-[44px]">
            <div>
              <div className="text-sm font-medium text-[#111318] dark:text-[#F4F6FA]">
                Keep Screen Awake
              </div>
              <div className="text-xs text-[#5B6270] dark:text-[#8D95A5]">
                {!wakeLockSupported
                  ? 'Wake Lock API not supported in this browser'
                  : wakeLockActive
                    ? 'Screen Wake Lock active while open'
                    : 'Allow display sleep while compass is idle'}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              disabled={!wakeLockSupported}
              aria-checked={preferences.wakeLockEnabled && wakeLockSupported}
              onClick={() =>
                onUpdatePreference('wakeLockEnabled', !preferences.wakeLockEnabled)
              }
              className={`relative w-11 h-6 rounded-full transition-colors shrink-0 disabled:opacity-40 ${
                preferences.wakeLockEnabled && wakeLockSupported
                  ? 'bg-[#0A59F7]'
                  : 'bg-[#D0D6E0] dark:bg-[#2B3140]'
              }`}
            >
              <span
                className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                  preferences.wakeLockEnabled && wakeLockSupported
                    ? 'translate-x-5.5'
                    : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>

          {/* Haptic Feedback */}
          <div className="flex items-center justify-between gap-4 min-h-[44px]">
            <div>
              <div className="text-sm font-medium text-[#111318] dark:text-[#F4F6FA]">
                Haptic Feedback
              </div>
              <div className="text-xs text-[#5B6270] dark:text-[#8D95A5]">
                Subtle pulse on bearing lock and level alignment
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={preferences.hapticsEnabled}
              onClick={() => onUpdatePreference('hapticsEnabled', !preferences.hapticsEnabled)}
              className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${
                preferences.hapticsEnabled
                  ? 'bg-[#0A59F7]'
                  : 'bg-[#D0D6E0] dark:bg-[#2B3140]'
              }`}
            >
              <span
                className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                  preferences.hapticsEnabled ? 'translate-x-5.5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>

          {/* Units & Coordinate Format */}
          <div className="grid grid-cols-2 gap-3 pt-1">
            <div>
              <span className="text-xs text-[#5B6270] dark:text-[#8D95A5]">Altitude Units</span>
              <div className="mt-1.5 grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F0F2F6] dark:bg-[#0B0D12]">
                {(['metric', 'imperial'] as const).map((unit) => (
                  <button
                    key={unit}
                    type="button"
                    onClick={() => onUpdatePreference('unitSystem', unit)}
                    className={`min-h-[36px] rounded-lg text-xs font-medium transition-colors ${
                      preferences.unitSystem === unit
                        ? 'bg-[#FFFFFF] dark:bg-[#1C202B] text-[#111318] dark:text-[#F4F6FA] shadow-xs'
                        : 'text-[#5B6270] dark:text-[#8D95A5]'
                    }`}
                  >
                    {unit === 'metric' ? 'Meters' : 'Feet'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="text-xs text-[#5B6270] dark:text-[#8D95A5]">Coordinates</span>
              <div className="mt-1.5 grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F0F2F6] dark:bg-[#0B0D12]">
                {(['dms', 'decimal'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => onUpdatePreference('coordFormat', fmt)}
                    className={`min-h-[36px] rounded-lg text-xs font-medium transition-colors ${
                      preferences.coordFormat === fmt
                        ? 'bg-[#FFFFFF] dark:bg-[#1C202B] text-[#111318] dark:text-[#F4F6FA] shadow-xs'
                        : 'text-[#5B6270] dark:text-[#8D95A5]'
                    }`}
                  >
                    {fmt === 'dms' ? 'DMS' : 'Decimal'}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 5. Saved Waypoint Bearings */}
        <section className="pt-5">
          <span className="text-xs font-medium text-[#5B6270] dark:text-[#8D95A5]">
            Saved Waypoint Bearings
          </span>

          <form onSubmit={handleSaveSubmit} className="mt-2.5 flex items-center gap-2">
            <input
              type="text"
              value={waypointName}
              onChange={(e) => setWaypointName(e.target.value)}
              placeholder={`Label for ${roundedHeading}° (optional)`}
              maxLength={32}
              className="flex-1 min-h-[44px] px-3 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0D12] border border-[#E2E6EC] dark:border-[#222631] text-sm text-[#111318] dark:text-[#F4F6FA] placeholder:text-[#8D95A5] focus:outline-none focus:border-[#0A59F7]"
            />
            <button
              type="submit"
              className="min-h-[44px] px-3.5 rounded-xl bg-[#111318] dark:bg-[#F4F6FA] text-white dark:text-[#111318] text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 hover:opacity-90 transition-opacity"
            >
              <BookmarkPlus className="w-4 h-4" aria-hidden="true" />
              Save {roundedHeading}°
            </button>
          </form>

          {preferences.savedBearings.length === 0 ? (
            <p className="mt-3 text-xs text-[#5B6270] dark:text-[#8D95A5]">
              No saved bearings yet. Save a heading to lock onto it quickly later.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-[#E2E6EC] dark:divide-[#222631]">
              {preferences.savedBearings.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-2 py-2"
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectSavedBearing(item.degrees);
                      onClose();
                    }}
                    className="flex-1 min-h-[44px] flex items-center justify-between text-left pr-2 rounded-lg hover:bg-black/[0.03] dark:hover:bg-white/[0.04] px-2 transition-colors"
                  >
                    <span className="text-sm font-medium text-[#111318] dark:text-[#F4F6FA] truncate">
                      {item.label}
                    </span>
                    <span className="font-mono-tabular text-xs text-[#0A59F7] dark:text-[#6CA0FF] flex items-center gap-1 shrink-0 ml-2">
                      <Lock className="w-3 h-3" aria-hidden="true" />
                      {item.degrees}° {item.cardinal}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteSavedBearing(item.id)}
                    aria-label={`Delete ${item.label}`}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-[#5B6270] dark:text-[#8D95A5] hover:text-[#E84026] transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
};
