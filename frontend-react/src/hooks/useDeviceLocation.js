import { useState, useEffect, useCallback, useRef } from 'react';

/**
 * useDeviceLocation — Reads real-time latitude/longitude from the browser's
 * Geolocation API (laptop/device GPS/Wi-Fi location) via watchPosition.
 */
export function useDeviceLocation(enabled = true) {
  const [coords, setCoords] = useState(null);
  const [trail, setTrail] = useState([]);
  const [status, setStatus] = useState(() =>
    typeof navigator !== 'undefined' && 'geolocation' in navigator
      ? 'requesting'
      : 'unsupported'
  );
  const [errorMsg, setErrorMsg] = useState(null);
  const watchIdRef = useRef(null);

  const handleSuccess = useCallback((pos) => {
    const { latitude, longitude, accuracy, heading, speed } = pos.coords;
    const point = {
      lat: latitude,
      lon: longitude,
      accuracy: accuracy ?? null,
      heading: heading ?? null,
      speedKmh: speed != null ? speed * 3.6 : null,
      timestamp: pos.timestamp || Date.now(),
    };
    setCoords(point);
    setStatus('active');
    setErrorMsg(null);
    setTrail((prev) => {
      const last = prev[prev.length - 1];
      if (
        last &&
        Math.abs(last.lat - latitude) < 1e-6 &&
        Math.abs(last.lon - longitude) < 1e-6
      ) {
        return prev;
      }
      return [...prev, { lat: latitude, lon: longitude }].slice(-40);
    });
  }, []);

  const handleError = useCallback((err) => {
    if (err.code === 1) {
      setStatus('denied');
      setErrorMsg('Location permission denied in browser');
    } else {
      setStatus('error');
      setErrorMsg(err.message || 'Unable to determine device location');
    }
  }, []);

  const startWatch = useCallback(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setStatus('unsupported');
      return;
    }
    setStatus('requesting');
    if (watchIdRef.current != null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
    }
    navigator.geolocation.getCurrentPosition(handleSuccess, handleError, {
      enableHighAccuracy: true,
      timeout: 10000,
      maximumAge: 5000,
    });
    watchIdRef.current = navigator.geolocation.watchPosition(
      handleSuccess,
      handleError,
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 3000,
      }
    );
  }, [handleSuccess, handleError]);

  useEffect(() => {
    if (!enabled) return undefined;
    startWatch();
    return () => {
      if (watchIdRef.current != null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, [enabled, startWatch]);

  return { coords, trail, status, errorMsg, refreshLocation: startWatch };
}
