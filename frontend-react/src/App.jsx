import { useState, useEffect, useCallback } from 'react';
import { useTelemetry } from './hooks/useTelemetry';
import { useDeviceLocation } from './hooks/useDeviceLocation';
import { DEFAULT_VEHICLE_ID } from './utils/constants';
import { fetchRoadRoute, splitRouteAtProgress } from './utils/routing';

import Sidebar from './components/layout/Sidebar';
import Header from './components/layout/Header';

import MetricStrip from './components/dashboard/MetricStrip';
import SubsystemStatus from './components/dashboard/SubsystemStatus';
import AIInsights from './components/dashboard/AIInsights';
import AlertsPanel from './components/dashboard/AlertsPanel';
import TelemetryChart from './components/dashboard/TelemetryChart';
import LocationMap from './components/dashboard/LocationMap';

import VehicleTwinView from './components/views/VehicleTwinView';
import AIInsightsView from './components/views/AIInsightsView';
import DiagnosticsView from './components/views/DiagnosticsView';
import MaintenanceView from './components/views/MaintenanceView';
import ReportsView from './components/views/ReportsView';
import AlertsView from './components/views/AlertsView';
import SettingsView from './components/views/SettingsView';
import AISimulationStudioView from './components/views/AISimulationStudioView';

import CadModal from './components/modals/CadModal';
import SimulationModal from './components/modals/SimulationModal';

