import React, { useEffect, useRef } from 'react';
import { AlertTriangle, CheckCircle2, Info, ShieldAlert, X } from 'lucide-react';
import type { LiveTelemetry, SensorBackend, SignalStability } from '../types/compass';

interface CalibrationSheetProps {
  open: boolean;
  onClose: () => void;
  signalStability: SignalStability;
  sensorBackend: SensorBackend;
  expectedFieldUt: number | null;
  subscribeFrame: (fn: (telemetry: LiveTelemetry) => void) => () => void;
}

export const CalibrationSheet: React.FC<CalibrationSheetProps> = ({
  open,
  onClose,
  signalStability,
  sensorBackend,
  expectedFieldUt,
  subscribeFrame,
}) => {
  const jitterRef = useRef<HTMLSpanElement | null>(null);
  const fieldUtRef = useRef<HTMLParagraphElement | null>(null);

  useEffect(() => {
    if (!open) return;
    let lastWrite = 0;
    return subscribeFrame((t) => {
      const now = performance.now();
      if (now - lastWrite < 250) return;
      lastWrite = now;
      if (jitterRef.current) {
        jitterRef.current.textContent = t.hasReading
          ? `±${t.jitterStdDeg.toFixed(1)}° variance`
          : 'No live readings';
      }
      if (fieldUtRef.current) {
        if (t.measuredFieldUt !== null && expectedFieldUt !== null) {
          fieldUtRef.current.textContent = `Field: ${t.measuredFieldUt.toFixed(1)} µT (WMM2025 expected ${expectedFieldUt.toFixed(1)} µT)`;
        } else if (t.measuredFieldUt !== null) {
          fieldUtRef.current.textContent = `Field: ${t.measuredFieldUt.toFixed(1)} µT`;
        } else if (expectedFieldUt !== null) {
          fieldUtRef.current.textContent = `WMM2025 expected field: ${expectedFieldUt.toFixed(1)} µT`;
        } else {
          fieldUtRef.current.textContent = '';
        }
      }
    });
  }, [open, subscribeFrame, expectedFieldUt]);

  if (!open) return null;

  const stabilityMeta = {
    stable: {
      label: 'Signal Stable',
      tone: 'text-[#16A34A] dark:text-[#22C55E]',
      Icon: CheckCircle2,
      detail: 'Recent heading samples show low angular jitter.',
    },
    moderate: {
      label: 'Moderate Drift',
      tone: 'text-amber-600 dark:text-amber-400',
      Icon: AlertTriangle,
      detail: 'Minor fluctuation detected. Move slowly in a figure-8 away from metal.',
    },
    interference: {
      label: 'High Interference',
      tone: 'text-[#E84026] dark:text-[#EF4B32]',
      Icon: ShieldAlert,
      detail: 'Strong magnetic disturbance or rapid motion detected.',
    },
    waiting: {
      label: 'Waiting for Sensor',
      tone: 'text-[#5B6270] dark:text-[#8D95A5]',
      Icon: Info,
      detail: 'No hardware orientation events received yet.',
    },
  }[signalStability];

  const StatusIcon = stabilityMeta.Icon;

  const backendLabel: Record<SensorBackend, string> = {
    'absolute-sensor': 'AbsoluteOrientationSensor (3D Quaternion)',
    'deviceorientation-absolute': 'deviceorientationabsolute (3×3 Matrix)',
    deviceorientation: 'deviceorientation (Fallback Matrix)',
    simulator: 'Desktop Test Simulator',
    detecting: 'Detecting Hardware…',
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="calibration-sheet-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-[#FFFFFF] dark:bg-[#12141A] border-t sm:border border-[#E2E6EC] dark:border-[#222631] px-5 pt-3 pb-6 max-h-[88vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 rounded-full bg-[#D0D6E0] dark:bg-[#2E3442] mx-auto mb-3 sm:hidden" />

        <div className="flex items-center justify-between gap-3">
          <h2
            id="calibration-sheet-title"
            className="text-lg font-semibold text-[#111318] dark:text-[#F4F6FA] tracking-tight"
          >
            Figure-8 Motion Guide
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close calibration guide"
            className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-[#5B6270] dark:text-[#8D95A5] hover:text-[#111318] dark:hover:text-[#F4F6FA] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Animated Figure-8 Infinity Motion Diagram */}
        <div className="mt-4 py-5 px-4 rounded-2xl bg-[#F5F6F8] dark:bg-[#0B0D12] border border-[#E2E6EC] dark:border-[#1E222D] flex flex-col items-center">
          <svg
            viewBox="0 0 260 120"
            className="w-full max-w-[260px] h-[110px] overflow-visible"
            aria-hidden="true"
          >
            <path
              d="M 130 60 C 175 18, 232 18, 232 60 C 232 102, 175 102, 130 60 C 85 18, 28 18, 28 60 C 28 102, 85 102, 130 60 Z"
              fill="none"
              className="stroke-[#CBD2DF] dark:stroke-[#2B3140]"
              strokeWidth="3"
              strokeDasharray="6 6"
            />
            <g className="animate-figure8">
              <rect
                x="-11"
                y="-17"
                width="22"
                height="34"
                rx="4"
                className="fill-[#111318] dark:fill-[#F4F6FA]"
              />
              <rect
                x="-8.5"
                y="-12.5"
                width="17"
                height="24"
                rx="1.5"
                className="fill-[#0A59F7]"
              />
              <circle cx="0" cy="-14.7" r="1.1" className="fill-[#F5F6F8] dark:fill-[#111318]" />
            </g>
          </svg>
          <p className="mt-2 text-center text-xs text-[#5B6270] dark:text-[#8D95A5] max-w-[30ch]">
            Tilt and trace a smooth figure-8 in midair 2–3 times while keeping away from metal objects.
          </p>
        </div>

        {/* Honest Signal Stability Heuristic Readout */}
        <div className="mt-5 pt-4 border-t border-[#E2E6EC] dark:border-[#222631]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#5B6270] dark:text-[#8D95A5]">
              Heading Signal Stability
            </span>
            <span
              ref={jitterRef}
              className="font-mono-tabular text-xs text-[#5B6270] dark:text-[#8D95A5]"
            >
              ±0.0° variance
            </span>
          </div>

          <div className="mt-2 flex items-center gap-2">
            <StatusIcon className={`w-4 h-4 shrink-0 ${stabilityMeta.tone}`} aria-hidden="true" />
            <span className={`text-sm font-semibold ${stabilityMeta.tone}`}>
              {stabilityMeta.label}
            </span>
          </div>
          <p className="mt-1 text-xs text-[#5B6270] dark:text-[#8D95A5] leading-relaxed">
            {stabilityMeta.detail}
          </p>
          <p className="mt-2 text-[11px] font-mono-tabular text-[#5B6270] dark:text-[#8D95A5]">
            Source: {backendLabel[sensorBackend]}
          </p>
          <p
            ref={fieldUtRef}
            className="mt-1 text-[11px] font-mono-tabular text-[#5B6270] dark:text-[#8D95A5] empty:hidden"
          />
        </div>

        {/* Transparent Web Sensor Limitation Notice */}
        <div className="mt-4 pt-4 border-t border-[#E2E6EC] dark:border-[#222631] text-xs text-[#5B6270] dark:text-[#8D95A5] leading-relaxed space-y-2">
          <p>
            <strong className="text-[#111318] dark:text-[#F4F6FA] font-medium">
              Browser sensor note:
            </strong>{' '}
            Web browsers cannot read or reset Android&apos;s OS-level magnetometer calibration register.
            Performing the figure-8 motion prompts your Galaxy sensor hub to recalibrate in the
            background, while the stability indicator above measures live heading variance.
          </p>
          <p>
            <strong className="text-[#111318] dark:text-[#F4F6FA] font-medium">
              Samsung Galaxy tips:
            </strong>{' '}
            Remove magnetic wallet or MagSafe-style ring cases, keep away from car mounts, and note
            that the S-Pen magnet on Galaxy S Ultra models can slightly bias readings when unholstered
            near the top edge.
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="mt-5 w-full min-h-[46px] rounded-xl bg-[#111318] dark:bg-[#F4F6FA] text-white dark:text-[#111318] text-sm font-medium hover:opacity-90 transition-opacity"
        >
          Done
        </button>
      </div>
    </div>
  );
};
