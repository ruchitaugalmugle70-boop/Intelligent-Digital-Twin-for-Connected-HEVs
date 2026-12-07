import { useState, useEffect, useCallback } from 'react';
import { Wrench, Clock, Plus } from 'lucide-react';
import { twinApi } from '../../utils/api';

const URGENCY_BADGE = {
  ok: 'bg-emerald-50 text-emerald-700',
  watch: 'bg-blue-50 text-blue-700',
  soon: 'bg-amber-50 text-amber-700',
  urgent: 'bg-red-50 text-red-700',
};

export default function MaintenanceView({ vehicleId = 1, twinState, telemetry }) {
  const [records, setRecords] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [subsystemType, setSubsystemType] = useState('braking');
  const [description, setDescription] = useState('');
  const [performedBy, setPerformedBy] = useState('');
  const [saving, setSaving] = useState(false);

  const loadRecords = useCallback(async () => {
    try {
      const list = await twinApi.getMaintenanceRecords(vehicleId);
      setRecords(list);
    } catch (_) {}
  }, [vehicleId]);

  useEffect(() => {
    loadRecords();
  }, [loadRecords]);

  const handleCreateRecord = async (e) => {
    e.preventDefault();
    if (!description.trim()) return;
    setSaving(true);
    try {
      await twinApi.addMaintenanceRecord({
        vehicle_id: vehicleId,
        service_date: new Date().toISOString().slice(0, 10),
        subsystem_type: subsystemType,
        description: description.trim(),
        performed_by: performedBy.trim() || 'Service Engineer',
        odometer_at_service: telemetry?.odometer ?? 0,
        status: 'completed',
      });
      setDescription('');
      setPerformedBy('');
      setShowForm(false);
      await loadRecords();
    } finally {
      setSaving(false);
    }
  };

  const predictions = twinState?.maintenance_predictions || [];

  return (
    <div className="flex flex-col gap-5 fade-in">
      <div className="card-glass p-5 flex justify-between items-center bg-gradient-to-r from-white via-indigo-50/30 to-white">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-100 flex items-center justify-center">
            <Wrench className="w-5 h-5 text-amber-600" />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-[var(--color-text-primary)]">
              Predictive Maintenance & Service History
            </h2>
            <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
              Live AI failure forecasts and logged service interventions
            </p>
          </div>
        </div>
        <button
          onClick={() => setShowForm(!showForm)}
          className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 text-white text-xs font-bold rounded-lg hover:bg-emerald-700 transition-all cursor-pointer shadow-sm border-none"
        >
          <Plus className="w-4 h-4" /> Log Service Record
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleCreateRecord} className="card-glass p-5 grid grid-cols-4 gap-3 items-end">
          <div>
            <label className="text-[11px] font-semibold text-slate-600 block mb-1">Subsystem</label>
            <select
              value={subsystemType}
              onChange={(e) => setSubsystemType(e.target.value)}
              className="w-full text-xs p-2 bg-slate-50 border border-slate-200 rounded-lg"
            >
              <option value="battery">Battery</option>
              <option value="motor">Motor</option>
              <option value="controller">Controller</option>
              <option value="braking">Braking</option>
            </select>
          </div>
          <div>
            <label className="text-[11px] font-semibold text-slate-600 block mb-1">Service Description</label>
            <input
              type="text"
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Brake pad replacement"
              className="w-full text-xs p-2 bg-slate-50 border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="text-[11px] font-semibold text-slate-600 block mb-1">Technician</label>
            <input
              type="text"
              value={performedBy}
              onChange={(e) => setPerformedBy(e.target.value)}
              placeholder="Technician name"
              className="w-full text-xs p-2 bg-slate-50 border border-slate-200 rounded-lg"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 bg-[var(--color-primary)] text-white text-xs font-bold rounded-lg cursor-pointer border-none"
          >
            {saving ? 'Saving...' : 'Save Record'}
          </button>
        </form>
      )}

      <div className="grid grid-cols-2 gap-4">
        {predictions.length === 0 ? (
          <div className="card-glass p-5 col-span-2 text-xs text-slate-500">
            Waiting for subsystem predictions from backend...
          </div>
        ) : (
          predictions.map((item) => (
            <div key={item.subsystem_type} className="card-glass p-4 flex flex-col justify-between">
              <div>
                <div className="flex justify-between items-start mb-2">
                  <span className="font-bold text-xs text-slate-800 capitalize">
                    {item.subsystem_type} Subsystem
                  </span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${URGENCY_BADGE[item.urgency] || URGENCY_BADGE.ok}`}>
                    {item.urgency}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 mb-2">{item.recommended_action}</p>
                <div className="text-xs text-slate-500 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-slate-400" />
                  <span>
                    Due in <strong className="text-slate-700">{item.days_remaining} days</strong> • Failure prob.{' '}
                    <strong className="text-slate-700">{(item.failure_probability * 100).toFixed(1)}%</strong>
                  </span>
                </div>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 flex justify-between items-center text-[11px] text-slate-400">
                <span>Est. Date: {item.predicted_failure_date || '--'}</span>
                <span className="font-mono">{item.source_system}</span>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="card-glass overflow-hidden">
        <div className="px-5 py-3 border-b border-[var(--color-border)] bg-slate-50/50 flex justify-between items-center">
          <h3 className="text-xs font-bold text-[var(--color-text-primary)]">Historical Maintenance Records</h3>
          <span className="text-[10px] text-slate-400">{records.length} logged</span>
        </div>
        <div className="divide-y divide-slate-100 text-xs">
          {records.length === 0 ? (
            <div className="p-4 text-slate-400 text-center">No maintenance records logged for this vehicle yet.</div>
          ) : (
            records.map((rec) => (
              <div key={rec.id} className="p-4 flex justify-between items-center">
                <div>
                  <div className="font-bold text-slate-800 capitalize">
                    {rec.subsystem_type} — {rec.description}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    {rec.service_date} • {rec.performed_by || 'Service Team'} • Odometer: {rec.odometer_at_service ?? '--'} km
                  </div>
                </div>
                <span className="px-2 py-0.5 bg-emerald-50 text-emerald-700 rounded text-[10px] font-bold uppercase">
                  {rec.status}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
