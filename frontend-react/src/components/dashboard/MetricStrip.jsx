import { Battery, Gauge, Thermometer, Heart, MapPin, Leaf } from 'lucide-react';

function deriveOperatingMode(telemetry, twinState) {
  if (!telemetry || telemetry.timestamp == null) return 'Standby';
  if ((telemetry.battery_current ?? 0) < -0.5) return 'Charging / Regen';
  if ((telemetry.brake_pressure ?? 0) > 0.5) return 'Braking';
  if ((telemetry.speed ?? 0) <= 0.5) return 'Idle';
  return twinState?.rider_behaviour?.classification || 'Active';
}

export default function MetricStrip({ telemetry, twinState }) {
  const soc = Number(telemetry?.battery_soc ?? 0);
  const speed = Number(telemetry?.speed ?? 0);
  const motorTemp = Number(telemetry?.motor_temperature ?? 0);
  const health = Number(
    twinState?.decision_support?.overall_health_score ?? telemetry?.health_score ?? 0
  );
  const estRangeKm = Math.round(soc * 1.56);
  const opMode = deriveOperatingMode(telemetry, twinState);

  const metrics = [
    {
      key: 'soc',
      label: 'Battery SOC',
      icon: Battery,
      color: soc < 20 ? '#DC2626' : '#059669',
      bgColor: soc < 20 ? '#FEF2F2' : '#ECFDF5',
      value: `${soc.toFixed(0)}%`,
      bar: soc,
    },
    {
      key: 'speed',
      label: 'Vehicle Speed',
      icon: Gauge,
      color: '#0284C7',
      bgColor: '#F0F9FF',
      value: `${speed.toFixed(0)}`,
      unit: 'km/h',
      bar: speed,
    },
    {
      key: 'temp',
      label: 'Motor Temp.',
      icon: Thermometer,
      color: motorTemp > 80 ? '#DC2626' : motorTemp > 65 ? '#D97706' : '#059669',
      bgColor: motorTemp > 80 ? '#FEF2F2' : motorTemp > 65 ? '#FFFBEB' : '#ECFDF5',
      value: `${motorTemp.toFixed(1)}`,
      unit: '°C',
      bar: (motorTemp / 120) * 100,
    },
    {
      key: 'health',
      label: 'Health Score',
      icon: Heart,
      color: health >= 80 ? '#059669' : health >= 60 ? '#D97706' : '#DC2626',
      bgColor: health >= 80 ? '#ECFDF5' : health >= 60 ? '#FFFBEB' : '#FEF2F2',
      value: `${health.toFixed(0)}`,
      unit: '/100',
      bar: health,
    },
    {
      key: 'range',
      label: 'Est. Range',
      icon: MapPin,
      color: '#0284C7',
      bgColor: '#F0F9FF',
      value: `${estRangeKm}`,
      unit: 'km',
      bar: (estRangeKm / 160) * 100,
    },
    {
      key: 'mode',
      label: 'Operating State',
      icon: Leaf,
      color: opMode === 'Aggressive' ? '#D97706' : '#059669',
      bgColor: opMode === 'Aggressive' ? '#FFFBEB' : '#ECFDF5',
      value: opMode,
      isText: true,
    },
  ];

  return (
    <div className="grid grid-cols-6 gap-3">
      {metrics.map((m) => {
        const Icon = m.icon;
        return (
          <div key={m.key} className="card-glass flex items-center gap-3 p-3">
            <div
              className="w-10 h-10 rounded-lg flex items-center justify-center shrink-0"
              style={{ backgroundColor: m.bgColor }}
            >
              <Icon className="w-5 h-5" style={{ color: m.color }} strokeWidth={2} />
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-[9px] font-bold text-[var(--color-text-muted)] uppercase tracking-wide">
                {m.label}
              </div>
              <div className="flex items-baseline gap-1">
                <span
                  className="metric-value text-lg leading-tight"
                  style={m.isText ? { color: m.color, fontSize: '13px' } : {}}
                >
                  {m.value}
                </span>
                {m.unit && (
                  <span className="text-[11px] text-[var(--color-text-muted)] font-medium">
                    {m.unit}
                  </span>
                )}
              </div>
              {m.bar !== undefined && (
                <div className="w-full h-1 bg-slate-100 rounded-full mt-1.5 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${Math.min(100, Math.max(0, m.bar))}%`,
                      backgroundColor: m.color,
                    }}
                  />
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
