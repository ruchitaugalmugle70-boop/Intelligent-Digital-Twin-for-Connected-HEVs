import { useState, useEffect } from 'react';
import { X, TrendingUp, Wrench, Activity, Sparkles, Gauge } from 'lucide-react';
import { Line } from 'react-chartjs-2';
import { twinApi } from '../../utils/api';

const URGENCY_BADGE = {
  ok: 'bg-emerald-50 text-emerald-700',
  watch: 'bg-blue-50 text-blue-700',
  soon: 'bg-amber-50 text-amber-700',
  urgent: 'bg-red-50 text-red-700',
};

export default function SimulationModal({
  isOpen,
  onClose,
  vehicleId = 1,
  telemetry = {},
  onApplySimulation,
}) {
  const [activeTab, setActiveTab] = useState('drive');
  const [drivePreset, setDrivePreset] = useState('cruise');
  const [simSpeed, setSimSpeed] = useState(telemetry.speed || 0);
  const [simBrake, setSimBrake] = useState(0);

  // Degradation state (from /simulation/degradation)
  const [horizonHours, setHorizonHours] = useState(500);
  const [selectedSubsystem, setSelectedSubsystem] = useState('battery');
  const [degResult, setDegResult] = useState(null);

  // Maintenance state (from /simulation/maintenance)
  const [maintEvents, setMaintEvents] = useState([]);

  // Hypothetical state (from /simulation/hypothetical)
  const [hypoDailyKm, setHypoDailyKm] = useState(80);
  const [hypoTemp, setHypoTemp] = useState(38);
  const [hypoLoad, setHypoLoad] = useState(0.7);
  const [hypoResult, setHypoResult] = useState(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);

    if (activeTab === 'degradation') {
      setLoading(true);
      twinApi
        .runSimulation('degradation', {
          vehicle_id: vehicleId,
          subsystem: selectedSubsystem,
          horizon_hours: horizonHours,
        })
        .then(setDegResult)
        .catch((err) => setError(err.message))
        .finally(() => setLoading(false));
    } else if (activeTab === 'maintenance') {
      setLoading(true);
      twinApi
        .runSimulation('maintenance', {
          vehicle_id: vehicleId,
          health_threshold: 0.3,
          lookahead_days: 365,
        })
        .then((res) => setMaintEvents(res.maintenance_events || []))
        .catch((err) => setError(err.message))
        .finally(() => setLoading(false));
    } else if (activeTab === 'hypothetical') {
      setLoading(true);
      twinApi
        .runSimulation('hypothetical', {
          vehicle_id: vehicleId,
          ambient_temperature: hypoTemp,
          daily_km: hypoDailyKm,
          load_factor: hypoLoad,
          horizon_days: 90,
        })
        .then(setHypoResult)
        .catch((err) => setError(err.message))
        .finally(() => setLoading(false));
    }
  }, [isOpen, activeTab, vehicleId, selectedSubsystem, horizonHours, hypoTemp, hypoDailyKm, hypoLoad]);

  if (!isOpen) return null;

  const degPoints = degResult?.data_points || [];
  const degradationChartConfig = {
    labels: degPoints.map((p) => `${Math.round(p.hour)}h`),
    datasets: [
      {
        label: `${selectedSubsystem.toUpperCase()} Projected Health (%)`,
        data: degPoints.map((p) => Number((p.health_score * 100).toFixed(1))),
        borderColor: '#4F46E5',
        backgroundColor: 'rgba(79, 70, 229, 0.08)',
        fill: true,
        tension: 0.35,
        borderWidth: 2,
        pointRadius: 2,
      },
    ],
  };

  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: { legend: { display: true, labels: { font: { size: 11 }, color: '#475569' } } },
    scales: {
      x: { grid: { color: '#F1F5F9' }, ticks: { color: '#94A3B8', font: { size: 10 } } },
      y: { min: 0, max: 100, grid: { color: '#F1F5F9' }, ticks: { color: '#94A3B8', font: { size: 10 } } },
    },
  };

  const handleApplyDrivePreset = (preset) => {
    setDrivePreset(preset);
    let speed = 45;
    let brake = 0;
    let motorTemp = 55;
    let current = 12;

    if (preset === 'acceleration') {
      speed = 78;
      motorTemp = 74;
      current = 28;
    } else if (preset === 'cruise') {
      speed = 52;
      motorTemp = 60;
      current = 14;
    } else if (preset === 'braking') {
      speed = 15;
      brake = 80;
      motorTemp = 56;
      current = -8;
    } else if (preset === 'eco') {
      speed = 35;
      motorTemp = 48;
      current = 8;
    }

    setSimSpeed(speed);
    setSimBrake(brake);

    if (onApplySimulation) {
      onApplySimulation({
        speed,
        motor_temperature: motorTemp,
        battery_current: current,
        brake_pressure: brake > 0 ? 3.5 : 0,
        motor_rpm: speed * 40,
      });
    }
  };

  const firstDeg = degPoints[0];
  const lastDeg = degPoints[degPoints.length - 1];
  const hypoSummary = hypoResult?.hypothetical_summary;

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm p-6" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl border border-[var(--color-border)] w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-between items-center px-6 py-4 border-b border-[var(--color-border)] bg-slate-50/80">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center">
              <Sparkles className="w-5 h-5 text-[var(--color-primary)]" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-[var(--color-text-primary)]">
                Operational Simulation Studio
              </h2>
              <p className="text-xs text-[var(--color-text-muted)]">
                Backend-driven component degradation, maintenance prediction, and what-if evaluation
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 border-none bg-transparent cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex border-b border-[var(--color-border)] px-6 bg-slate-50/40">
          {[
            { id: 'drive', label: '3D Drive Preview', icon: Gauge },
            { id: 'degradation', label: 'Component Degradation', icon: TrendingUp },
            { id: 'maintenance', label: 'Maintenance Prediction', icon: Wrench },
            { id: 'hypothetical', label: 'What-If Scenarios', icon: Activity },
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 px-4 py-3 text-xs font-semibold border-b-2 transition-all cursor-pointer bg-transparent ${
                  activeTab === tab.id
                    ? 'border-[var(--color-primary)] text-[var(--color-primary)] bg-white'
                    : 'border-transparent text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {error && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          )}

          {activeTab === 'drive' && (
            <div className="flex flex-col gap-6">
              <div>
                <h3 className="text-xs font-bold text-[var(--color-text-muted)] uppercase tracking-wider mb-3">
                  Interactive 3D Viewport Overrides
                </h3>
                <div className="grid grid-cols-4 gap-3">
                  {[
                    { id: 'cruise', name: 'Cruise', speed: '52 km/h', desc: 'Steady highway speed' },
                    { id: 'acceleration', name: 'Acceleration', speed: '78 km/h', desc: 'High motor load' },
                    { id: 'braking', name: 'Regen Braking', speed: '15 km/h', desc: 'Energy recovery' },
                    { id: 'eco', name: 'Eco Mode', speed: '35 km/h', desc: 'Low current draw' },
                  ].map((preset) => (
                    <button
                      key={preset.id}
                      onClick={() => handleApplyDrivePreset(preset.id)}
                      className={`p-4 rounded-xl border text-left transition-all cursor-pointer bg-white ${
                        drivePreset === preset.id
                          ? 'border-[var(--color-primary)] bg-indigo-50/60 shadow-sm'
                          : 'border-[var(--color-border)] hover:bg-slate-50'
                      }`}
                    >
                      <div className="font-bold text-xs text-[var(--color-text-primary)]">{preset.name}</div>
                      <div className="text-base font-extrabold font-mono text-[var(--color-primary)] my-1">{preset.speed}</div>
                      <div className="text-[10px] text-[var(--color-text-muted)]">{preset.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 bg-slate-50/80 p-4 rounded-xl border border-[var(--color-border)]">
                <div>
                  <div className="flex justify-between text-xs font-semibold mb-2">
                    <span>Preview Speed</span>
                    <span className="font-mono text-[var(--color-primary)]">{simSpeed} km/h</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={simSpeed}
                    onChange={(e) => {
                      const spd = Number(e.target.value);
                      setSimSpeed(spd);
                      if (onApplySimulation) {
                        onApplySimulation({ speed: spd, motor_rpm: spd * 40 });
                      }
                    }}
                    className="w-full accent-indigo-600"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-xs font-semibold mb-2">
                    <span>Brake Pressure Override</span>
                    <span className="font-mono text-amber-600">{simBrake}%</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={simBrake}
                    onChange={(e) => {
                      const brk = Number(e.target.value);
                      setSimBrake(brk);
                      if (onApplySimulation) {
                        onApplySimulation({ brake_pressure: brk > 0 ? brk / 20 : 0 });
                      }
                    }}
                    className="w-full accent-amber-600"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  onClick={() => onApplySimulation && onApplySimulation(null)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer bg-white"
                >
                  Clear Overrides (Use Live Telemetry)
                </button>
              </div>
            </div>
          )}

          {activeTab === 'degradation' && (
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold">Subsystem:</span>
                  {['battery', 'motor', 'controller', 'braking'].map((sub) => (
                    <button
                      key={sub}
                      onClick={() => setSelectedSubsystem(sub)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize transition-all cursor-pointer border-none ${
                        selectedSubsystem === sub
                          ? 'bg-[var(--color-primary)] text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {sub}
                    </button>
                  ))}
                </div>
                <span className="text-xs font-bold font-mono text-[var(--color-primary)]">
                  Horizon: {horizonHours} Hours
                </span>
              </div>

              <input
                type="range"
                min="100"
                max="2000"
                step="50"
                value={horizonHours}
                onChange={(e) => setHorizonHours(Number(e.target.value))}
                className="w-full accent-indigo-600"
              />

              <div className="h-64 mt-2">
                {loading ? (
                  <div className="h-full flex items-center justify-center text-xs text-slate-400">
                    Running backend degradation model...
                  </div>
                ) : (
                  <Line data={degradationChartConfig} options={chartOptions} />
                )}
              </div>

              <div className="grid grid-cols-3 gap-3 mt-2">
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-100">
                  <div className="text-[10px] text-emerald-700 font-semibold uppercase">Current Health</div>
                  <div className="text-lg font-bold text-emerald-800 font-mono">
                    {firstDeg ? `${(firstDeg.health_score * 100).toFixed(1)}%` : '--'}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-100">
                  <div className="text-[10px] text-amber-700 font-semibold uppercase">Projected at {horizonHours}h</div>
                  <div className="text-lg font-bold text-amber-800 font-mono">
                    {lastDeg ? `${(lastDeg.health_score * 100).toFixed(1)}%` : '--'}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-indigo-50 border border-indigo-100">
                  <div className="text-[10px] text-indigo-700 font-semibold uppercase">Projected RUL</div>
                  <div className="text-lg font-bold text-indigo-800 font-mono">
                    {lastDeg?.rul_hours != null ? `${Math.round(lastDeg.rul_hours)} h` : '--'}
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'maintenance' && (
            <div className="flex flex-col gap-4">
              {loading ? (
                <div className="text-xs text-slate-400 py-8 text-center">Running maintenance forecast...</div>
              ) : (
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                      <th className="p-3 font-bold">Subsystem</th>
                      <th className="p-3 font-bold">Current Health</th>
                      <th className="p-3 font-bold">Days Remaining</th>
                      <th className="p-3 font-bold">Predicted Date</th>
                      <th className="p-3 font-bold">Urgency</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {maintEvents.map((row) => (
                      <tr key={row.subsystem} className="hover:bg-slate-50">
                        <td className="p-3 font-semibold capitalize">{row.subsystem}</td>
                        <td className="p-3 font-mono">{(row.current_health * 100).toFixed(1)}%</td>
                        <td className="p-3 font-mono font-bold">{row.days_remaining} days</td>
                        <td className="p-3 text-slate-500">{row.predicted_date}</td>
                        <td className="p-3">
                          <span className={`px-2 py-1 rounded-md text-[10px] font-bold uppercase ${URGENCY_BADGE[row.urgency] || URGENCY_BADGE.ok}`}>
                            {row.urgency}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {activeTab === 'hypothetical' && (
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-3 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200">
                <div>
                  <div className="flex justify-between text-xs font-semibold mb-2">
                    <span>Ambient Temp</span>
                    <span className="font-mono text-red-600 font-bold">{hypoTemp} °C</span>
                  </div>
                  <input type="range" min="10" max="50" value={hypoTemp} onChange={(e) => setHypoTemp(Number(e.target.value))} className="w-full accent-red-600" />
                </div>

                <div>
                  <div className="flex justify-between text-xs font-semibold mb-2">
                    <span>Daily Usage</span>
                    <span className="font-mono text-indigo-600 font-bold">{hypoDailyKm} km/day</span>
                  </div>
                  <input type="range" min="10" max="200" value={hypoDailyKm} onChange={(e) => setHypoDailyKm(Number(e.target.value))} className="w-full accent-indigo-600" />
                </div>

                <div>
                  <div className="flex justify-between text-xs font-semibold mb-2">
                    <span>Load Factor</span>
                    <span className="font-mono text-amber-600 font-bold">{Math.round(hypoLoad * 100)}%</span>
                  </div>
                  <input type="range" min="0.2" max="1" step="0.1" value={hypoLoad} onChange={(e) => setHypoLoad(Number(e.target.value))} className="w-full accent-amber-600" />
                </div>
              </div>

              {loading ? (
                <div className="text-xs text-slate-400 py-4 text-center">Evaluating what-if scenario...</div>
              ) : hypoSummary ? (
                <div className="p-4 rounded-xl bg-amber-50/80 border border-amber-200 flex flex-col gap-2 text-xs text-amber-900">
                  <div className="font-bold">
                    90-Day Impact Projection ({hypoTemp}°C • {hypoDailyKm} km/day • {Math.round(hypoLoad * 100)}% load)
                  </div>
                  <div className="grid grid-cols-4 gap-3 mt-1 font-mono">
                    {(hypoSummary.maintenance_impact || []).map((item) => (
                      <div key={item.subsystem} className="bg-white/70 p-2.5 rounded-lg">
                        <div className="text-[10px] text-slate-500 capitalize">{item.subsystem} End Health</div>
                        <div className="font-bold text-slate-800">
                          {(item.final_health * 100).toFixed(1)}%
                        </div>
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          Maint: {item.maintenance_in_days}d
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </div>

        <div className="px-6 py-3 border-t border-[var(--color-border)] bg-slate-50/50 flex justify-between items-center">
          <span className="text-[11px] text-slate-400">
            Connected to FastAPI Simulation Engine (/simulation/*)
          </span>
          <button
            onClick={onClose}
            className="px-5 py-2 bg-[var(--color-primary)] text-white text-xs font-bold rounded-lg hover:bg-indigo-700 transition-all cursor-pointer border-none"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
