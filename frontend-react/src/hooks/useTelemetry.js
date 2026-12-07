import { useState, useEffect, useCallback } from 'react';
import { useWebSocket } from './useWebSocket';
import { EMPTY_TELEMETRY } from '../utils/constants';
import { twinApi } from '../utils/api';

function formatTimeLabel(isoStr) {
  const d = isoStr ? new Date(isoStr) : new Date();
  if (Number.isNaN(d.getTime())) return '--:--:--';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
}

/**
 * useTelemetry — synchronizes live Digital Twin state via REST + WebSocket.
 */
export function useTelemetry(vehicleId = 1) {
  const { isConnected, lastMessage } = useWebSocket(vehicleId);
  const [vehicles, setVehicles] = useState([]);
  const [twinState, setTwinState] = useState(null);
  const [telemetry, setTelemetry] = useState(EMPTY_TELEMETRY);
  const [gpsTrail, setGpsTrail] = useState([]);
  const [chartData, setChartData] = useState({
    labels: [],
    voltage: [],
    current: [],
    speed: [],
    motorTemp: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadInitialState = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [vehicleList, state, history] = await Promise.all([
        twinApi.getVehicles(),
        twinApi.getTwinState(vehicleId),
        twinApi.getTelemetryHistory(vehicleId, 15).catch(() => []),
      ]);

      setVehicles(vehicleList);
      setTwinState(state);

      if (state?.telemetry) {
        setTelemetry({
          ...EMPTY_TELEMETRY,
          ...state.telemetry,
          health_score: state.decision_support?.overall_health_score ?? 0,
        });
      } else {
        setTelemetry(EMPTY_TELEMETRY);
      }

      if (Array.isArray(history) && history.length > 0) {
        const ordered = [...history].reverse();
        setChartData({
          labels: ordered.map((r) => formatTimeLabel(r.timestamp)),
          voltage: ordered.map((r) => Number((r.battery_voltage ?? 0).toFixed(1))),
          current: ordered.map((r) => Number((r.battery_current ?? 0).toFixed(1))),
          speed: ordered.map((r) => Number((r.speed ?? 0).toFixed(1))),
          motorTemp: ordered.map((r) => Number((r.motor_temperature ?? 0).toFixed(1))),
        });
        setGpsTrail(
          ordered
            .filter((r) => r.gps_latitude != null && r.gps_longitude != null)
            .map((r) => ({ lat: r.gps_latitude, lon: r.gps_longitude }))
        );
      } else {
        setChartData({ labels: [], voltage: [], current: [], speed: [], motorTemp: [] });
        setGpsTrail([]);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [vehicleId]);

  useEffect(() => {
    loadInitialState();
  }, [loadInitialState]);

  // Safety fallback poll every 3s when WebSocket is reconnecting
  useEffect(() => {
    if (isConnected) return undefined;
    const timer = setInterval(() => {
      loadInitialState();
    }, 3000);
    return () => clearInterval(timer);
  }, [isConnected, loadInitialState]);

  // Apply real-time WebSocket updates
  useEffect(() => {
    if (!lastMessage) return;

    if (lastMessage.twin_state) {
      setTwinState(lastMessage.twin_state);
    }

    const tel = lastMessage.twin_state?.telemetry || lastMessage;
    const overallHealth =
      lastMessage.twin_state?.decision_support?.overall_health_score ??
      lastMessage.health_score;

    if (tel && tel.speed !== undefined) {
      setTelemetry((prev) => ({
        ...prev,
        ...tel,
        ...(overallHealth !== undefined ? { health_score: overallHealth } : {}),
      }));

      if (lastMessage.type === 'telemetry_update') {
        const label = formatTimeLabel(tel.timestamp);
        setChartData((prev) => ({
          labels: [...prev.labels, label].slice(-15),
          voltage: [...prev.voltage, Number((tel.battery_voltage ?? 0).toFixed(1))].slice(-15),
          current: [...prev.current, Number((tel.battery_current ?? 0).toFixed(1))].slice(-15),
          speed: [...prev.speed, Number((tel.speed ?? 0).toFixed(1))].slice(-15),
          motorTemp: [...prev.motorTemp, Number((tel.motor_temperature ?? 0).toFixed(1))].slice(-15),
        }));

        if (tel.gps_latitude != null && tel.gps_longitude != null) {
          setGpsTrail((prev) =>
            [...prev, { lat: tel.gps_latitude, lon: tel.gps_longitude }].slice(-20)
          );
        }
      }
    }
  }, [lastMessage]);

  return {
    vehicles,
    twinState,
    telemetry,
    chartData,
    gpsTrail,
    isConnected,
    loading,
    error,
    refreshState: loadInitialState,
  };
}
