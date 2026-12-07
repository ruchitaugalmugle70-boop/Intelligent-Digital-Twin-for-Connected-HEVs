import { useState, useEffect, useRef, useCallback } from 'react';
import { WS_BASE } from '../utils/constants';

/**
 * useWebSocket — manages WebSocket connection for a given vehicleId with auto-reconnect.
 */
export function useWebSocket(vehicleId = 1) {
  const [isConnected, setIsConnected] = useState(false);
  const [lastMessage, setLastMessage] = useState(null);
  const wsRef = useRef(null);
  const reconnectTimer = useRef(null);

  const connect = useCallback(() => {
    try {
      const ws = new WebSocket(`${WS_BASE}/ws/vehicle/${vehicleId}`);

      ws.onopen = () => setIsConnected(true);

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.type !== 'connected') {
            setLastMessage(data);
          }
        } catch (_) {}
      };

      ws.onerror = () => setIsConnected(false);

      ws.onclose = () => {
        setIsConnected(false);
        wsRef.current = null;
        reconnectTimer.current = setTimeout(connect, 4000);
      };

      wsRef.current = ws;
    } catch (_) {
      setIsConnected(false);
      reconnectTimer.current = setTimeout(connect, 4000);
    }
  }, [vehicleId]);

  useEffect(() => {
    connect();
    return () => {
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
      if (wsRef.current) wsRef.current.close();
    };
  }, [connect]);

  return { isConnected, lastMessage };
}
