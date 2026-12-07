import { Battery, Zap, Cpu, Disc, Wifi } from 'lucide-react';

const SUBSYSTEM_META = [
  { key: 'battery',    label: 'Battery Pack',     icon: Battery },
  { key: 'motor',      label: 'Hub Motor (PMSM)', icon: Zap },
  { key: 'controller', label: 'Controller / ECU', icon: Cpu },
  { key: 'braking',    label: 'Braking System',   icon: Disc },
];

function classifyState(scorePct) {
  if (scorePct >= 80) return { label: `${scorePct.toFixed(0)}% Healthy`, state: 'healthy' };
  if (scorePct >= 60) return { label: `${scorePct.toFixed(0)}% Watch`, state: 'warning' };
  return { label: `${scorePct.toFixed(0)}% Critical`, state: 'critical' };
}

export default function SubsystemStatus({ twinState, telemetry }) {
  const subsystems = twinState?.subsystems || {};
  const commStatus = telemetry?.communication_status || 'unknown';
  const commConnected = commStatus.toLowerCase() === 'connected';

  return (
    <div className="card-glass overflow-hidden">
      <div className="px-4 py-3 border-b border-[var(--color-border)] bg-slate-50/50">
        <h3 className="text-[12px] font-bold text-[var(--color-text-primary)]">Subsystem Health</h3>
      </div>
      <div className="p-3 flex flex-col gap-1">
        {SUBSYSTEM_META.map(({ key, label, icon: Icon }) => {
          const entry = subsystems[key];
          const pct = entry?.health_score != null ? entry.health_score * 100 : null;
          const statusInfo = pct != null
            ? classifyState(pct)
            : { label: 'Pending', state: 'warning' };

          return (
            <div
              key={key}
              className="flex items-center justify-between py-2 px-2 rounded-lg hover:bg-slate-50 transition-colors"
            >
              <div className="flex items-center gap-3">
                <Icon className="w-4 h-4 text-[var(--color-text-muted)]" />
                <span className="text-[12px] font-medium text-[var(--color-text-primary)]">
                  {label}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`text-[11px] font-semibold font-mono ${
                    statusInfo.state === 'healthy'
                      ? 'text-emerald-600'
                      : statusInfo.state === 'warning'
                      ? 'text-amber-600'
                      : 'text-red-600'
                  }`}
                >
                  {statusInfo.label}
                </span>
                <span className={`status-dot ${statusInfo.state}`} />
              </div>
            </div>
          );
        })}

        <div className="flex items-center justify-between py-2 px-2 rounded-lg hover:bg-slate-50 transition-colors">
          <div className="flex items-center gap-3">
            <Wifi className="w-4 h-4 text-[var(--color-text-muted)]" />
            <span className="text-[12px] font-medium text-[var(--color-text-primary)]">
              Telemetry Link
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`text-[11px] font-semibold capitalize ${
                commConnected ? 'text-emerald-600' : 'text-amber-600'
              }`}
            >
              {commStatus}
            </span>
            <span className={`status-dot ${commConnected ? 'healthy' : 'warning'}`} />
          </div>
        </div>
      </div>
    </div>
  );
}
