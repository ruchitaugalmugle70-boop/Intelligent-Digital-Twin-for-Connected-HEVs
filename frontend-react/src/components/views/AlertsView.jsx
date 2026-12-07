import { Bell } from 'lucide-react';
import AlertsPanel from '../dashboard/AlertsPanel';

const ENGINE_THRESHOLDS = [
  { name: 'Battery Thermal Anomaly (P0A7F)', threshold: '> 45 °C or SOC < 15%', action: 'Critical / Warning DTC + thermal equalization advisory' },
  { name: 'PMSM Motor Over-Temperature (P0C73)', threshold: '> 82 °C', action: 'Power reduction & stator cooling inspection advisory' },
  { name: 'Controller / ECU Thermal Warning (P0A1F)', threshold: '> 72 °C', action: 'Inverter thermal paste & bus diagnostic check' },
  { name: 'Braking System Advisory (B1245)', threshold: '> 75 °C or Health < 60%', action: 'Hydraulic pad & rotor inspection advisory' },
];

export default function AlertsView({ twinState }) {
  const ds = twinState?.decision_support;
  const riskLevel = ds?.risk_level || 'Pending';
  const badgeStyle =
    riskLevel === 'Low'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : riskLevel === 'Moderate'
      ? 'bg-amber-50 text-amber-700 border-amber-200'
      : 'bg-red-50 text-red-700 border-red-200';

  return (
    <div className="flex flex-col gap-5 fade-in">
      <div className="card-glass p-5 flex justify-between items-center bg-gradient-to-r from-white via-indigo-50/30 to-white">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-100 flex items-center justify-center">
            <Bell className="w-5 h-5 text-amber-600" />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-[var(--color-text-primary)]">
              Decision Support Alerts & Fault Rules
            </h2>
            <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
              Live advisories evaluated from telemetry, AI health, and rider behaviour
            </p>
          </div>
        </div>
        <span className={`px-3 py-1 text-xs font-bold rounded-full border ${badgeStyle}`}>
          Risk Level: {riskLevel}{ds?.failure_risk_index != null ? ` (${ds.failure_risk_index}%)` : ''}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-5">
        <AlertsPanel twinState={twinState} />

        <div className="card-glass p-5 flex flex-col justify-between">
          <div>
            <h3 className="text-xs font-bold text-[var(--color-text-primary)] uppercase tracking-wider mb-3">
              Active Twin Evaluation Thresholds
            </h3>
            <div className="flex flex-col gap-3 text-xs">
              {ENGINE_THRESHOLDS.map((item) => (
                <div key={item.name} className="p-3 bg-slate-50 rounded-lg flex justify-between items-center gap-3">
                  <div>
                    <div className="font-bold text-slate-800">{item.name}</div>
                    <div className="text-[10px] text-slate-500">{item.action}</div>
                  </div>
                  <span className="font-mono font-bold text-red-600 bg-red-50 px-2 py-0.5 rounded text-[10px] shrink-0">
                    {item.threshold}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
