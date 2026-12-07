/**
 * Geocoding & Road Routing Utilities (Nominatim + OSRM)
 * Provides place search, road-following route geometry, and polyline interpolation.
 */

const EARTH_RADIUS_KM = 6371;

export function haversineKm(a, b) {
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

export function computeBearingDeg(a, b) {
  const toRad = (d) => (d * Math.PI) / 180;
  const dLon = toRad(b.lon - a.lon);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export async function searchPlace(query) {
  const q = query.trim();
  if (!q) return [];
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(q)}`;
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error('Place search failed');
  const items = await res.json();
  return items.map((item) => ({
    name: item.display_name,
    lat: Number(item.lat),
    lon: Number(item.lon),
  }));
}

export async function fetchRoadRoute(start, destination) {
  const fallbackDist = Math.max(0.1, haversineKm(start, destination));
  const fallbackCoords = [];
  const steps = 24;
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    fallbackCoords.push([
      start.lat + (destination.lat - start.lat) * u,
      start.lon + (destination.lon - start.lon) * u,
    ]);
  }

  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${start.lon},${start.lat};${destination.lon},${destination.lat}?overview=full&geometries=geojson`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('OSRM unavailable');
    const data = await res.json();
    const route = data?.routes?.[0];
    if (!route?.geometry?.coordinates?.length) throw new Error('No route found');

    const coords = route.geometry.coordinates.map(([lon, lat]) => [lat, lon]);
    const distanceKm = route.distance / 1000;
    const durationMin = route.duration / 60;
    return { coords, distanceKm, durationMin, isRoadRoute: true };
  } catch (_) {
    return {
      coords: fallbackCoords,
      distanceKm: fallbackDist,
      durationMin: (fallbackDist / 35) * 60,
      isRoadRoute: false,
    };
  }
}

/**
 * Interpolate [lat, lon] and heading along a route polyline for progress in [0, 1].
 */
export function interpolateAlongRoute(coords, progress) {
  if (!coords || coords.length === 0) return null;
  if (coords.length === 1 || progress <= 0) {
    return { lat: coords[0][0], lon: coords[0][1], heading: 0 };
  }
  if (progress >= 1) {
    const last = coords[coords.length - 1];
    const prev = coords[coords.length - 2];
    return {
      lat: last[0],
      lon: last[1],
      heading: computeBearingDeg({ lat: prev[0], lon: prev[1] }, { lat: last[0], lon: last[1] }),
    };
  }

  const segLengths = [];
  let total = 0;
  for (let i = 1; i < coords.length; i++) {
    const d = haversineKm(
      { lat: coords[i - 1][0], lon: coords[i - 1][1] },
      { lat: coords[i][0], lon: coords[i][1] }
    );
    segLengths.push(d);
    total += d;
  }

  if (total <= 0) {
    return { lat: coords[0][0], lon: coords[0][1], heading: 0 };
  }

  const targetDist = progress * total;
  let accum = 0;
  for (let i = 0; i < segLengths.length; i++) {
    const segLen = segLengths[i];
    if (accum + segLen >= targetDist || i === segLengths.length - 1) {
      const u = segLen > 0 ? Math.min(1, Math.max(0, (targetDist - accum) / segLen)) : 0;
      const a = coords[i];
      const b = coords[i + 1];
      return {
        lat: a[0] + (b[0] - a[0]) * u,
        lon: a[1] + (b[1] - a[1]) * u,
        heading: computeBearingDeg({ lat: a[0], lon: a[1] }, { lat: b[0], lon: b[1] }),
      };
    }
    accum += segLen;
  }
  return { lat: coords[0][0], lon: coords[0][1], heading: 0 };
}

/**
 * Split a route polyline at `progress` [0, 1] into traveled & remaining segments for Uber-style navigation rendering.
 */
