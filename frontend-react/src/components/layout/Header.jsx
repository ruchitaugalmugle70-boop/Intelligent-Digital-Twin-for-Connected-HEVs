import { Bell, Search, FlaskConical } from 'lucide-react';

export default function Header({
  isConnected,
  vehicles = [],
  vehicleId = 1,
  onSelectVehicle,
  twinState,
  onOpenSimulation,
  onNavigateTab,
}) {
  const activeVehicle = twinState?.vehicle || vehicles.find((v) => v.id === vehicleId);
  const advisories = twinState?.decision_support?.advisories || [];
  const warningCount = advisories.filter((a) => a.severity !== 'info').length;

  const handleSearchKeyDown = (e) => {
    if (e.key !== 'Enter') return;
    const q = e.target.value.trim().toLowerCase();
    if (!q || !onNavigateTab) return;
    if (q.includes('diag') || q.includes('dtc')) onNavigateTab('diagnostics');
    else if (q.includes('maint') || q.includes('service')) onNavigateTab('maintenance');
    else if (q.includes('ai') || q.includes('rul') || q.includes('risk')) onNavigateTab('ai');
    else if (q.includes('twin') || q.includes('3d') || q.includes('cad')) onNavigateTab('twin');
    else if (q.includes('alert') || q.includes('fault')) onNavigateTab('alerts');
    else if (q.includes('report') || q.includes('export')) onNavigateTab('reports');
    else if (q.includes('sim') || q.includes('acc') || q.includes('sensor')) onNavigateTab('simulation');
    else onNavigateTab('overview');
  };

  return (
    <header className="flex items-center justify-between px-6 py-3 border-b border-[var(--color-border)] bg-white/80 backdrop-blur-md">
      {/* Left: Search */}
      <div className="flex items-center gap-3 flex-1">
        <div className="relative">
          <Search className="w-4 h-4 text-[var(--color-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            onKeyDown={handleSearchKeyDown}
            placeholder="Jump to twin, simulation, diagnostics, AI..."
            className="pl-9 pr-4 py-2 rounded-lg bg-slate-50 border border-[var(--color-border)] text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]/20 focus:border-[var(--color-primary)] w-64 transition-all"
          />
        </div>
      </div>

      {/* Center: Title */}
      <div className="text-center flex-1">
        <h1 className="text-base font-extrabold text-[var(--color-text-primary)] tracking-tight">
          Elespa Intelligent Digital Twin
        </h1>
        <p className="text-[11px] text-[var(--color-text-muted)] mt-0.5">
          Real-Time Operational State, Subsystem Health & Predictive Decision Support
        </p>
      </div>

      {/* Right: Status + Actions */}
      <div className="flex items-center gap-3 flex-1 justify-end">
        <button
          onClick={() => onNavigateTab && onNavigateTab('simulation')}
          className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold bg-indigo-50 border border-indigo-200 text-indigo-700 hover:bg-indigo-100 transition-all cursor-pointer shadow-sm"
        >
          <FlaskConical className="w-3.5 h-3.5 text-indigo-600" />
          <span>AI Simulation Studio</span>
        </button>

        {/* Vehicle Selector / Live VIN */}
        {vehicles.length > 1 ? (
          <select
            value={vehicleId}
            onChange={(e) => onSelectVehicle && onSelectVehicle(Number(e.target.value))}
            className="text-[11px] font-mono font-semibold text-[var(--color-text-primary)] bg-slate-50 px-3 py-1.5 rounded-md border border-[var(--color-border)] cursor-pointer"
          >
            {vehicles.map((v) => (
              <option key={v.id} value={v.id}>
                VIN: {v.vin}
              </option>
            ))}
          </select>
        ) : (
          <span className="text-[11px] font-mono font-semibold text-[var(--color-text-muted)] bg-slate-50 px-3 py-1.5 rounded-md border border-[var(--color-border)]">
            VIN: {activeVehicle?.vin || 'Loading...'}
          </span>
        )}

        {/* Live WebSocket Status */}
        <div
          className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-[11px] font-bold border ${
            isConnected
              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
              : 'bg-slate-100 border-slate-200 text-slate-600'
          }`}
        >
          <span className={`w-2 h-2 rounded-full ${isConnected ? 'bg-emerald-500 live-dot' : 'bg-slate-400'}`} />
          {isConnected ? 'LIVE WS' : 'OFFLINE'}
        </div>

        {/* Notification Bell */}
        <button
          onClick={() => onNavigateTab && onNavigateTab('alerts')}
          className="relative p-2 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer border-none bg-transparent"
          title="View Alerts & Advisories"
        >
          <Bell className="w-5 h-5 text-[var(--color-text-secondary)]" />
          {warningCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-red-500 text-white text-[9px] font-bold flex items-center justify-center">
              {warningCount}
            </span>
          )}
        </button>
      </div>
    </header>
  );
}
