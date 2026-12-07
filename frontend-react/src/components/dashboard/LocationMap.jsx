import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Crosshair,
  RefreshCw,
  Maximize2,
  Minimize2,
  MapPin,
  Navigation,
  Search,
  Play,
  Square,
} from 'lucide-react';
import { searchPlace } from '../../utils/routing';

function computeHeading(trail) {
  if (!trail || trail.length < 2) return null;
  const prev = trail[trail.length - 2];
  const curr = trail[trail.length - 1];
  const dLat = curr.lat - prev.lat;
  const dLon = curr.lon - prev.lon;
  if (Math.abs(dLat) < 1e-7 && Math.abs(dLon) < 1e-7) return null;
  const rad = Math.atan2(dLon, dLat);
  const deg = ((rad * 180) / Math.PI + 360) % 360;
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return `${Math.round(deg)}° (${dirs[Math.round(deg / 45) % 8]})`;
}

const USER_LOCATION_ICON = L.divIcon({
  className: 'custom-user-gps-pin',
  html: `
    <div style="position:relative;width:28px;height:28px;display:flex;align-items:center;justify-content:center;">
      <span class="uber-vehicle-pulse" style="position:absolute;width:26px;height:26px;border-radius:9999px;background:rgba(37,99,235,0.32);"></span>
      <span style="width:14px;height:14px;border-radius:9999px;background:#2563EB;border:2.5px solid #FFFFFF;box-shadow:0 2px 6px rgba(0,0,0,0.4);"></span>
    </div>
  `,
  iconSize: [28, 28],
  iconAnchor: [14, 14],
});

const makeEndpointIcon = (color, label) =>
  L.divIcon({
    className: 'custom-endpoint-pin',
    html: `<div style="padding:2px 6px;border-radius:9999px;background:${color};color:#fff;font-size:10px;font-weight:700;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.35);white-space:nowrap;">${label}</div>`,
    iconSize: [44, 20],
    iconAnchor: [22, 10],
  });

const START_ICON = makeEndpointIcon('#059669', 'START');
const DEST_ICON = makeEndpointIcon('#DC2626', 'DEST');
const TOUCH_ICON = L.divIcon({
  className: 'custom-touch-focus-pin',
  html: `
    <div style="position:relative;width:28px;height:28px;display:flex;align-items:center;justify-content:center;">
      <span style="position:absolute;width:26px;height:26px;border-radius:9999px;border:2px solid #D97706;background:rgba(245,158,11,0.2);"></span>
      <span style="width:10px;height:10px;border-radius:9999px;background:#D97706;border:2px solid #FFFFFF;box-shadow:0 2px 5px rgba(0,0,0,0.35);"></span>
    </div>
  `,
  iconSize: [28, 28],
  iconAnchor: [14, 14],
});