export function splitRouteAtProgress(coords, progress) {
  if (!coords || coords.length === 0) {
    return { pos: null, traveled: [], remaining: [] };
  }
  if (coords.length === 1 || progress <= 0) {
    const heading =
      coords.length > 1
        ? computeBearingDeg({ lat: coords[0][0], lon: coords[0][1] }, { lat: coords[1][0], lon: coords[1][1] })
        : 0;
    return {
      pos: { lat: coords[0][0], lon: coords[0][1], heading },
      traveled: [[coords[0][0], coords[0][1]]],
      remaining: coords,
    };
  }
  if (progress >= 1) {
    const last = coords[coords.length - 1];
    const prev = coords[coords.length - 2];
    return {
      pos: {
        lat: last[0],
        lon: last[1],
        heading: computeBearingDeg({ lat: prev[0], lon: prev[1] }, { lat: last[0], lon: last[1] }),
      },
      traveled: coords,
      remaining: [[last[0], last[1]]],
    };
  }

  const segLengths = [];
  let total = 0;
  for (let i = 1; i < coords.length; i++) {
    const d = haversineKm(
      { lat: coords[i - 1][0], lon: coords[i - 1][1] },
      { lat: coords[i][0], lon: coords[i][1] }
    );
    segLengths.push(d);
    total += d;
  }
  if (total <= 0) {
    return {
      pos: { lat: coords[0][0], lon: coords[0][1], heading: 0 },
      traveled: [[coords[0][0], coords[0][1]]],
      remaining: coords,
    };
  }

  const targetDist = progress * total;
  let accum = 0;
  for (let i = 0; i < segLengths.length; i++) {
    const segLen = segLengths[i];
    if (accum + segLen >= targetDist || i === segLengths.length - 1) {
      const u = segLen > 0 ? Math.min(1, Math.max(0, (targetDist - accum) / segLen)) : 0;
      const a = coords[i];
      const b = coords[i + 1];
      const lat = a[0] + (b[0] - a[0]) * u;
      const lon = a[1] + (b[1] - a[1]) * u;
      const heading = computeBearingDeg({ lat: a[0], lon: a[1] }, { lat: b[0], lon: b[1] });
      return {
        pos: { lat, lon, heading },
        traveled: [...coords.slice(0, i + 1), [lat, lon]],
        remaining: [[lat, lon], ...coords.slice(i + 1)],
      };
    }
    accum += segLen;
  }
  return { pos: { lat: coords[0][0], lon: coords[0][1], heading: 0 }, traveled: [], remaining: coords };
}

/**
 * Fetch a real-road circular city route around `center` for live Uber-style vehicle patrol/simulation.
 */
export async function fetchNearbyRoadLoop(center) {
  const wp1 = { lat: center.lat + 0.0055, lon: center.lon + 0.0045 };
  const wp2 = { lat: center.lat + 0.0018, lon: center.lon - 0.0052 };

  const fallbackLoop = [
    [center.lat, center.lon],
    [center.lat + 0.004, center.lon + 0.001],
    [wp1.lat, wp1.lon],
    [wp2.lat, wp2.lon],
    [center.lat - 0.002, center.lon - 0.001],
    [center.lat, center.lon],
  ];

  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${center.lon},${center.lat};${wp1.lon},${wp1.lat};${wp2.lon},${wp2.lat};${center.lon},${center.lat}?overview=full&geometries=geojson`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('OSRM loop unavailable');
    const data = await res.json();
    const route = data?.routes?.[0];
    if (!route?.geometry?.coordinates?.length) throw new Error('Empty loop geometry');
    return {
      coords: route.geometry.coordinates.map(([lon, lat]) => [lat, lon]),
      distanceKm: route.distance / 1000,
      durationMin: route.duration / 60,
      isRoadRoute: true,
    };
  } catch (_) {
    let dist = 0;
    for (let i = 1; i < fallbackLoop.length; i++) {
      dist += haversineKm(
        { lat: fallbackLoop[i - 1][0], lon: fallbackLoop[i - 1][1] },
        { lat: fallbackLoop[i][0], lon: fallbackLoop[i][1] }
      );
    }
    return {
      coords: fallbackLoop,
      distanceKm: dist,
      durationMin: (dist / 35) * 60,
      isRoadRoute: false,
    };
  }
}
