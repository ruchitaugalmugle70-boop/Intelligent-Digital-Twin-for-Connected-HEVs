import { Brain, Shield, Sparkles, CheckCircle } from 'lucide-react';
import AIInsights from '../dashboard/AIInsights';

export default function AIInsightsView({ telemetry, twinState }) {
  const ds = twinState?.decision_support;
  const rider = twinState?.rider_behaviour;
  const subsystems = twinState?.subsystems || {};
  const predictions = twinState?.maintenance_predictions || [];
  const predMap = Object.fromEntries(predictions.map((p) => [p.subsystem_type, p]));

  const aiBackend = twinState?.sync_status?.ai_backend || 'TwinAI';
  const overallScore = ds?.overall_health_score ?? telemetry?.health_score ?? 0;
  const failureRisk = ds?.failure_risk_index;
  const efficiency = rider?.energy_efficiency;
  const riderScore = rider?.behaviour_score;

  const metricCards = [
    {
      title: 'Overall Health Score',
      value: `${overallScore.toFixed(1)} / 100`,
      status: `${ds?.risk_level || 'Pending'} Risk Level`,
      icon: Shield,
      color: 'text-emerald-600',
      bg: 'bg-emerald-50',
    },
    {
      title: 'Failure Risk Index',
      value: failureRisk != null ? `${failureRisk.toFixed(1)}%` : '--',
      status: ds?.next_maintenance_days != null ? `Next maintenance in ${ds.next_maintenance_days} days` : 'Pending forecast',
      icon: Shield,
      color: 'text-blue-600',
      bg: 'bg-blue-50',
    },
    {
      title: 'Energy Efficiency',
      value: efficiency != null ? `${efficiency.toFixed(1)}%` : '--',
      status: `Source: ${rider?.source_system || aiBackend}`,
      icon: Sparkles,
      color: 'text-indigo-600',
      bg: 'bg-indigo-50',
    },
    {
      title: 'Rider Behaviour Score',
      value: riderScore != null ? `${riderScore.toFixed(0)} / 100` : '--',
      status: rider
        ? `${rider.classification} • Harsh brakes: ${rider.harsh_braking_events}, Rapid accel: ${rider.rapid_accel_events}`
        : 'Awaiting telemetry window',
      icon: CheckCircle,
      color: 'text-teal-600',
      bg: 'bg-teal-50',
    },
  ];

  const rows = ['battery', 'motor', 'controller', 'braking'].map((key) => {
    const sub = subsystems[key] || {};
    const pred = predMap[key] || {};
    const healthPct = sub.health_score != null ? (sub.health_score * 100).toFixed(1) : '--';
    const failPct = pred.failure_probability != null ? (pred.failure_probability * 100).toFixed(1) : '--';
    return {
      key,
      label: key.charAt(0).toUpperCase() + key.slice(1),
      source: sub.source_system || aiBackend,
      healthPct,
      rul: sub.remaining_useful_life_hours != null ? `${Math.round(sub.remaining_useful_life_hours)} h` : '--',
      failPct,
      urgency: pred.urgency || 'ok',
      action: pred.recommended_action || 'Continue monitoring',
    };
  });

  return (
    <div className="flex flex-col gap-5 fade-in">
      <div className="card-glass p-5 flex justify-between items-center bg-gradient-to-r from-white via-indigo-50/30 to-white">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-purple-50 border border-purple-100 flex items-center justify-center">
            <Brain className="w-5 h-5 text-purple-600" />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-[var(--color-text-primary)]">
              AI Integration & Predictive Analytics
            </h2>
            <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
              Unified health scores, RUL estimates, failure probability, and rider behaviour classification
            </p>
          </div>
        </div>
        <span className="px-3 py-1 bg-purple-50 text-purple-700 text-xs font-bold rounded-full border border-purple-200 font-mono">
          Engine: {aiBackend}
        </span>
      </div>

      <div className="grid grid-cols-4 gap-4">
        {metricCards.map((m) => {
          const Icon = m.icon;
          return (
            <div key={m.title} className="card-glass p-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] font-bold text-[var(--color-text-muted)] uppercase tracking-wide">
                  {m.title}
                </span>
                <div className={`w-7 h-7 rounded-lg ${m.bg} flex items-center justify-center`}>
                  <Icon className={`w-4 h-4 ${m.color}`} />
                </div>
              </div>
              <div className="text-xl font-extrabold font-mono text-[var(--color-text-primary)]">{m.value}</div>
              <div className="text-[10px] text-slate-500 mt-1">{m.status}</div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-[1.5fr_1fr] gap-5">
        <div className="card-glass p-5">
          <h3 className="text-xs font-bold text-[var(--color-text-primary)] uppercase tracking-wider mb-4">
            Subsystem Health & Failure Forecast Matrix
          </h3>
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-slate-100 text-slate-400 text-[10px]">
                <th className="pb-2">Subsystem</th>
                <th className="pb-2">Source</th>
                <th className="pb-2">Health</th>
                <th className="pb-2">RUL</th>
                <th className="pb-2">Failure Prob.</th>
                <th className="pb-2">Recommendation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[11px]">
              {rows.map((r) => (
                <tr key={r.key}>
                  <td className="py-2.5 font-semibold text-slate-800">{r.label}</td>
                  <td className="font-mono text-[10px] text-slate-500">{r.source}</td>
                  <td className="font-mono font-bold text-slate-800">{r.healthPct}%</td>
                  <td className="font-mono text-slate-600">{r.rul}</td>
                  <td className="font-mono font-bold text-indigo-600">{r.failPct}%</td>
                  <td className="text-slate-600">{r.action}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <AIInsights telemetry={telemetry} twinState={twinState} />
      </div>
    </div>
  );
}
