import React from 'react';
import { Sliders, X } from 'lucide-react';
import type { SimulatorState } from '../types/compass';

interface SimulatorDrawerProps {
  open: boolean;
  simulator: SimulatorState;
  onChange: (next: SimulatorState) => void;
  onClose: () => void;
}

/**
 * Compact collapsible sensor testing bar intended strictly for desktop/sensorless verification.
 */
export const SimulatorDrawer: React.FC<SimulatorDrawerProps> = ({
  open,
  simulator,
  onChange,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div className="w-full max-w-[420px] mt-3 rounded-2xl bg-[#FFFFFF] dark:bg-[#12141A] border border-[#E2E6EC] dark:border-[#222631] px-4 py-3.5 text-xs">
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#E2E6EC] dark:border-[#222631]">
        <div className="flex items-center gap-2 font-medium text-[#111318] dark:text-[#F4F6FA]">
          <Sliders className="w-3.5 h-3.5 text-[#0A59F7] dark:text-[#2C73FF]" aria-hidden="true" />
          <span>Sensor Test Simulator</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() =>
              onChange({
                ...simulator,
                enabled: !simulator.enabled,
              })
            }
            className={`min-h-[32px] px-2.5 rounded-lg font-medium transition-colors whitespace-nowrap ${
              simulator.enabled
                ? 'bg-[#0A59F7] text-white'
                : 'bg-[#F0F2F6] dark:bg-[#1C202B] text-[#5B6270] dark:text-[#8D95A5]'
            }`}
          >
            {simulator.enabled ? 'Active' : 'Off'}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Hide simulator"
            className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-[#5B6270] dark:text-[#8D95A5] hover:text-[#111318] dark:hover:text-[#F4F6FA]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="mt-3 space-y-3">
        {/* Heading */}
        <div>
          <div className="flex items-center justify-between text-[#5B6270] dark:text-[#8D95A5]">
            <label htmlFor="sim-heading">Heading</label>
            <span className="font-mono-tabular text-[#111318] dark:text-[#F4F6FA]">
              {Math.round(simulator.headingDeg)}°
            </span>
          </div>
          <input
            id="sim-heading"
            type="range"
            min={0}
            max={359}
            value={Math.round(simulator.headingDeg)}
            onChange={(e) =>
              onChange({ ...simulator, enabled: true, headingDeg: Number(e.target.value) })
            }
            className="mt-1 w-full accent-[#0A59F7]"
          />
        </div>

        {/* Pitch with Flat / Upright AR quick presets */}
        <div>
          <div className="flex items-center justify-between text-[#5B6270] dark:text-[#8D95A5]">
            <label htmlFor="sim-pitch">Pitch (Tilt ≥ 70° for AR, &gt; 130° face-down)</label>
            <span className="font-mono-tabular text-[#111318] dark:text-[#F4F6FA]">
              {Math.round(simulator.pitchDeg)}°
            </span>
          </div>
          <input
            id="sim-pitch"
            type="range"
            min={-45}
            max={150}
            value={Math.round(simulator.pitchDeg)}
            onChange={(e) =>
              onChange({ ...simulator, enabled: true, pitchDeg: Number(e.target.value) })
            }
            className="mt-1 w-full accent-[#0A59F7]"
          />
          <div className="mt-1.5 flex items-center gap-2">
            <button
              type="button"
              onClick={() => onChange({ ...simulator, enabled: true, pitchDeg: 0, rollDeg: 0 })}
              className="px-2.5 py-1 rounded-lg bg-[#F0F2F6] dark:bg-[#1C202B] text-[#111318] dark:text-[#F4F6FA] hover:opacity-80 transition-opacity"
            >
              Flat Level (0°)
            </button>
            <button
              type="button"
              onClick={() => onChange({ ...simulator, enabled: true, pitchDeg: 82, rollDeg: 0 })}
              className="px-2.5 py-1 rounded-lg bg-[#F0F2F6] dark:bg-[#1C202B] text-[#111318] dark:text-[#F4F6FA] hover:opacity-80 transition-opacity"
            >
              Upright AR (82°)
            </button>
          </div>
        </div>

        {/* Roll */}
        <div>
          <div className="flex items-center justify-between text-[#5B6270] dark:text-[#8D95A5]">
            <label htmlFor="sim-roll">Roll</label>
            <span className="font-mono-tabular text-[#111318] dark:text-[#F4F6FA]">
              {Math.round(simulator.rollDeg)}°
            </span>
          </div>
          <input
            id="sim-roll"
            type="range"
            min={-45}
            max={45}
            value={Math.round(simulator.rollDeg)}
            onChange={(e) =>
              onChange({ ...simulator, enabled: true, rollDeg: Number(e.target.value) })
            }
            className="mt-1 w-full accent-[#0A59F7]"
          />
        </div>

        {/* Magnetic interference test toggle */}
        <label className="flex items-center gap-2 pt-1 text-[#5B6270] dark:text-[#8D95A5] cursor-pointer">
          <input
            type="checkbox"
            checked={simulator.simulateInterference}
            onChange={(e) =>
              onChange({
                ...simulator,
                enabled: true,
                simulateInterference: e.target.checked,
              })
            }
            className="rounded accent-[#E84026]"
          />
          <span>Simulate magnetic jitter (tests Signal Stability indicator)</span>
        </label>
      </div>
    </div>
  );
};
