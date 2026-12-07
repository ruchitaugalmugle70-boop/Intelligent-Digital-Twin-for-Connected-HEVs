import { useState, useEffect, useCallback } from 'react';
import { RefreshCw } from 'lucide-react';
import { twinApi } from '../../utils/api';

export default function DiagnosticsView({ vehicleId = 1, twinState }) {
  const [isScanning, setIsScanning] = useState(false);
  const [diagData, setDiagData] = useState(null);
  const [lastScanTime, setLastScanTime] = useState(null);
  const [error, setError] = useState(null);

  const loadDiagnostics = useCallback(async () => {
    try {
      const data = await twinApi.getDiagnostics(vehicleId);
      setDiagData(data);
      setError(null);
    } catch (err) {
      setError(err.message);
    }
  }, [vehicleId]);

  useEffect(() => {
    loadDiagnostics();
  }, [loadDiagnostics, twinState?.diagnostics?.length]);

  const handleScan = async () => {
    setIsScanning(true);
    setError(null);
    try {
      const res = await twinApi.runDiagnosticScan(vehicleId);
      setLastScanTime(res.scanned_at);
      await loadDiagnostics();
    } catch (err) {
      setError(err.message);
    } finally {
      setIsScanning(false);
    }
  };

  const diagnostics = diagData?.diagnostics || twinState?.diagnostics || [];
  const activeCount = diagData?.active_fault_count ?? diagnostics.filter((d) => d.status === 'ACTIVE').length;
  const milStatus = diagData?.mil_status || 'OFF';
  const commStatus = twinState?.telemetry?.communication_status || 'unknown';
  const latestTimestamp = lastScanTime || diagnostics[0]?.timestamp;

  return (
    <div className="flex flex-col gap-5 fade-in">
      <div className="card-glass p-5 flex justify-between items-center bg-gradient-to-r from-white via-indigo-50/30 to-white">
        <div>
          <h2 className="text-base font-extrabold text-[var(--color-text-primary)]">
            Diagnostic Trouble Codes & System Self-Test
          </h2>
          <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
            Live fault codes and AI Technician diagnostic recommendations
          </p>
        </div>
        <button
          onClick={handleScan}
          disabled={isScanning}
          className="flex items-center gap-2 px-4 py-2 bg-[var(--color-primary)] text-white text-xs font-bold rounded-lg hover:bg-indigo-700 transition-all cursor-pointer shadow-sm shadow-indigo-200 border-none"
        >
          <RefreshCw className={`w-4 h-4 ${isScanning ? 'animate-spin' : ''}`} />
          <span>{isScanning ? 'Running Scan...' : 'Run Diagnostic Scan'}</span>
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
          Failed to load diagnostics: {error}
        </div>
      )}

      <div className="grid grid-cols-4 gap-4">
        <div className={`card-glass p-4 border-l-4 ${milStatus === 'ON' ? 'border-l-red-500' : 'border-l-emerald-500'}`}>
          <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wide">Malfunction Indicator</div>
          <div className={`text-lg font-extrabold my-1 ${milStatus === 'ON' ? 'text-red-600' : 'text-emerald-600'}`}>
            {milStatus}
          </div>
          <div className="text-[10px] text-slate-500">{activeCount} active diagnostic alerts</div>
        </div>

        <div className="card-glass p-4 border-l-4 border-l-emerald-500">
          <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wide">Telemetry Link</div>
          <div className="text-lg font-extrabold text-emerald-600 my-1 capitalize">{commStatus}</div>
          <div className="text-[10px] text-slate-500">Synchronized via FastAPI</div>
        </div>

        <div className="card-glass p-4 border-l-4 border-l-amber-500">
          <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wide">Active Faults</div>
          <div className="text-lg font-extrabold text-amber-600 my-1">{activeCount}</div>
          <div className="text-[10px] text-slate-500">From live telemetry & AI scan</div>
        </div>

        <div className="card-glass p-4 border-l-4 border-l-blue-500">
          <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wide">Last Scan</div>
          <div className="text-sm font-extrabold text-slate-800 my-1 font-mono">
            {latestTimestamp ? new Date(latestTimestamp).toLocaleTimeString() : 'None yet'}
          </div>
          <div className="text-[10px] text-slate-500">Database persisted log</div>
        </div>
      </div>

      <div className="card-glass overflow-hidden">
        <div className="px-5 py-3 border-b border-[var(--color-border)] bg-slate-50/50 flex justify-between items-center">
          <h3 className="text-xs font-bold text-[var(--color-text-primary)]">Diagnostic Trouble Code (DTC) Log</h3>
          <span className="text-[10px] text-slate-400">{diagnostics.length} records</span>
        </div>
        <table className="w-full text-xs text-left">
          <thead>
            <tr className="border-b border-slate-100 text-slate-400 text-[10px] bg-slate-50/50">
              <th className="p-3 font-bold">DTC Code</th>
              <th className="p-3 font-bold">Module</th>
              <th className="p-3 font-bold">Description</th>
              <th className="p-3 font-bold">Status</th>
              <th className="p-3 font-bold">Recommended Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-[11px]">
            {diagnostics.length === 0 ? (
              <tr>
                <td colSpan="5" className="p-6 text-center text-slate-400">
                  No diagnostic records yet. Click "Run Diagnostic Scan" or wait for telemetry.
                </td>
              </tr>
            ) : (
              diagnostics.map((dtc, idx) => {
                const isPass = dtc.status === 'PASS' || dtc.severity === 'pass';
                return (
                  <tr key={dtc.id || idx} className="hover:bg-slate-50/50">
                    <td className="p-3 font-mono font-bold text-indigo-600">{dtc.dtc_code}</td>
                    <td className="p-3 font-bold">{dtc.module}</td>
                    <td className="p-3 text-slate-700">{dtc.description}</td>
                    <td className="p-3">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          isPass
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : dtc.severity === 'critical'
                            ? 'bg-red-50 text-red-700 border border-red-200'
                            : 'bg-amber-50 text-amber-700 border border-amber-200'
                        }`}
                      >
                        {dtc.status}
                      </span>
                    </td>
                    <td className="p-3 text-slate-600">{dtc.recommendation || 'Monitor'}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
