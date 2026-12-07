import { Activity, Zap, Battery, Gauge, Thermometer, Waves, RefreshCw } from 'lucide-react';
import { Line } from 'react-chartjs-2';

export default function TelemetryView({ telemetry, chartData, twinState }) {
  const detailedChartData = {
    labels: chartData.labels,
    datasets: [
      {
        label: 'Battery Voltage (V)',
        data: chartData.voltage,
        borderColor: '#059669',
        backgroundColor: 'rgba(5, 150, 105, 0.08)',
        borderWidth: 2,
        tension: 0.35,
        fill: true,
      },
      {
        label: 'Battery Current (A)',
        data: chartData.current,
        borderColor: '#0284C7',
        backgroundColor: 'rgba(2, 132, 199, 0.08)',
        borderWidth: 2,
        tension: 0.35,
        fill: true,
      },
      {
        label: 'Vehicle Speed (km/h)',
        data: chartData.speed,
        borderColor: '#D97706',
        backgroundColor: 'rgba(217, 119, 6, 0.08)',
        borderWidth: 2,
        tension: 0.35,
        fill: true,
      },
      {
        label: 'Motor Temp (°C)',
        data: chartData.motorTemp || [],
        borderColor: '#DC2626',
        backgroundColor: 'rgba(220, 38, 38, 0.05)',
        borderWidth: 2,
        tension: 0.35,
        fill: false,
      },
    ],
  };

  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        position: 'top',
        labels: { font: { family: 'Inter', size: 11 }, color: '#475569', usePointStyle: true },
      },
    },
    scales: {
      x: { grid: { color: '#F1F5F9' }, ticks: { color: '#94A3B8', font: { size: 10 } } },
      y: { min: 0, max: 120, grid: { color: '#F1F5F9' }, ticks: { color: '#94A3B8', font: { size: 10 } } },
    },
  };

  const syncStatus = twinState?.sync_status;
  const commStatus = telemetry?.communication_status || 'unknown';
  const lastUpdated = telemetry?.timestamp
    ? new Date(telemetry.timestamp).toLocaleTimeString()
    : 'Awaiting telemetry';

  const sensorCards = [
    {
      label: 'Battery Voltage',
      value: `${(telemetry.battery_voltage ?? 0).toFixed(1)} V`,
      sub: `SOC ${(telemetry.battery_soc ?? 0).toFixed(1)}%`,
      icon: Battery,
      color: 'text-emerald-600',
      bg: 'bg-emerald-50',
    },
    {
      label: 'Battery Current',
      value: `${(telemetry.battery_current ?? 0).toFixed(1)} A`,
      sub: (telemetry.battery_current ?? 0) < 0 ? 'Charging / Regen' : 'Discharging',
      icon: Zap,
      color: 'text-blue-600',
      bg: 'bg-blue-50',
    },
    {
      label: 'Motor RPM',
      value: `${(telemetry.motor_rpm ?? 0).toFixed(0)} RPM`,
      sub: `Torque ${(telemetry.motor_torque ?? 0).toFixed(1)} Nm`,
      icon: Gauge,
      color: 'text-amber-600',
      bg: 'bg-amber-50',
    },
    {
      label: 'Controller Temp',
      value: `${(telemetry.controller_temperature ?? 0).toFixed(1)} °C`,
      sub: `Status: ${telemetry.controller_status || 'unknown'}`,
      icon: Thermometer,
      color: 'text-red-600',
      bg: 'bg-red-50',
    },
    {
      label: 'Motor Temp',
      value: `${(telemetry.motor_temperature ?? 0).toFixed(1)} °C`,
      sub: `Ambient ${(telemetry.ambient_temperature ?? 0).toFixed(1)} °C`,
      icon: Activity,
      color: 'text-indigo-600',
      bg: 'bg-indigo-50',
    },
    {
      label: 'Brake Pressure',
      value: `${(telemetry.brake_pressure ?? 0).toFixed(1)} Bar`,
      sub: `Brake Temp ${(telemetry.brake_temperature ?? 0).toFixed(1)} °C`,
      icon: Waves,
      color: 'text-purple-600',
      bg: 'bg-purple-50',
    },
    {
      label: 'Battery Temp',
      value: `${(telemetry.battery_temperature ?? 0).toFixed(1)} °C`,
      sub: 'Thermal state',
      icon: Thermometer,
      color: 'text-teal-600',
      bg: 'bg-teal-50',
    },
    {
      label: 'Odometer',
      value: `${(telemetry.odometer ?? 0).toFixed(1)} km`,
      sub: `Updated ${lastUpdated}`,
      icon: RefreshCw,
      color: 'text-slate-600',
      bg: 'bg-slate-100',
    },
  ];

  const streamRows = [
    {
      channel: 'BATTERY_PACK',
      signal: 'Voltage / Current / SOC',
      value: `${(telemetry.battery_voltage ?? 0).toFixed(2)} V • ${(telemetry.battery_current ?? 0).toFixed(1)} A • ${(telemetry.battery_soc ?? 0).toFixed(1)}%`,
      temp: `${(telemetry.battery_temperature ?? 0).toFixed(1)} °C`,
      state: syncStatus?.consistent === false ? 'CHECK' : 'SYNCED',
    },
    {
      channel: 'PMSM_MOTOR',
      signal: 'Speed / RPM / Torque',
      value: `${(telemetry.speed ?? 0).toFixed(1)} km/h • ${(telemetry.motor_rpm ?? 0).toFixed(0)} RPM • ${(telemetry.motor_torque ?? 0).toFixed(1)} Nm`,
      temp: `${(telemetry.motor_temperature ?? 0).toFixed(1)} °C`,
      state: 'SYNCED',
    },
    {
      channel: 'ECU_INVERTER',
      signal: 'Controller Status',
      value: `${telemetry.controller_status || 'unknown'}`,
      temp: `${(telemetry.controller_temperature ?? 0).toFixed(1)} °C`,
      state: 'SYNCED',
    },
    {
      channel: 'BRAKING_SYS',
      signal: 'Hydraulic Pressure',
      value: `${(telemetry.brake_pressure ?? 0).toFixed(2)} Bar`,
      temp: `${(telemetry.brake_temperature ?? 0).toFixed(1)} °C`,
      state: 'SYNCED',
    },
  ];

  return (
    <div className="flex flex-col gap-5 fade-in">
      <div className="card-glass p-5 flex justify-between items-center bg-gradient-to-r from-white via-indigo-50/30 to-white">
        <div>
          <h2 className="text-base font-extrabold text-[var(--color-text-primary)]">Live Telemetry Synchronization</h2>
          <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
            Real-time vehicle sensor stream • Last packet: {lastUpdated}
          </p>
        </div>
        <span className="flex items-center gap-1.5 px-3 py-1 bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold rounded-full capitalize">
          <span className="w-2 h-2 rounded-full bg-emerald-500 live-dot" /> Link: {commStatus}
        </span>
      </div>

      <div className="card-glass p-5">
        <div className="flex justify-between items-center mb-4">
          <h3 className="text-xs font-bold text-[var(--color-text-primary)] uppercase tracking-wider">
            Multi-Channel Sensor Signal Graph
          </h3>
          <span className="text-[11px] text-[var(--color-text-muted)]">
            Sampling Window: {chartData.labels.length} Points
          </span>
        </div>
        <div style={{ height: 280 }}>
          <Line data={detailedChartData} options={chartOptions} />
        </div>
      </div>

      <div className="grid grid-cols-4 gap-4">
        {sensorCards.map((sensor, i) => {
          const Icon = sensor.icon;
          return (
            <div key={i} className="card-glass p-4 flex items-center gap-3">
              <div className={`w-10 h-10 rounded-xl ${sensor.bg} flex items-center justify-center shrink-0`}>
                <Icon className={`w-5 h-5 ${sensor.color}`} />
              </div>
              <div>
                <div className="text-[10px] font-bold text-[var(--color-text-muted)] uppercase tracking-wide">
                  {sensor.label}
                </div>
                <div className="text-base font-extrabold font-mono text-[var(--color-text-primary)] my-0.5">
                  {sensor.value}
                </div>
                <div className="text-[10px] text-[var(--color-text-muted)]">{sensor.sub}</div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="card-glass overflow-hidden">
        <div className="px-5 py-3 border-b border-[var(--color-border)] bg-slate-50/50 flex justify-between items-center">
          <h3 className="text-xs font-bold text-[var(--color-text-primary)]">Synchronized Channel Snapshot</h3>
          <span className="text-[10px] font-mono text-slate-400">
            Consistency: {syncStatus?.consistent === false ? 'Warnings Logged' : 'Verified'}
          </span>
        </div>
        <div className="p-4 font-mono text-xs overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="text-[10px] text-slate-400 border-b border-slate-100">
                <th className="pb-2">Channel</th>
                <th className="pb-2">Measured Signals</th>
                <th className="pb-2">Live Values</th>
                <th className="pb-2">Temperature</th>
                <th className="pb-2">Sync</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[11px]">
              {streamRows.map((row) => (
                <tr key={row.channel}>
                  <td className="py-2 text-indigo-600 font-bold">{row.channel}</td>
                  <td>{row.signal}</td>
                  <td className="font-semibold text-slate-800">{row.value}</td>
                  <td className="text-amber-700 font-semibold">{row.temp}</td>
                  <td>
                    <span className="px-1.5 py-0.5 bg-emerald-50 text-emerald-700 rounded text-[10px] font-bold">
                      {row.state}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
