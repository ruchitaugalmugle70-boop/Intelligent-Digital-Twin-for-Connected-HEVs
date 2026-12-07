import { useState } from 'react';
import ScooterScene from '../three/ScooterScene';
import { Box, Cpu, Battery, Disc, Zap, Navigation, Play, Search } from 'lucide-react';
import { searchPlace } from '../../utils/routing';

function statusBadge(pct) {
  if (pct >= 80) return { label: 'Healthy', cls: 'text-emerald-700' };
  if (pct >= 60) return { label: 'Watch', cls: 'text-amber-700' };
  return { label: 'Critical', cls: 'text-red-700' };
}

export default function VehicleTwinView({
  telemetry,
  twinState,
  deviceLocation,
  trip,
  paused,
  onTogglePause,
  onUpdateRoute,
  onStartTrip,
  onOpenCadModal,
  onOpenSimulation,
}) {
  const [selectedComponent, setSelectedComponent] = useState('scooter');
  const [focusTarget, setFocusTarget] = useState(null);
  const [destQuery, setDestQuery] = useState('');
  const [destResults, setDestResults] = useState([]);
  const [searching, setSearching] = useState(false);

  const subsystems = twinState?.subsystems || {};
  const overallPct = twinState?.decision_support?.overall_health_score ?? telemetry?.health_score ?? 0;
  const vehicle = twinState?.vehicle;

  const getSub = (key) => subsystems[key] || {};
  const pctFor = (key) =>
    getSub(key).health_score != null ? Math.round(getSub(key).health_score * 100) : null;
  const rulFor = (key) =>
    getSub(key).remaining_useful_life_hours != null
      ? `${Math.round(getSub(key).remaining_useful_life_hours)} h`
      : '--';

  const handleDestSearch = async (e) => {
    e.preventDefault();
    if (!destQuery.trim()) return;
    setSearching(true);
    try {
      const results = await searchPlace(destQuery);
      setDestResults(results);
    } catch (_) {
      setDestResults([]);
    } finally {
      setSearching(false);
    }
  };

  const handleSelectDest = (place) => {
    const startPt =
      trip?.start ||
      (deviceLocation?.coords
        ? { lat: deviceLocation.coords.lat, lon: deviceLocation.coords.lon, label: 'My Location' }
        : telemetry?.gps_latitude != null
        ? { lat: telemetry.gps_latitude, lon: telemetry.gps_longitude, label: 'Vehicle GPS' }
        : null);
    onUpdateRoute?.(startPt, {
      lat: place.lat,
      lon: place.lon,
      label: place.name.split(',')[0],
    });
    setDestResults([]);
    setDestQuery(place.name.split(',')[0]);
  };

  const components = [
    {
      id: 'scooter',
      name: vehicle ? `${vehicle.make} ${vehicle.model}` : 'Whole Vehicle Assembly',
      status: twinState?.decision_support?.risk_level ? `${twinState.decision_support.risk_level} Risk` : 'Waiting',
      temp: `${(telemetry?.ambient_temperature ?? 0).toFixed(1)} °C Ambient`,
      health: `${Math.round(overallPct)}%`,
      rul: twinState?.decision_support?.next_maintenance_days != null
        ? `${twinState.decision_support.next_maintenance_days}d next service`
        : '--',
      icon: Box,
      desc: vehicle ? `VIN ${vehicle.vin} • Type ${vehicle.vehicle_type}` : 'Connected two-wheeler Digital Twin.',
    },
    {
      id: 'battery',
      name: 'Battery Pack & BMS',
      status: pctFor('battery') != null ? statusBadge(pctFor('battery')).label : 'Pending',
      temp: `${(telemetry?.battery_temperature ?? 0).toFixed(1)} °C`,
      health: pctFor('battery') != null ? `${pctFor('battery')}%` : '--',
      rul: rulFor('battery'),
      icon: Battery,
      desc: `SOC ${(telemetry?.battery_soc ?? 0).toFixed(1)}% • ${(telemetry?.battery_voltage ?? 0).toFixed(1)} V / ${(telemetry?.battery_current ?? 0).toFixed(1)} A`,
    },
    {
      id: 'motor',
      name: 'PMSM Hub Motor',
      status: pctFor('motor') != null ? statusBadge(pctFor('motor')).label : 'Pending',
      temp: `${(telemetry?.motor_temperature ?? 0).toFixed(1)} °C`,
      health: pctFor('motor') != null ? `${pctFor('motor')}%` : '--',
      rul: rulFor('motor'),
      icon: Zap,
      desc: `${(telemetry?.motor_rpm ?? 0).toFixed(0)} RPM • ${(telemetry?.motor_torque ?? 0).toFixed(1)} Nm torque`,
    },
    {
      id: 'controller',
      name: 'Controller / ECU',
      status: pctFor('controller') != null ? statusBadge(pctFor('controller')).label : 'Pending',
      temp: `${(telemetry?.controller_temperature ?? 0).toFixed(1)} °C`,
      health: pctFor('controller') != null ? `${pctFor('controller')}%` : '--',
      rul: rulFor('controller'),
      icon: Cpu,
      desc: `Controller state: ${telemetry?.controller_status || 'unknown'}`,
    },
    {
      id: 'braking',
      name: 'Braking System',
      status: pctFor('braking') != null ? statusBadge(pctFor('braking')).label : 'Pending',
      temp: `${(telemetry?.brake_temperature ?? 0).toFixed(1)} °C`,
      health: pctFor('braking') != null ? `${pctFor('braking')}%` : '--',
      rul: rulFor('braking'),
      icon: Disc,
      desc: `Hydraulic pressure ${(telemetry?.brake_pressure ?? 0).toFixed(2)} Bar`,
    },
  ];

  return (
    <div className="flex flex-col gap-4 fade-in">
      <div className="card-glass p-4 flex justify-between items-center bg-gradient-to-r from-white via-indigo-50/30 to-white">
        <div>
          <h2 className="text-base font-extrabold text-[var(--color-text-primary)]">
            Interactive 3D Vehicle Twin
          </h2>
          <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
            Click any 3D part or road spot to focus camera, inspect live telemetry & dispatch to Live Map
          </p>
        </div>
        <button
          onClick={onOpenCadModal}
          className="px-4 py-2 bg-[var(--color-primary)] text-white text-xs font-bold rounded-lg hover:bg-indigo-700 transition-all cursor-pointer shadow-sm shadow-indigo-200 border-none"
        >
          Open CAD Specification
        </button>
      </div>

      {/* Trip Dispatch Bar */}
      <div className="card-glass p-4 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
          <Navigation className="w-4 h-4 text-indigo-600" />
          <span>Route Dispatch:</span>
        </div>

        <span className="text-[11px] font-mono bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-1 rounded-lg">
          Start: {trip?.start?.label || 'Laptop GPS'}
        </span>

        <form onSubmit={handleDestSearch} className="relative flex-1 min-w-[240px] flex gap-1.5">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={destQuery}
              onChange={(e) => setDestQuery(e.target.value)}
              placeholder={
                trip?.destination
                  ? `Destination: ${trip.destination.label}`
                  : 'Enter destination (e.g. Swargate, Pune Station)...'
              }
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
            />
          </div>
          <button
            type="submit"
            disabled={searching}
            className="px-3 py-1.5 bg-slate-800 text-white text-xs font-semibold rounded-lg border-none cursor-pointer"
          >
            {searching ? '...' : 'Search'}
          </button>

          {destResults.length > 0 && (
            <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-lg shadow-xl z-50 max-h-40 overflow-y-auto divide-y divide-slate-100">
              {destResults.map((place, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleSelectDest(place)}
                  className="w-full text-left px-3 py-2 text-xs text-slate-700 hover:bg-indigo-50 bg-transparent border-none cursor-pointer"
                >
                  {place.name}
                </button>
              ))}
            </div>
          )}
        </form>

        {trip?.destination && trip.distanceKm > 0 && (
          <span className="text-[11px] font-mono text-slate-600">
            {trip.distanceKm.toFixed(1)} km • ~{Math.ceil(trip.durationMin)} min
          </span>
        )}

        <button
          onClick={() => onStartTrip?.()}
          disabled={!trip?.destination}
          className={`flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-bold border-none transition-all ${
            trip?.destination
              ? 'bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer shadow-sm'
              : 'bg-slate-200 text-slate-400 cursor-not-allowed'
          }`}
        >
          <Play className="w-3.5 h-3.5" />
          Start Trip & Open Live Map
        </button>
      </div>

      <div className="grid grid-cols-[1.6fr_1fr] gap-5">
        <ScooterScene
          telemetry={telemetry}
          twinState={twinState}
          selectedComponent={selectedComponent}
          onSelectComponent={setSelectedComponent}
          focusTarget={focusTarget}
          onFocusTargetChange={setFocusTarget}
          paused={paused}
          onTogglePause={onTogglePause}
          onOpenCadModal={onOpenCadModal}
          onOpenSimulation={onOpenSimulation}
        />

        <div className="card-glass flex flex-col overflow-hidden">
          <div className="px-5 py-4 border-b border-[var(--color-border)] bg-slate-50/50 flex justify-between items-center">
            <h3 className="text-xs font-bold text-[var(--color-text-primary)]">Subsystem Component Inspector</h3>
            <span className="text-[10px] text-emerald-700 font-bold bg-emerald-50 px-2 py-0.5 rounded-full">
              4 Subsystems Synchronized
            </span>
          </div>

          <div className="p-4 flex flex-col gap-2.5 flex-1 overflow-y-auto">
            {components.map((c) => {
              const Icon = c.icon;
              const isSelected = selectedComponent === c.id;
              return (
                <div
                  key={c.id}
                  onClick={() => {
                    setSelectedComponent(c.id);
                    setFocusTarget({ partId: c.id, nonce: Date.now() });
                  }}
                  className={`p-3 rounded-xl border transition-all cursor-pointer ${
                    isSelected
                      ? 'border-[var(--color-primary)] bg-indigo-50/50 shadow-sm'
                      : 'border-[var(--color-border)] hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <div className="flex items-center gap-2.5 font-bold text-xs text-[var(--color-text-primary)]">
                      <Icon className={`w-4 h-4 ${isSelected ? 'text-[var(--color-primary)]' : 'text-slate-400'}`} />
                      {c.name}
                    </div>
                    <span className="text-[10px] font-bold font-mono text-emerald-700 bg-white px-2 py-0.5 rounded-full border border-emerald-100">
                      {c.health}
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--color-text-secondary)] mb-2">{c.desc}</p>
                  <div className="flex gap-4 text-[10px] text-[var(--color-text-muted)] font-mono">
                    <span>Status: <strong className="text-slate-700">{c.status}</strong></span>
                    <span>Temp: <strong className="text-slate-700">{c.temp}</strong></span>
                    <span>RUL: <strong className="text-slate-700">{c.rul}</strong></span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
