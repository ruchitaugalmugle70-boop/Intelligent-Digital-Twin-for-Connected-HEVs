import { useState } from 'react';
import { FileText, Download, TrendingUp, Zap, Shield } from 'lucide-react';
import { twinApi } from '../../utils/api';

function downloadBlob(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function ReportsView({ vehicleId = 1, twinState, telemetry }) {
  const [downloading, setDownloading] = useState(null);

  const ds = twinState?.decision_support;
  const rider = twinState?.rider_behaviour;
  const vin = twinState?.vehicle?.vin || `VEHICLE-${vehicleId}`;

  const handleDownloadTwinJson = async () => {
    setDownloading('twin');
    try {
      const state = await twinApi.getTwinState(vehicleId);
      downloadBlob(
        JSON.stringify(state, null, 2),
        `${vin}_digital_twin_report.json`,
        'application/json'
      );
    } finally {
      setDownloading(null);
    }
  };

  const handleDownloadTelemetryCsv = async () => {
    setDownloading('csv');
    try {
      const rows = await twinApi.getTelemetryHistory(vehicleId, 200);
      if (!rows.length) return;
      const headers = Object.keys(rows[0]);
      const csv = [
        headers.join(','),
        ...rows.map((r) => headers.map((h) => JSON.stringify(r[h] ?? '')).join(',')),
      ].join('\n');
      downloadBlob(csv, `${vin}_telemetry_history.csv`, 'text/csv');
    } finally {
      setDownloading(null);
    }
  };

  const handleDownloadDecisionReport = async () => {
    setDownloading('ds');
    try {
      const [state, diag] = await Promise.all([
        twinApi.getTwinState(vehicleId),
        twinApi.getDiagnostics(vehicleId),
      ]);
      downloadBlob(
        JSON.stringify(
          {
            vehicle: state.vehicle,
            generated_at: new Date().toISOString(),
            decision_support: state.decision_support,
            maintenance_predictions: state.maintenance_predictions,
            diagnostics: diag,
          },
          null,
          2
        ),
        `${vin}_decision_support_audit.json`,
        'application/json'
      );
    } finally {
      setDownloading(null);
    }
  };

  const exports = [
    {
      id: 'twin',
      title: 'Unified Digital Twin State Snapshot',
      desc: 'Live telemetry, subsystem health scores, rider behaviour, and decision-support advisories',
      format: 'JSON',
      action: handleDownloadTwinJson,
    },
    {
      id: 'csv',
      title: 'Historical Telemetry Export (Last 200 Records)',
      desc: 'Time-series battery, motor, controller, braking, speed, and GPS records from database',
      format: 'CSV',
      action: handleDownloadTelemetryCsv,
    },
    {
      id: 'ds',
      title: 'Predictive Maintenance & Diagnostic Audit',
      desc: 'Risk assessment, failure probabilities, RUL hours, and active DTC diagnostic codes',
      format: 'JSON',
      action: handleDownloadDecisionReport,
    },
  ];

  return (
    <div className="flex flex-col gap-5 fade-in">
      <div className="card-glass p-5 flex justify-between items-center bg-gradient-to-r from-white via-indigo-50/30 to-white">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center">
            <FileText className="w-5 h-5 text-blue-600" />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-[var(--color-text-primary)]">
              Vehicle Reports & Data Export
            </h2>
            <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
              Live database exports for {vin}
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-4">
        <div className="card-glass p-4">
          <div className="flex items-center gap-2 text-emerald-600 font-bold text-xs mb-1">
            <Shield className="w-4 h-4" /> Overall Twin Health
          </div>
          <div className="text-2xl font-extrabold text-slate-800 font-mono">
            {ds?.overall_health_score != null ? `${ds.overall_health_score.toFixed(1)}%` : '--'}
          </div>
          <div className="text-[10px] text-slate-500 mt-1">Risk Level: {ds?.risk_level || 'Pending'}</div>
        </div>

        <div className="card-glass p-4">
          <div className="flex items-center gap-2 text-indigo-600 font-bold text-xs mb-1">
            <Zap className="w-4 h-4" /> Energy Efficiency
          </div>
          <div className="text-2xl font-extrabold text-slate-800 font-mono">
            {rider?.energy_efficiency != null ? `${rider.energy_efficiency.toFixed(1)}%` : '--'}
          </div>
          <div className="text-[10px] text-slate-500 mt-1">
            Rider Profile: {rider?.classification || 'Pending'}
          </div>
        </div>

        <div className="card-glass p-4">
          <div className="flex items-center gap-2 text-amber-600 font-bold text-xs mb-1">
            <TrendingUp className="w-4 h-4" /> Cumulative Odometer
          </div>
          <div className="text-2xl font-extrabold text-slate-800 font-mono">
            {(telemetry?.odometer ?? 0).toFixed(1)} km
          </div>
          <div className="text-[10px] text-slate-500 mt-1">
            Next service in {ds?.next_maintenance_days ?? '--'} days
          </div>
        </div>
      </div>

      <div className="card-glass overflow-hidden">
        <div className="px-5 py-3 border-b border-[var(--color-border)] bg-slate-50/50">
          <h3 className="text-xs font-bold text-[var(--color-text-primary)]">Available Live Exports</h3>
        </div>
        <div className="divide-y divide-slate-100">
          {exports.map((rep) => (
            <div key={rep.id} className="p-4 flex items-center justify-between hover:bg-slate-50">
              <div className="flex items-center gap-3">
                <FileText className="w-5 h-5 text-indigo-600" />
                <div>
                  <div className="font-bold text-xs text-slate-800">{rep.title}</div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    {rep.desc} • Format: {rep.format}
                  </div>
                </div>
              </div>
              <button
                onClick={rep.action}
                disabled={downloading === rep.id}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer bg-white"
              >
                <Download className="w-3.5 h-3.5" />
                {downloading === rep.id ? 'Exporting...' : 'Download'}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
