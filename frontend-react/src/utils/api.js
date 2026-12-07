import { API_BASE } from './constants';

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const err = await res.json();
      if (err?.detail) detail = err.detail;
    } catch (_) {}
    throw new Error(detail);
  }
  return res.json();
}

export const twinApi = {
  getHealth: () => request('/health'),
  getDatabaseHealth: () => request('/health/database'),
  getVehicles: () => request('/vehicles/'),
  registerVehicle: (payload) =>
    request('/vehicles/', { method: 'POST', body: JSON.stringify(payload) }),
  getTwinState: (vehicleId) => request(`/twin/${vehicleId}/state`),
  getTelemetryHistory: (vehicleId, limit = 20) =>
    request(`/telemetry/history/${vehicleId}?limit=${limit}`),
  getDiagnostics: (vehicleId) => request(`/twin/${vehicleId}/diagnostics`),
  runDiagnosticScan: (vehicleId) =>
    request(`/twin/${vehicleId}/diagnostics/scan`, { method: 'POST' }),
  getMaintenanceRecords: (vehicleId) =>
    request(`/ai/maintenance-records/${vehicleId}`),
  addMaintenanceRecord: (payload) =>
    request('/ai/maintenance-records', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  runSimulation: (scenario, body) =>
    request(`/simulation/${scenario}`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
};
