import { useState, useEffect } from 'react';
import { Settings, Plus } from 'lucide-react';
import { API_BASE, WS_BASE } from '../../utils/constants';
import { twinApi } from '../../utils/api';

export default function SettingsView({
  vehicleId = 1,
  vehicles = [],
  twinState,
  onSelectVehicle,
  onRefreshState,
}) {
  const [backendHealth, setBackendHealth] = useState(null);
  const [vin, setVin] = useState('');
  const [make, setMake] = useState('Elespa');
  const [model, setModel] = useState('E-TWIN Scooter');
  const [year, setYear] = useState(2026);
  const [vehicleType, setVehicleType] = useState('2W-HEV');
  const [msg, setMsg] = useState('');

  useEffect(() => {
    Promise.all([twinApi.getHealth(), twinApi.getDatabaseHealth()])
      .then(([h, db]) => setBackendHealth({ ...h, db }))
      .catch(() => setBackendHealth(null));
  }, []);

  const activeVehicle = twinState?.vehicle || vehicles.find((v) => v.id === vehicleId);

  const handleRegister = async (e) => {
    e.preventDefault();
    setMsg('');
    try {
      const created = await twinApi.registerVehicle({
        vin: vin.trim(),
        make: make.trim(),
        model: model.trim(),
        year: Number(year),
        vehicle_type: vehicleType.trim(),
        status: 'active',
      });
      setVin('');
      setMsg(`Registered vehicle ${created.vin} (ID ${created.id})`);
      if (onRefreshState) await onRefreshState();
      if (onSelectVehicle) onSelectVehicle(created.id);
    } catch (err) {
      setMsg(`Error: ${err.message}`);
    }
  };

  return (
    <div className="flex flex-col gap-5 fade-in">
      <div className="card-glass p-5 flex justify-between items-center bg-gradient-to-r from-white via-indigo-50/30 to-white">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center">
            <Settings className="w-5 h-5 text-slate-700" />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-[var(--color-text-primary)]">
              Platform Settings & Vehicle Registry
            </h2>
            <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
              Live backend runtime status, active vehicle selection, and fleet registration
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-5">
        <div className="card-glass p-5 flex flex-col gap-4">
          <h3 className="text-xs font-bold text-[var(--color-text-primary)] uppercase tracking-wider">
            Runtime & Gateway Status
          </h3>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <div className="text-[10px] text-slate-500 uppercase font-bold">API Status</div>
              <div className="font-mono font-bold text-emerald-700 mt-1">
                {backendHealth?.status || 'Connecting...'}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <div className="text-[10px] text-slate-500 uppercase font-bold">Database Mode</div>
              <div className="font-mono font-bold text-slate-800 mt-1">
                {backendHealth?.db?.mode || '--'} ({backendHealth?.db?.database || '--'})
              </div>
            </div>
          </div>

          <div>
            <label className="text-[11px] font-semibold text-slate-600 block mb-1">Backend API Base URL</label>
            <input
              type="text"
              readOnly
              value={API_BASE}
              className="w-full text-xs font-mono p-2.5 bg-slate-100 border border-slate-200 rounded-lg text-slate-600"
            />
          </div>

          <div>
            <label className="text-[11px] font-semibold text-slate-600 block mb-1">WebSocket Stream</label>
            <input
              type="text"
              readOnly
              value={`${WS_BASE}/ws/vehicle/${vehicleId}`}
              className="w-full text-xs font-mono p-2.5 bg-slate-100 border border-slate-200 rounded-lg text-slate-600"
            />
          </div>

          <div>
            <label className="text-[11px] font-semibold text-slate-600 block mb-1">Active Vehicle</label>
            <select
              value={vehicleId}
              onChange={(e) => onSelectVehicle && onSelectVehicle(Number(e.target.value))}
              className="w-full text-xs font-mono p-2.5 bg-slate-50 border border-slate-200 rounded-lg"
            >
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  #{v.id} — {v.vin} ({v.make} {v.model})
                </option>
              ))}
            </select>
            {activeVehicle && (
              <div className="text-[10px] text-slate-500 mt-1">
                Type: {activeVehicle.vehicle_type} • Year: {activeVehicle.year} • Status: {activeVehicle.status}
              </div>
            )}
          </div>
        </div>

        <form onSubmit={handleRegister} className="card-glass p-5 flex flex-col gap-3">
          <h3 className="text-xs font-bold text-[var(--color-text-primary)] uppercase tracking-wider">
            Register Connected Vehicle
          </h3>

          <div>
            <label className="text-[11px] font-semibold text-slate-600 block mb-1">VIN</label>
            <input
              type="text"
              required
              value={vin}
              onChange={(e) => setVin(e.target.value)}
              placeholder="e.g. EL-SCOOTER-002"
              className="w-full text-xs font-mono p-2.5 bg-slate-50 border border-slate-200 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-semibold text-slate-600 block mb-1">Make</label>
              <input
                type="text"
                required
                value={make}
                onChange={(e) => setMake(e.target.value)}
                className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-600 block mb-1">Model</label>
              <input
                type="text"
                required
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-semibold text-slate-600 block mb-1">Year</label>
              <input
                type="number"
                required
                value={year}
                onChange={(e) => setYear(e.target.value)}
                className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-600 block mb-1">Vehicle Type</label>
              <input
                type="text"
                required
                value={vehicleType}
                onChange={(e) => setVehicleType(e.target.value)}
                className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          {msg && (
            <div className="text-xs font-medium text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg px-3 py-2">
              {msg}
            </div>
          )}

          <div className="mt-auto pt-2 flex justify-end">
            <button
              type="submit"
              className="flex items-center gap-2 px-5 py-2 bg-[var(--color-primary)] text-white text-xs font-bold rounded-lg hover:bg-indigo-700 transition-all cursor-pointer border-none"
            >
              <Plus className="w-4 h-4" /> Register Vehicle
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
