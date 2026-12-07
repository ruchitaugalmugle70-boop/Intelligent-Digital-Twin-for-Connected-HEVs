import { AlertTriangle, CheckCircle, Info } from 'lucide-react';

const SEVERITY_STYLE = {
  critical: {
    icon: AlertTriangle,
    bg: 'bg-red-50',
    border: 'border-red-200',
    iconColor: 'text-red-500',
  },
  warning: {
    icon: AlertTriangle,
    bg: 'bg-amber-50',
    border: 'border-amber-200',
    iconColor: 'text-amber-500',
  },
  info: {
    icon: CheckCircle,
    bg: 'bg-emerald-50',
    border: 'border-emerald-200',
    iconColor: 'text-emerald-500',
  },
};

export default function AlertsPanel({ twinState }) {
  const advisories = twinState?.decision_support?.advisories || [];
  const evaluatedAt = twinState?.decision_support?.evaluated_at;
  const timeLabel = evaluatedAt
    ? new Date(evaluatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    : 'Awaiting telemetry';

  return (
    <div className="card-glass overflow-hidden">
      <div className="px-4 py-3 border-b border-[var(--color-border)] bg-slate-50/50 flex justify-between items-center">
        <h3 className="text-[12px] font-bold text-[var(--color-text-primary)]">Decision Support Alerts</h3>
        <span className="text-[10px] text-[var(--color-text-muted)] font-mono">{timeLabel}</span>
      </div>
      <div className="p-3 flex flex-col gap-2 max-h-[250px] overflow-y-auto">
        {advisories.length === 0 ? (
          <div className="flex items-center gap-2 p-3 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-500">
            <Info className="w-4 h-4 text-slate-400" />
            Waiting for live vehicle telemetry...
          </div>
        ) : (
          advisories.map((adv) => {
            const style = SEVERITY_STYLE[adv.severity] || SEVERITY_STYLE.info;
            const Icon = style.icon;
            return (
              <div
                key={adv.id}
                className={`flex items-start gap-3 p-3 rounded-lg border ${style.bg} ${style.border} transition-all`}
              >
                <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${style.iconColor}`} />
                <div className="flex-1 min-w-0">
                  <div className="text-[12px] font-semibold text-[var(--color-text-primary)]">
                    {adv.title}
                  </div>
                  <div className="text-[11px] text-[var(--color-text-secondary)] mt-0.5">
                    {adv.recommendation}
                  </div>
                  <div className="text-[10px] text-[var(--color-text-muted)] mt-1 font-mono uppercase">
                    {adv.subsystem} • Risk {adv.risk_score}%
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
