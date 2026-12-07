import { Box, MapPin, Activity, Cog, Lightbulb } from 'lucide-react';

const MODULES = [
  {
    title: '3D Vehicle Twin',
    desc: 'Interactive 3D virtual vehicle model synchronized with live telemetry and subsystem health.',
    icon: Box,
  },
  {
    title: 'Synchronization',
    desc: 'Continuous telemetry ingest, timestamp verification, and real-time GPS route tracking.',
    icon: MapPin,
  },
  {
    title: 'AI & Simulation',
    desc: 'Subsystem health scoring, rider behaviour analysis, RUL forecasting, and what-if simulation.',
    icon: Activity,
  },
  {
    title: 'Decision Support',
    desc: 'Actionable maintenance advisories, risk scoring, and diagnostic codes for engineers.',
    icon: Lightbulb,
  },
];

export default function FeatureCards({ twinState }) {
  const aiBackend = twinState?.sync_status?.ai_backend || 'TensorFlow';
  const techStack = [
    ['Frontend', 'React + Three.js + R3F'],
    ['Backend', 'FastAPI (Python)'],
    ['Database', 'PostgreSQL / SQLAlchemy'],
    ['Real-Time', 'WebSocket + REST'],
    ['AI Engine', aiBackend],
    ['Deployment', 'Docker'],
  ];

  return (
    <div className="grid grid-cols-5 gap-3">
      {MODULES.map((m, i) => {
        const Icon = m.icon;
        return (
          <div
            key={m.title}
            className="card-glass p-4 flex flex-col gap-2"
          >
            <div className="flex items-center gap-2">
              <Icon className="w-4 h-4 text-[var(--color-primary)]" />
              <h3 className="text-[10px] font-extrabold text-[var(--color-text-primary)] uppercase tracking-wide">
                {i + 1}. {m.title}
              </h3>
            </div>
            <p className="text-[10px] text-[var(--color-text-secondary)] leading-relaxed">
              {m.desc}
            </p>
          </div>
        );
      })}

      <div className="card-glass p-4 flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <Cog className="w-4 h-4 text-[var(--color-primary)]" />
          <h3 className="text-[10px] font-extrabold text-[var(--color-text-primary)] uppercase tracking-wide">
            Platform Stack
          </h3>
        </div>
        <div className="flex flex-col gap-1">
          {techStack.map(([k, v]) => (
            <div key={k} className="flex justify-between text-[10px]">
              <span className="text-[var(--color-text-muted)]">{k}</span>
              <span className="text-[var(--color-text-primary)] font-semibold">{v}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