export default function LocationMap({
  telemetry,
  gpsTrail = [],
  deviceLocation,
  expanded = false,
  onToggleExpand,
  trip,
  onUpdateRoute,
  onStartTrip,
  onStopTrip,
}) {
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const accuracyCircleRef = useRef(null);
  const trailLineRef = useRef(null);
  const routeLineRef = useRef(null);
  const startMarkerRef = useRef(null);
  const destMarkerRef = useRef(null);
  const touchMarkerRef = useRef(null);
  const lastFitRouteRef = useRef(null);

  const [followPin, setFollowPin] = useState(true);
  const [pickMode, setPickMode] = useState(null);
  const [touchedPoint, setTouchedPoint] = useState(null);
  const [searchTarget, setSearchTarget] = useState('dest');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);

  const pickModeRef = useRef(pickMode);
  pickModeRef.current = pickMode;
  const tripRef = useRef(trip);
  tripRef.current = trip;

  const isTripActive = trip?.status === 'en_route' || trip?.status === 'arrived';
  const hasDeviceCoords = deviceLocation?.coords?.lat != null && deviceLocation?.coords?.lon != null;

  let activeLat = telemetry?.gps_latitude;
  let activeLon = telemetry?.gps_longitude;
  let accuracy = null;
  let updatedTs = telemetry?.timestamp;
  let sourceBadge = 'Telemetry GPS';

  if (isTripActive && trip?.currentPos) {
    activeLat = trip.currentPos.lat;
    activeLon = trip.currentPos.lon;
    updatedTs = trip.currentPos.timestamp || telemetry?.timestamp;
    sourceBadge = trip.status === 'arrived' ? 'Destination Reached' : 'On The Way';
  } else if (hasDeviceCoords) {
    activeLat = deviceLocation.coords.lat;
    activeLon = deviceLocation.coords.lon;
    accuracy = deviceLocation.coords.accuracy;
    updatedTs = deviceLocation.coords.timestamp;
    sourceBadge = 'User Location';
  }

  const activeTrail = useMemo(() => {
    if (isTripActive) return [];
    if (hasDeviceCoords) return deviceLocation.trail || [];
    return gpsTrail || [];
  }, [isTripActive, hasDeviceCoords, deviceLocation?.trail, gpsTrail]);

  const routeCoords = useMemo(() => trip?.routeCoords || [], [trip?.routeCoords]);

  const statusMeta = useMemo(() => {
    if (isTripActive && trip?.currentPos) {
      return `${Math.round(trip.currentPos.heading || 0)}°`;
    }
    if (accuracy != null) return `±${Math.round(accuracy)} m`;
    return computeHeading(activeTrail) || 'Live Fix';
  }, [isTripActive, trip?.currentPos, accuracy, activeTrail]);

  const updatedStr = updatedTs
    ? new Date(updatedTs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    : 'Awaiting fix';

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return undefined;

    const initialLat = activeLat ?? 18.5204;
    const initialLon = activeLon ?? 73.8567;

    const map = L.map(mapContainerRef.current, {
      center: [initialLat, initialLon],
      zoom: 16,
      zoomControl: true,
      attributionControl: false,
      tap: true,
      tapTolerance: 15,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
    }).addTo(map);

    map.on('dragstart', () => setFollowPin(false));
    map.on('click', (e) => {
      const mode = pickModeRef.current;
      const picked = {
        lat: e.latlng.lat,
        lon: e.latlng.lng,
        label: `${e.latlng.lat.toFixed(4)}, ${e.latlng.lng.toFixed(4)}`,
      };

      // Smoothly redirect the map viewport to the user's touch/click point
      setFollowPin(false);
      map.panTo(e.latlng, { animate: true, duration: 0.35 });

      if (mode && onUpdateRoute) {
        const currTrip = tripRef.current;
        if (mode === 'start') {
          onUpdateRoute(picked, currTrip?.destination || null);
        } else if (mode === 'dest') {
          onUpdateRoute(currTrip?.start || null, picked);
        }
        setPickMode(null);
        setTouchedPoint(null);
        return;
      }

      setTouchedPoint(picked);
    });

    accuracyCircleRef.current = L.circle([initialLat, initialLon], {
      radius: 0,
      color: '#2563EB',
      fillColor: '#3B82F6',
      fillOpacity: 0.12,
      weight: 1,
    }).addTo(map);

    trailLineRef.current = L.polyline([], { color: '#2563EB', weight: 3, opacity: 0.65 }).addTo(map);
    routeLineRef.current = L.polyline([], { color: '#0284C7', weight: 4.5, opacity: 0.88, dashArray: '8 6' }).addTo(map);
    markerRef.current = L.marker([initialLat, initialLon], { icon: USER_LOCATION_ICON, zIndexOffset: 500 }).addTo(map);

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
      trailLineRef.current = null;
      routeLineRef.current = null;
      accuracyCircleRef.current = null;
      startMarkerRef.current = null;
      destMarkerRef.current = null;
      touchMarkerRef.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Resize Leaflet cleanly when maximized/minimized
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return undefined;
    const t = setTimeout(() => {
      map.invalidateSize();
      if (routeCoords.length > 1) {
        map.fitBounds(L.latLngBounds(routeCoords), { padding: [36, 36] });
      }
    }, 120);
    return () => clearTimeout(t);
  }, [expanded, routeCoords]);

  // Sync user marker, accuracy ring, trail, route, and endpoints
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (activeLat != null && activeLon != null) {
      const latLng = [activeLat, activeLon];
      markerRef.current?.setLatLng(latLng);
      accuracyCircleRef.current?.setLatLng(latLng);
      accuracyCircleRef.current?.setRadius(accuracy && accuracy < 1500 ? accuracy : 0);
      if (followPin) {
        map.panTo(latLng, { animate: true });
      }
    }

    trailLineRef.current?.setLatLngs(activeTrail.map((p) => [p.lat, p.lon]));
    routeLineRef.current?.setLatLngs(routeCoords);

    if (trip?.start && (trip?.destination || isTripActive)) {
      if (!startMarkerRef.current) {
        startMarkerRef.current = L.marker([trip.start.lat, trip.start.lon], { icon: START_ICON }).addTo(map);
      } else {
        startMarkerRef.current.setLatLng([trip.start.lat, trip.start.lon]);
      }
    } else if (startMarkerRef.current) {
      startMarkerRef.current.remove();
      startMarkerRef.current = null;
    }

    if (trip?.destination) {
      if (!destMarkerRef.current) {
        destMarkerRef.current = L.marker([trip.destination.lat, trip.destination.lon], { icon: DEST_ICON }).addTo(map);
      } else {
        destMarkerRef.current.setLatLng([trip.destination.lat, trip.destination.lon]);
      }
    } else if (destMarkerRef.current) {
      destMarkerRef.current.remove();
      destMarkerRef.current = null;
    }

    if (touchedPoint) {
      if (!touchMarkerRef.current) {
        touchMarkerRef.current = L.marker([touchedPoint.lat, touchedPoint.lon], {
          icon: TOUCH_ICON,
          zIndexOffset: 650,
        }).addTo(map);
      } else {
        touchMarkerRef.current.setLatLng([touchedPoint.lat, touchedPoint.lon]);
      }
    } else if (touchMarkerRef.current) {
      touchMarkerRef.current.remove();
      touchMarkerRef.current = null;
    }
  }, [
    activeLat,
    activeLon,
    accuracy,
    activeTrail,
    routeCoords,
    followPin,
    isTripActive,
    trip?.start,
    trip?.destination,
    touchedPoint,
  ]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || routeCoords.length < 2) return;
    const sig = `${routeCoords[0]?.[0]}:${routeCoords[routeCoords.length - 1]?.[0]}`;
    if (lastFitRouteRef.current !== sig) {
      lastFitRouteRef.current = sig;
      map.fitBounds(L.latLngBounds(routeCoords), { padding: [32, 32] });
    }
  }, [routeCoords]);

  const handleRecenter = () => {
    setFollowPin(true);
    setTouchedPoint(null);
    if (mapRef.current && activeLat != null && activeLon != null) {
      mapRef.current.setView([activeLat, activeLon], 16, { animate: true });
    }
  };

  const handleTouchSetRoute = (role) => {
    if (!touchedPoint || !onUpdateRoute) return;
    if (role === 'start') {
      onUpdateRoute(touchedPoint, trip?.destination || null);
    } else if (role === 'dest') {
      const startPt =
        trip?.start ||
        (hasDeviceCoords
          ? { lat: deviceLocation.coords.lat, lon: deviceLocation.coords.lon, label: 'My Location' }
          : null);
      onUpdateRoute(startPt, touchedPoint);
    }
    setTouchedPoint(null);
  };

  const handleTouchGoNow = async () => {
    if (!touchedPoint || !onUpdateRoute || !onStartTrip) return;
    const startPt =
      trip?.start ||
      (hasDeviceCoords
        ? { lat: deviceLocation.coords.lat, lon: deviceLocation.coords.lon, label: 'My Location' }
        : activeLat != null && activeLon != null
        ? { lat: activeLat, lon: activeLon, label: 'Current GPS' }
        : null);
    if (!startPt) return;
    await onUpdateRoute(startPt, touchedPoint);
    setTouchedPoint(null);
    onStartTrip();
  };

  const handleSearch = async (e) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearching(true);
    try {
      const results = await searchPlace(searchQuery);
      setSearchResults(results);
    } catch (_) {
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  };

  const handlePickResult = (place) => {
    const pt = { lat: place.lat, lon: place.lon, label: place.name.split(',')[0] };
    if (searchTarget === 'start') {
      onUpdateRoute?.(pt, trip?.destination || null);
    } else {
      onUpdateRoute?.(trip?.start || null, pt);
    }
    setSearchResults([]);
    setSearchQuery('');
  };

  const handleUseMyLocation = () => {
    if (!hasDeviceCoords) {
      deviceLocation?.refreshLocation?.();
      return;
    }
    onUpdateRoute?.(
      { lat: deviceLocation.coords.lat, lon: deviceLocation.coords.lon, label: 'My Location' },
      trip?.destination || null
    );
  };

  const remainingKm = trip?.distanceKm
    ? Math.max(0, trip.distanceKm * (1 - (trip.progress || 0)))
    : 0;
  const remainingMin = trip?.durationMin
    ? Math.max(0, Math.ceil(trip.durationMin * (1 - (trip.progress || 0))))
    : 0;

  return (
    <div
      className={`card-glass overflow-hidden flex flex-col ${
        expanded ? 'fixed inset-4 z-[9000] shadow-2xl bg-white' : ''
      }`}
    >
      {/* Card Header */}
      <div className="px-4 py-2.5 border-b border-[var(--color-border)] bg-slate-50/50 flex justify-between items-center gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <h3 className="text-[12px] font-bold text-[var(--color-text-primary)]">Live GPS Map</h3>
          <span
            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
              trip?.status === 'en_route'
                ? 'bg-blue-50 text-blue-700 border border-blue-200'
                : hasDeviceCoords
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                : 'bg-slate-100 text-slate-600 border border-slate-200'
            }`}
          >
            {sourceBadge}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={handleRecenter}
            className={`p-1 rounded border cursor-pointer ${
              followPin
                ? 'border-blue-300 bg-blue-50 text-blue-700'
                : 'border-[var(--color-border)] bg-white text-slate-600 hover:text-indigo-600'
            }`}
            title="Center on my location"
          >
            <Crosshair className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => deviceLocation?.refreshLocation?.()}
            className="p-1 rounded border border-[var(--color-border)] bg-white text-slate-600 hover:text-indigo-600 cursor-pointer"
            title="Refresh GPS location"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
          {onToggleExpand && (
            <button
              onClick={onToggleExpand}
              className="flex items-center gap-1 px-2 py-1 rounded border border-[var(--color-border)] bg-white text-[10px] font-semibold text-slate-700 hover:text-indigo-600 cursor-pointer"
              title={expanded ? 'Minimize Map' : 'Maximize Map'}
            >
              {expanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              <span>{expanded ? 'Minimize' : 'Maximize'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Start & Destination Route Planner */}
      <div className="px-3 py-2 border-b border-[var(--color-border)] bg-slate-50/80 flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
          <button
            onClick={() => setPickMode(pickMode === 'start' ? null : 'start')}
            className={`flex items-center gap-1 px-2 py-1 rounded border cursor-pointer font-semibold ${
              pickMode === 'start'
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50'
            }`}
          >
            <MapPin className="w-3 h-3" />
            {pickMode === 'start' ? 'Click Map for Start...' : `Start: ${trip?.start?.label || 'Not set'}`}
          </button>

          <button
            onClick={handleUseMyLocation}
            className="px-2 py-1 rounded border border-slate-200 bg-white text-slate-600 hover:text-indigo-600 cursor-pointer font-medium"
          >
            Use My Location
          </button>

          <button
            onClick={() => setPickMode(pickMode === 'dest' ? null : 'dest')}
            className={`flex items-center gap-1 px-2 py-1 rounded border cursor-pointer font-semibold ${
              pickMode === 'dest'
                ? 'bg-red-600 text-white border-red-600'
                : 'bg-white text-red-700 border-red-200 hover:bg-red-50'
            }`}
          >
            <Navigation className="w-3 h-3" />
            {pickMode === 'dest' ? 'Click Map for Dest...' : `Dest: ${trip?.destination?.label || 'Click to Pick'}`}
          </button>

          {trip?.start && trip?.destination && (
            trip.status === 'en_route' ? (
              <button
                onClick={onStopTrip}
                className="ml-auto flex items-center gap-1 px-2.5 py-1 rounded bg-amber-600 text-white font-bold border-none cursor-pointer"
              >
                <Square className="w-3 h-3" /> Stop
              </button>
            ) : (
              <button
                onClick={onStartTrip}
                className="ml-auto flex items-center gap-1 px-2.5 py-1 rounded bg-indigo-600 text-white font-bold border-none cursor-pointer hover:bg-indigo-700"
              >
                <Play className="w-3 h-3" /> Start Trip
              </button>
            )
          )}
        </div>

        <form onSubmit={handleSearch} className="relative flex gap-1.5">
          <select
            value={searchTarget}
            onChange={(e) => setSearchTarget(e.target.value)}
            className="text-[10px] font-semibold px-2 py-1 rounded border border-slate-200 bg-white text-slate-700"
          >
            <option value="dest">Search Dest</option>
            <option value="start">Search Start</option>
          </select>
          <div className="relative flex-1">
            <Search className="w-3 h-3 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search place or landmark..."
              className="w-full pl-7 pr-2 py-1 text-[11px] bg-white border border-slate-200 rounded focus:outline-none focus:border-indigo-400"
            />
          </div>
          <button
            type="submit"
            disabled={searching}
            className="px-2.5 py-1 rounded bg-slate-800 text-white text-[10px] font-semibold border-none cursor-pointer"
          >
            {searching ? '...' : 'Find'}
          </button>

          {searchResults.length > 0 && (
            <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-lg shadow-lg z-[1000] max-h-36 overflow-y-auto divide-y divide-slate-100">
              {searchResults.map((item, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => handlePickResult(item)}
                  className="w-full text-left px-3 py-1.5 text-[11px] text-slate-700 hover:bg-indigo-50 bg-transparent border-none cursor-pointer"
                >
                  {item.name}
                </button>
              ))}
            </div>
          )}
        </form>
      </div>

      {/* Interactive Leaflet Map */}
      <div
        className={`relative ${expanded ? 'flex-1' : ''}`}
        style={expanded ? { minHeight: 340 } : { height: 220 }}
      >
        <div
          ref={mapContainerRef}
          className="w-full h-full z-0"
          style={expanded ? { height: '100%', width: '100%' } : { height: 220, width: '100%' }}
        />

        {trip?.destination && trip.distanceKm > 0 && (
          <div className="absolute top-2 right-2 z-[500] bg-white/95 backdrop-blur-sm border border-indigo-200 rounded-lg px-2.5 py-1.5 text-[10px] shadow-sm">
            <div className="font-bold text-indigo-800">
              {trip.status === 'en_route'
                ? `En Route • ${remainingKm.toFixed(2)} km left (~${remainingMin} min)`
                : trip.status === 'arrived'
                ? 'Destination Reached'
                : `Route: ${trip.distanceKm.toFixed(2)} km (~${Math.ceil(trip.durationMin)} min)`}
            </div>
            {trip.status === 'en_route' && (
              <div className="w-full h-1 bg-slate-200 rounded-full mt-1 overflow-hidden">
                <div
                  className="h-full bg-indigo-600 transition-all"
                  style={{ width: `${Math.round((trip.progress || 0) * 100)}%` }}
                />
              </div>
            )}
          </div>
        )}

        {touchedPoint && (
          <div className="absolute left-2.5 right-2.5 bottom-2.5 z-[500] bg-white/95 backdrop-blur-md border border-amber-300 rounded-xl px-3 py-2 shadow-lg flex flex-wrap items-center justify-between gap-2 text-[10px]">
            <div className="min-w-0">
              <div className="font-bold text-slate-900">Map Focus Redirected</div>
              <div className="font-mono text-slate-600">
                {touchedPoint.lat.toFixed(5)}°, {touchedPoint.lon.toFixed(5)}°
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleTouchSetRoute('start')}
                className="px-2 py-1 rounded border border-emerald-200 bg-emerald-50 text-emerald-700 font-semibold cursor-pointer hover:bg-emerald-100"
              >
                Set Start
              </button>
              <button
                type="button"
                onClick={() => handleTouchSetRoute('dest')}
                className="px-2 py-1 rounded border border-indigo-200 bg-indigo-50 text-indigo-700 font-semibold cursor-pointer hover:bg-indigo-100"
              >
                Set Dest
              </button>
              <button
                type="button"
                onClick={handleTouchGoNow}
                className="px-2.5 py-1 rounded border-none bg-indigo-600 text-white font-bold cursor-pointer hover:bg-indigo-700"
              >
                Go Here
              </button>
              <button
                type="button"
                onClick={handleRecenter}
                className="px-2 py-1 rounded border border-slate-200 bg-white text-slate-600 font-semibold cursor-pointer hover:text-slate-900"
              >
                My GPS
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="p-3 bg-slate-50/80 border-t border-[var(--color-border)]">
        <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[11px]">
          <div>
            <span className="text-[var(--color-text-muted)]">Latitude: </span>
            <span className="font-mono font-semibold">
              {activeLat != null ? `${activeLat.toFixed(5)}°` : '--'}
            </span>
          </div>
          <div>
            <span className="text-[var(--color-text-muted)]">Longitude: </span>
            <span className="font-mono font-semibold">
              {activeLon != null ? `${activeLon.toFixed(5)}°` : '--'}
            </span>
          </div>
          <div>
            <span className="text-[var(--color-text-muted)]">Accuracy / Heading: </span>
            <span className="font-mono font-semibold">{statusMeta}</span>
          </div>
          <div>
            <span className="text-[var(--color-text-muted)]">Updated: </span>
            <span className="font-mono font-semibold">{updatedStr}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