export default function App() {
  const [vehicleId, setVehicleId] = useState(DEFAULT_VEHICLE_ID);
  const deviceLocation = useDeviceLocation(true);
  const {
    vehicles,
    twinState,
    telemetry,
    chartData,
    gpsTrail,
    isConnected,
    refreshState,
  } = useTelemetry(vehicleId);

  const [activeTab, setActiveTab] = useState('overview');
  const [cadModalOpen, setCadModalOpen] = useState(false);
  const [simulationModalOpen, setSimulationModalOpen] = useState(false);
  const [simulatedOverrides, setSimulatedOverrides] = useState({});
  const [mapExpanded, setMapExpanded] = useState(false);
  const [twinPaused, setTwinPaused] = useState(false);

  // Shared Trip Route & Navigation State (anchored to real user location)
  const [trip, setTrip] = useState({
    start: null,
    destination: null,
    routeCoords: [],
    traveledCoords: [],
    remainingCoords: [],
    distanceKm: 0,
    durationMin: 0,
    status: 'idle', // 'idle' | 'en_route' | 'arrived'
    progress: 0,
    currentPos: null,
  });

  // Seed default Trip Start from real user location (Laptop GPS)
  useEffect(() => {
    if (!trip.start && deviceLocation.coords?.lat != null && deviceLocation.coords?.lon != null) {
      setTrip((prev) =>
        prev.start
          ? prev
          : {
              ...prev,
              start: {
                lat: deviceLocation.coords.lat,
                lon: deviceLocation.coords.lon,
                label: 'My Location',
              },
            }
      );
    }
  }, [deviceLocation.coords, trip.start]);

  // Recompute road route whenever start & destination change
  const updateRoute = useCallback(async (startPoint, destPoint) => {
    setTrip((prev) => ({
      ...prev,
      start: startPoint,
      destination: destPoint,
      status: 'idle',
      progress: 0,
      traveledCoords: [],
      remainingCoords: [],
      currentPos: startPoint ? { lat: startPoint.lat, lon: startPoint.lon, heading: 0 } : null,
    }));
    if (!startPoint || !destPoint) return null;

    const route = await fetchRoadRoute(startPoint, destPoint);
    const split = splitRouteAtProgress(route.coords, 0);
    setTrip((prev) => ({
      ...prev,
      routeCoords: route.coords,
      traveledCoords: split.traveled,
      remainingCoords: split.remaining,
      distanceKm: route.distanceKm,
      durationMin: route.durationMin,
      currentPos: split.pos,
    }));
    return route;
  }, []);

  const handleStartTrip = useCallback(
    async (customStart, customDest) => {
      const startPt =
        customStart ||
        trip.start ||
        (deviceLocation.coords
          ? { lat: deviceLocation.coords.lat, lon: deviceLocation.coords.lon, label: 'My Location' }
          : null);
      const destPt = customDest || trip.destination;
      if (!startPt || !destPt) return;

      let coords = trip.routeCoords;
      if (!coords.length || customStart || customDest) {
        const res = await updateRoute(startPt, destPt);
        coords = res?.coords || [];
      }

      const split = splitRouteAtProgress(coords, 0);
      setTrip((prev) => ({
        ...prev,
        start: startPt,
        destination: destPt,
        routeCoords: coords,
        traveledCoords: split.traveled,
        remainingCoords: split.remaining,
        status: 'en_route',
        progress: 0,
        currentPos: split.pos,
      }));

      setActiveTab('overview');
    },
    [trip.start, trip.destination, trip.routeCoords, deviceLocation.coords, updateRoute]
  );

  const handleStopTrip = useCallback(() => {
    setTrip((prev) => ({ ...prev, status: 'idle', progress: 0 }));
  }, []);

  // Animate along selected route only when user explicitly starts a trip
  useEffect(() => {
    if (trip.status !== 'en_route' || trip.routeCoords.length < 2) return undefined;

    const timer = setInterval(() => {
      setTrip((prev) => {
        if (prev.status !== 'en_route') return prev;
        const speedKmh = Math.max(telemetry?.speed || 0, 38);
        const dtSec = 0.2;
        const stepKm = ((speedKmh / 3.6) * dtSec) / 1000;
        const totalKm = Math.max(0.15, prev.distanceKm || 1);
        const nextProgress = Math.min(1, prev.progress + stepKm / totalKm);
        const split = splitRouteAtProgress(prev.routeCoords, nextProgress);
        return {
          ...prev,
          progress: nextProgress,
          currentPos: split.pos ? { ...split.pos, timestamp: Date.now() } : prev.currentPos,
          traveledCoords: split.traveled,
          remainingCoords: split.remaining,
          status: nextProgress >= 1 ? 'arrived' : 'en_route',
        };
      });
    }, 200);

    return () => clearInterval(timer);
  }, [trip.status, trip.routeCoords.length, telemetry?.speed]);

  const syncedGeo =
    trip.status === 'en_route' && trip.currentPos
      ? trip.currentPos
      : deviceLocation.coords;

  const activeTelemetry = {
    ...telemetry,
    ...simulatedOverrides,
    ...(twinPaused ? { speed: 0 } : {}),
    ...(syncedGeo
      ? {
          gps_latitude: syncedGeo.lat,
          gps_longitude: syncedGeo.lon,
        }
      : {}),
    ...(trip.status === 'en_route' && !twinPaused
      ? { speed: Math.max(telemetry?.speed || 0, 38) }
      : {}),
  };

  const handleApplySimulation = (overrides) => {
    if (overrides === null) {
      setSimulatedOverrides({});
      return;
    }
    setSimulatedOverrides((prev) => ({ ...prev, ...overrides }));
  };

  return (
    <div className="h-screen flex overflow-hidden bg-[var(--color-bg-main)]">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={(tab) => setActiveTab(tab)}
        onOpenSimulation={() => setSimulationModalOpen(true)}
      />

      <div className="flex-1 flex flex-col overflow-hidden">
        <Header
          isConnected={isConnected}
          vehicles={vehicles}
          vehicleId={vehicleId}
          onSelectVehicle={setVehicleId}
          twinState={twinState}
          onOpenSimulation={() => setSimulationModalOpen(true)}
          onNavigateTab={setActiveTab}
        />

        <main className="flex-1 overflow-y-auto p-5 flex flex-col gap-4 min-w-0">
          {activeTab === 'overview' && (
            <div className="flex flex-col gap-4 fade-in">
              <MetricStrip telemetry={activeTelemetry} twinState={twinState} />

              <div className="grid grid-cols-[1.25fr_1fr] gap-4">
                <TelemetryChart chartData={chartData} />
                <LocationMap
                  telemetry={activeTelemetry}
                  gpsTrail={gpsTrail}
                  deviceLocation={deviceLocation}
                  expanded={mapExpanded}
                  onToggleExpand={() => setMapExpanded((v) => !v)}
                  trip={trip}
                  onUpdateRoute={updateRoute}
                  onStartTrip={() => handleStartTrip()}
                  onStopTrip={handleStopTrip}
                />
              </div>

              <div className="grid grid-cols-3 gap-4">
                <SubsystemStatus twinState={twinState} telemetry={activeTelemetry} />
                <AIInsights telemetry={activeTelemetry} twinState={twinState} />
                <AlertsPanel twinState={twinState} />
              </div>
            </div>
          )}

          {activeTab === 'twin' && (
            <VehicleTwinView
              telemetry={activeTelemetry}
              twinState={twinState}
              deviceLocation={deviceLocation}
              trip={trip}
              paused={twinPaused}
              onTogglePause={() => setTwinPaused((p) => !p)}
              onUpdateRoute={updateRoute}
              onStartTrip={handleStartTrip}
              onOpenCadModal={() => setCadModalOpen(true)}
              onOpenSimulation={() => setSimulationModalOpen(true)}
            />
          )}

          {activeTab === 'ai' && (
            <AIInsightsView telemetry={activeTelemetry} twinState={twinState} />
          )}

          {activeTab === 'diagnostics' && (
            <DiagnosticsView vehicleId={vehicleId} twinState={twinState} />
          )}

          {activeTab === 'simulation' && (
            <AISimulationStudioView vehicleId={vehicleId} telemetry={activeTelemetry} />
          )}

          {activeTab === 'maintenance' && (
            <MaintenanceView
              vehicleId={vehicleId}
              twinState={twinState}
              telemetry={activeTelemetry}
            />
          )}

          {activeTab === 'reports' && (
            <ReportsView
              vehicleId={vehicleId}
              twinState={twinState}
              telemetry={activeTelemetry}
            />
          )}

          {activeTab === 'alerts' && (
            <AlertsView twinState={twinState} />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              vehicleId={vehicleId}
              vehicles={vehicles}
              twinState={twinState}
              onSelectVehicle={setVehicleId}
              onRefreshState={refreshState}
            />
          )}
        </main>
      </div>

      <CadModal isOpen={cadModalOpen} onClose={() => setCadModalOpen(false)} />
      <SimulationModal
        isOpen={simulationModalOpen}
        onClose={() => setSimulationModalOpen(false)}
        vehicleId={vehicleId}
        telemetry={activeTelemetry}
        onApplySimulation={handleApplySimulation}
      />
    </div>
  );
}
