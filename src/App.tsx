import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Compass,
  Copy,
  Crosshair,
  Download,
  Infinity as InfinityIcon,
  LocateFixed,
  Moon,
  RefreshCw,
  Settings,
  Sliders,
  Sun,
  WifiOff,
} from 'lucide-react';
import { ARViewfinder } from './components/ARViewfinder';
import { CalibrationSheet } from './components/CalibrationSheet';
import { CompassDial } from './components/CompassDial';
import { SettingsSheet } from './components/SettingsSheet';
import { SimulatorDrawer } from './components/SimulatorDrawer';
import { SpiritLevel } from './components/SpiritLevel';
import { useCompassEngine } from './hooks/useCompassEngine';
import { useGeolocation } from './hooks/useGeolocation';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { usePreferences } from './hooks/usePreferences';
import { usePWAInstall } from './hooks/usePWAInstall';
import { useWakeLock } from './hooks/useWakeLock';
import {
  formatDecimalCoord,
  formatDeclination,
  formatDMS,
  normalizeAngle,
} from './lib/orientationMath';
import type { SimulatorState, ViewMode } from './types/compass';

export default function App() {
  const {
    preferences,
    resolvedTheme,
    updatePreference,
    cycleTheme,
    addSavedBearing,
    removeSavedBearing,
  } = usePreferences();

  const { gps, retryLocation } = useGeolocation();
  const isOnline = useOnlineStatus();
  const { isSupported: wakeLockSupported, isActive: wakeLockActive } = useWakeLock(
    preferences.wakeLockEnabled
  );
  const {
    isInstallable,
    isInstalled,
    isIOS,
    isSamsungBrowser,
    install: installPWA,
  } = usePWAInstall();

  const [viewMode, setViewMode] = useState<ViewMode>('flat');
  const [lockedBearing, setLockedBearing] = useState<number | null>(null);
  const [calibrationOpen, setCalibrationOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [simulatorOpen, setSimulatorOpen] = useState(false);
  const [copiedCoords, setCopiedCoords] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [simulator, setSimulator] = useState<SimulatorState>({
    enabled: false,
    headingDeg: 28,
    pitchDeg: 0,
    rollDeg: 0,
    simulateInterference: false,
  });

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 2200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const triggerHaptic = useCallback(
    (pattern: number | number[]) => {
      if (!preferences.hapticsEnabled) return;
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(pattern);
        } catch {
          // Ignore vibrate restrictions
        }
      }
    },
    [preferences.hapticsEnabled]
  );

  // Active magnetic declination: WMM2025 from live GPS when True North is enabled, else manual fallback
  const activeDeclinationDeg = useMemo(() => {
    if (preferences.northMode === 'magnetic') return 0;
    if (gps.wmmDeclinationDeg !== null) return gps.wmmDeclinationDeg;
    return preferences.manualDeclinationDeg;
  }, [preferences.northMode, gps.wmmDeclinationDeg, preferences.manualDeclinationDeg]);

  const declinationLabel = useMemo(() => {
    if (preferences.northMode === 'magnetic') return '0.0° Mag';
    if (gps.wmmDeclinationDeg !== null) {
      return `WMM2025 ${formatDeclination(gps.wmmDeclinationDeg)}`;
    }
    return `Decl ${formatDeclination(preferences.manualDeclinationDeg)}`;
  }, [preferences.northMode, gps.wmmDeclinationDeg, preferences.manualDeclinationDeg]);

  const handleAutoTiltViewMode = useCallback((nextMode: ViewMode) => {
    setViewMode(nextMode);
  }, []);

  const handleLevelSnap = useCallback(() => {
    triggerHaptic(8);
  }, [triggerHaptic]);

  const handleBearingTick = useCallback(() => {
    triggerHaptic(4);
  }, [triggerHaptic]);

  const {
    telemetryRef,
    subscribeFrame,
    sensorBackend,
    signalStability,
    needsPermission,
    permissionDenied,
    noHardwareDetected,
    sensorError,
    requestSensorPermission,
  } = useCompassEngine({
    viewMode,
    declinationDeg: activeDeclinationDeg,
    autoTiltAR: preferences.autoTiltAR,
    hapticsEnabled: preferences.hapticsEnabled,
    simulator,
    onAutoTiltViewMode: handleAutoTiltViewMode,
    onLevelSnap: handleLevelSnap,
    onBearingTick: handleBearingTick,
  });

  // Automatically enable interactive simulator when no hardware orientation sensor responds (e.g. desktop)
  useEffect(() => {
    if (noHardwareDetected && !simulator.enabled) {
      setSimulator((prev) => ({ ...prev, enabled: true }));
    }
  }, [noHardwareDetected, simulator.enabled]);

  const handleToggleLock = useCallback(() => {
    setLockedBearing((prev) => {
      if (prev !== null) {
        triggerHaptic(10);
        showToast('Bearing unlocked');
        return null;
      }
      const snapped = Math.round(normalizeAngle(telemetryRef.current.activeHeadingDeg)) % 360;
      triggerHaptic([14, 24, 14]);
      showToast(`Bearing locked at ${snapped}°`);
      return snapped;
    });
  }, [showToast, telemetryRef, triggerHaptic]);

  const handleSimulatorDragHeading = useCallback((headingDeg: number) => {
    setSimulator((prev) => ({
      ...prev,
      enabled: true,
      headingDeg,
    }));
  }, []);

  const formattedCoords = useMemo(() => {
    if (gps.latitude === null || gps.longitude === null) return null;
    if (preferences.coordFormat === 'dms') {
      return `${formatDMS(gps.latitude, true)}  ${formatDMS(gps.longitude, false)}`;
    }
    return `${formatDecimalCoord(gps.latitude, true)}, ${formatDecimalCoord(gps.longitude, false)}`;
  }, [gps.latitude, gps.longitude, preferences.coordFormat]);

  const formattedAltitude = useMemo(() => {
    if (gps.altitudeMeters === null) return '—';
    const isImperial = preferences.unitSystem === 'imperial';
    const val = isImperial
      ? Math.round(gps.altitudeMeters * 3.28084)
      : Math.round(gps.altitudeMeters);
    const unit = isImperial ? 'ft' : 'm';

    if (gps.altitudeAccuracyMeters !== null) {
      const acc = isImperial
        ? Math.round(gps.altitudeAccuracyMeters * 3.28084)
        : Math.round(gps.altitudeAccuracyMeters);
      return `${val} ${unit} (±${acc} ${unit})`;
    }
    return `${val} ${unit}`;
  }, [gps.altitudeMeters, gps.altitudeAccuracyMeters, preferences.unitSystem]);

  const handleCopyCoords = async () => {
    if (!formattedCoords) return;
    try {
      await navigator.clipboard.writeText(formattedCoords);
      setCopiedCoords(true);
      showToast('Coordinates copied');
      window.setTimeout(() => setCopiedCoords(false), 1800);
    } catch {
      showToast('Unable to copy coordinates');
    }
  };

  const handleToggleCoordFormat = () => {
    updatePreference(
      'coordFormat',
      preferences.coordFormat === 'dms' ? 'decimal' : 'dms'
    );
  };

  const handleSaveBearing = (degrees: number, label?: string) => {
    const saved = addSavedBearing(degrees, label);
    showToast(`Saved ${saved.label}`);
  };

  const handleSelectSavedBearing = (degrees: number) => {
    setLockedBearing(degrees);
    triggerHaptic([14, 24, 14]);
    showToast(`Locked ${degrees}°`);
  };

  return (
    <div className="min-h-dvh flex flex-col bg-[#F5F6F8] dark:bg-[#07080A] text-[#111318] dark:text-[#F4F6FA] transition-colors duration-150">
      {/* Compact Top Bar (48px — respects 15% mobile sticky cap) */}
      <header className="sticky top-0 z-30 h-12 px-4 sm:px-6 flex items-center justify-between bg-[#F5F6F8]/90 dark:bg-[#07080A]/90 backdrop-blur-md border-b border-[#E2E6EC]/80 dark:border-[#1E222D]/80">
        <span className="text-[15px] font-semibold tracking-tight text-[#111318] dark:text-[#F4F6FA] whitespace-nowrap shrink-0">
          Meridian
        </span>

        <div className="flex items-center gap-1 shrink-0">
          {isInstallable && !isInstalled && (
            <button
              type="button"
              onClick={() => void installPWA()}
              className="min-h-[36px] px-3 rounded-lg bg-[#0A59F7] hover:bg-[#084AD1] text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors mr-1"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Install
            </button>
          )}

          <button
            type="button"
            onClick={cycleTheme}
            aria-label={`Switch theme (current: ${preferences.theme})`}
            title={`Theme: ${preferences.theme}`}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#5B6270] dark:text-[#8D95A5] hover:text-[#111318] dark:hover:text-[#F4F6FA] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors"
          >
            {resolvedTheme === 'dark' ? (
              <Sun className="w-[18px] h-[18px]" />
            ) : (
              <Moon className="w-[18px] h-[18px]" />
            )}
          </button>
        </div>
      </header>

      {/* Main Centered Portrait Instrument Stage */}
      <main className="flex-1 flex flex-col items-center justify-between px-4 pt-3 pb-22 w-full max-w-lg mx-auto">
        {/* Contextual Inline Alerts (Offline, Sensor Permission, or Sensorless Desktop Notice) */}
        <div className="w-full max-w-[420px] space-y-2 mb-2">
          {!isOnline && (
            <div className="flex items-center gap-2 text-xs text-amber-700 dark:text-amber-400 px-1">
              <WifiOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Offline mode — sensors and WMM2025 True North remain active.</span>
            </div>
          )}

          {needsPermission && (
            <div className="flex items-center justify-between gap-3 rounded-xl bg-[#FFFFFF] dark:bg-[#12141A] border border-[#E2E6EC] dark:border-[#222631] px-3.5 py-2.5 text-xs">
              <span className="text-[#5B6270] dark:text-[#8D95A5]">
                {permissionDenied
                  ? 'Motion access denied. Check browser site settings.'
                  : 'Enable motion sensors for live compass heading.'}
              </span>
              <button
                type="button"
                onClick={() => void requestSensorPermission()}
                className="min-h-[36px] px-3 rounded-lg bg-[#0A59F7] text-white font-medium whitespace-nowrap shrink-0"
              >
                Enable
              </button>
            </div>
          )}

          {sensorError && (
            <div className="text-xs text-[#E84026] dark:text-[#EF4B32] px-1">
              {sensorError}
            </div>
          )}
        </div>

        {/* Focal Instrument: Flat 360° Dial, Upright AR Viewfinder, OR Dedicated Spirit Level */}
        <div className="w-full flex-1 flex flex-col items-center justify-center my-auto">
          {viewMode === 'flat' ? (
            <CompassDial
              subscribeFrame={subscribeFrame}
              lockedBearing={lockedBearing}
              northMode={preferences.northMode}
              declinationLabel={declinationLabel}
              simulatorEnabled={simulator.enabled}
              onToggleLock={handleToggleLock}
              onSimulatorDragHeading={handleSimulatorDragHeading}
            />
          ) : viewMode === 'ar' ? (
            <ARViewfinder
              subscribeFrame={subscribeFrame}
              lockedBearing={lockedBearing}
              northMode={preferences.northMode}
              formattedCoords={formattedCoords}
              onToggleLock={handleToggleLock}
            />
          ) : (
            <SpiritLevel
              subscribeFrame={subscribeFrame}
              onHapticSnap={handleLevelSnap}
            />
          )}

          {/* Unboxed GPS & Altitude Strip (Flat Mode) */}
          {viewMode === 'flat' && (
            <section
              aria-label="GPS and altitude telemetry"
              className="w-full max-w-[380px] mt-4 pt-4 border-t border-[#E2E6EC] dark:border-[#1E222D]"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] text-[#5B6270] dark:text-[#8D95A5]">
                    Coordinates
                  </div>
                  {formattedCoords ? (
                    <button
                      type="button"
                      onClick={handleToggleCoordFormat}
                      title="Tap to switch DMS / Decimal format"
                      className="mt-0.5 text-left font-mono-tabular text-[13px] font-medium text-[#111318] dark:text-[#F4F6FA] hover:text-[#0A59F7] dark:hover:text-[#6CA0FF] transition-colors truncate block max-w-full"
                    >
                      {formattedCoords}
                    </button>
                  ) : (
                    <div className="mt-0.5 text-xs text-[#5B6270] dark:text-[#8D95A5]">
                      {gps.status === 'locating'
                        ? 'Acquiring GPS fix…'
                        : gps.errorMessage ?? 'Location unavailable'}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {formattedCoords ? (
                    <button
                      type="button"
                      onClick={() => void handleCopyCoords()}
                      aria-label="Copy GPS coordinates"
                      className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-[#5B6270] dark:text-[#8D95A5] hover:text-[#111318] dark:hover:text-[#F4F6FA] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors"
                    >
                      {copiedCoords ? (
                        <Check className="w-4 h-4 text-[#16A34A] dark:text-[#22C55E]" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={retryLocation}
                      aria-label="Retry GPS location"
                      className="min-h-[44px] px-2.5 flex items-center gap-1.5 rounded-xl text-xs font-medium text-[#0A59F7] dark:text-[#6CA0FF] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap"
                    >
                      {gps.status === 'locating' ? (
                        <LocateFixed className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      Locate
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between gap-4 text-xs">
                <div>
                  <span className="text-[#5B6270] dark:text-[#8D95A5]">Altitude </span>
                  <span className="font-mono-tabular font-medium text-[#111318] dark:text-[#F4F6FA]">
                    {formattedAltitude}
                  </span>
                </div>

                {gps.accuracyMeters !== null && (
                  <div className="font-mono-tabular text-[#5B6270] dark:text-[#8D95A5]">
                    GPS ±{Math.round(gps.accuracyMeters)} m
                  </div>
                )}
              </div>
            </section>
          )}

          {/* Minimal Desktop Sensor Simulator Toggle & Collapsible Drawer */}
          {(noHardwareDetected || simulator.enabled || simulatorOpen) && (
            <div className="w-full flex flex-col items-center mt-3">
              {!simulatorOpen && (
                <button
                  type="button"
                  onClick={() => setSimulatorOpen(true)}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl text-xs text-[#5B6270] dark:text-[#8D95A5] hover:text-[#111318] dark:hover:text-[#F4F6FA] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] flex items-center gap-1.5 transition-colors"
                >
                  <Sliders className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {noHardwareDetected
                      ? 'No orientation sensor · Open Test Simulator'
                      : 'Sensor Test Simulator'}
                  </span>
                </button>
              )}

              <SimulatorDrawer
                open={simulatorOpen}
                simulator={simulator}
                onChange={setSimulator}
                onClose={() => setSimulatorOpen(false)}
              />
            </div>
          )}
        </div>
      </main>

      {/* Non-Blocking Toast Feedback */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 left-1/2 -translate-x-1/2 z-40 px-3.5 py-2 rounded-xl bg-[#111318] dark:bg-[#F4F6FA] text-white dark:text-[#111318] text-xs font-medium shadow-md whitespace-nowrap pointer-events-none"
        >
          {toastMessage}
        </div>
      )}

      {/* Thumb-Zone Bottom Navigation Bar (64px + safe-area) */}
      <nav
        aria-label="Compass modes and tools"
        className="fixed bottom-0 inset-x-0 z-30 bg-[#FFFFFF]/92 dark:bg-[#0D0F14]/92 backdrop-blur-md border-t border-[#E2E6EC] dark:border-[#1E222D] pb-[env(safe-area-inset-bottom)]"
      >
        <div className="max-w-lg mx-auto grid grid-cols-5 h-16">
          <button
            type="button"
            onClick={() => setViewMode('flat')}
            className={`flex flex-col items-center justify-center gap-1 min-h-[48px] transition-colors ${
              viewMode === 'flat'
                ? 'text-[#0A59F7] dark:text-[#2C73FF]'
                : 'text-[#5B6270] dark:text-[#8D95A5] hover:text-[#111318] dark:hover:text-[#F4F6FA]'
            }`}
          >
            <Compass className="w-5 h-5" aria-hidden="true" />
            <span className="text-[11px] font-medium whitespace-nowrap">Compass</span>
          </button>

          <button
            type="button"
            onClick={() => setViewMode('ar')}
            className={`flex flex-col items-center justify-center gap-1 min-h-[48px] transition-colors ${
              viewMode === 'ar'
                ? 'text-[#0A59F7] dark:text-[#2C73FF]'
                : 'text-[#5B6270] dark:text-[#8D95A5] hover:text-[#111318] dark:hover:text-[#F4F6FA]'
            }`}
          >
            <Camera className="w-5 h-5" aria-hidden="true" />
            <span className="text-[11px] font-medium whitespace-nowrap">AR View</span>
          </button>

          <button
            type="button"
            onClick={() => setViewMode('level')}
            className={`flex flex-col items-center justify-center gap-1 min-h-[48px] transition-colors ${
              viewMode === 'level'
                ? 'text-[#0A59F7] dark:text-[#2C73FF]'
                : 'text-[#5B6270] dark:text-[#8D95A5] hover:text-[#111318] dark:hover:text-[#F4F6FA]'
            }`}
          >
            <Crosshair className="w-5 h-5" aria-hidden="true" />
            <span className="text-[11px] font-medium whitespace-nowrap">Level</span>
          </button>

          <button
            type="button"
            onClick={() => setCalibrationOpen(true)}
            className={`flex flex-col items-center justify-center gap-1 min-h-[48px] transition-colors ${
              signalStability === 'interference'
                ? 'text-[#E84026] dark:text-[#EF4B32]'
                : 'text-[#5B6270] dark:text-[#8D95A5] hover:text-[#111318] dark:hover:text-[#F4F6FA]'
            }`}
          >
            <InfinityIcon className="w-5 h-5" aria-hidden="true" />
            <span className="text-[11px] font-medium whitespace-nowrap">Calibrate</span>
          </button>

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="flex flex-col items-center justify-center gap-1 min-h-[48px] text-[#5B6270] dark:text-[#8D95A5] hover:text-[#111318] dark:hover:text-[#F4F6FA] transition-colors"
          >
            <Settings className="w-5 h-5" aria-hidden="true" />
            <span className="text-[11px] font-medium whitespace-nowrap">Settings</span>
          </button>
        </div>
      </nav>

      {/* Figure-8 Motion Guide & Signal Stability Sheet */}
      <CalibrationSheet
        open={calibrationOpen}
        onClose={() => setCalibrationOpen(false)}
        signalStability={signalStability}
        sensorBackend={sensorBackend}
        expectedFieldUt={gps.expectedFieldUt}
        subscribeFrame={subscribeFrame}
      />

      {/* Settings, Wake Lock, Waypoints & Samsung One UI Setup Sheet */}
      <SettingsSheet
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        preferences={preferences}
        gps={gps}
        wakeLockSupported={wakeLockSupported}
        wakeLockActive={wakeLockActive}
        isInstallable={isInstallable}
        isInstalled={isInstalled}
        isIOS={isIOS}
        isSamsungBrowser={isSamsungBrowser}
        currentHeadingDeg={telemetryRef.current.activeHeadingDeg}
        onInstallPWA={installPWA}
        onUpdatePreference={updatePreference}
        onSaveBearing={handleSaveBearing}
        onSelectSavedBearing={handleSelectSavedBearing}
        onDeleteSavedBearing={removeSavedBearing}
      />
    </div>
  );
}
