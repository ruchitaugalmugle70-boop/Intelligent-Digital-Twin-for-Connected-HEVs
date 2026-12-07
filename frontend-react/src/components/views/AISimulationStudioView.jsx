import { useState, useRef, useMemo, useEffect } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  Truck,
  Cpu,
  Disc,
  Mountain,
  TrendingUp,
  AlertTriangle,
  FlaskConical,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import { Line } from 'react-chartjs-2';

import PhysicsSimulationCanvas from '../three/PhysicsSimulationCanvas';
import {
  COLLISION_ANGLES,
  SENSOR_FAILURE_MODES,
  ROAD_SURFACES,
  computeCollisionPhysics,
  stepSensorFailurePhysics,
  computeBrakingPhysics,
  computeSlopeClimbPhysics,
} from '../../utils/physicsSim';
import { twinApi } from '../../utils/api';

const MODES = [
  { id: 'collision', label: 'Truck vs. Scooter Accident', icon: Truck },
  { id: 'sensor', label: 'Sensor Failure Reaction', icon: Cpu },
  { id: 'braking', label: 'Friction & Braking Physics', icon: Disc },
  { id: 'slope', label: 'Slope & Payload Climb', icon: Mountain },
  { id: 'forecast', label: 'AI Aging Forecast', icon: TrendingUp },
];

export default function AISimulationStudioView({ vehicleId = 1, telemetry = {} }) {
  const [mode, setMode] = useState('collision');
  const [isPlaying, setIsPlaying] = useState(true);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [cameraPreset, setCameraPreset] = useState('cinematic');
  const [cameraNonce, setCameraNonce] = useState(0);
  const [focusedCoords, setFocusedCoords] = useState(null);
  const [expanded, setExpanded] = useState(false);
  const [simTime, setSimTime] = useState(0);
  const simTimeRef = useRef(0);
  const viewportRef = useRef(null);

  const toggleFullScreen = async () => {
    const next = !expanded;
    setExpanded(next);
    try {
      if (next) {
        await viewportRef.current?.requestFullscreen?.();
      } else if (document.fullscreenElement) {
        await document.exitFullscreen?.();
      }
    } catch (_) {
      // Fallback gracefully to full-viewport CSS overlay if browser fullscreen API is restricted
    }
  };

  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) {
        setExpanded((prev) => (prev ? false : prev));
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && expanded) {
        setExpanded(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [expanded]);

  // ── Collision Params ──
  const [angleKey, setAngleKey] = useState('back');
  const [scooterSpeed, setScooterSpeed] = useState(35);
  const [truckSpeed, setTruckSpeed] = useState(65);
  const [truckMass, setTruckMass] = useState(4500);
  const [restitution, setRestitution] = useState(0.35);

  // ── Sensor Failure Params ──
  const [sensorId, setSensorId] = useState('brake_pressure');
  const [faultInjected, setFaultInjected] = useState(true);
  const [brakeApplied, setBrakeApplied] = useState(false);
  const [sensorInitSpeed, setSensorInitSpeed] = useState(55);
  const [sensorHistory, setSensorHistory] = useState([]);

  // ── Braking Params ──
  const [surfaceType, setSurfaceType] = useState('wet');
  const [brakingSpeed, setBrakingSpeed] = useState(60);
  const [regenEnabled, setRegenEnabled] = useState(true);

  // ── Slope Params ──
  const [gradePct, setGradePct] = useState(14);
  const [payloadKg, setPayloadKg] = useState(80);
  const [slopeSpeed, setSlopeSpeed] = useState(35);

  // ── Backend Forecast Params ──
  const [forecastSub, setForecastSub] = useState('battery');
  const [forecastHorizon, setForecastHorizon] = useState(500);
  const [forecastData, setForecastData] = useState([]);
  const [forecastError, setForecastError] = useState(null);

  const resetSim = (autoPlay = true) => {
    simTimeRef.current = 0;
    setSimTime(0);
    setSensorHistory([]);
    setIsPlaying(autoPlay);
  };

  const handleModeSwitch = (nextMode) => {
    setMode(nextMode);
    simTimeRef.current = 0;
    setSimTime(0);
    setSensorHistory([]);
    setIsPlaying(true);
  };

  // Compute Collision Result
  const collisionResult = useMemo(() => {
    return computeCollisionPhysics({
      scenarioKey: angleKey,
      scooterMassKg: 115,
      scooterSpeedKmh: scooterSpeed,
      truckMassKg: truckMass,
      truckSpeedKmh: truckSpeed,
      restitution,
    });
  }, [angleKey, scooterSpeed, truckSpeed, truckMass, restitution]);

  // Compute Sensor Failure Step
  const sensorState = useMemo(
    () =>
      stepSensorFailurePhysics({
        sensorId,
        faultInjected,
        initialSpeedKmh: sensorInitSpeed,
        elapsedSec: simTime,
        brakeApplied,
      }),
    [sensorId, faultInjected, sensorInitSpeed, simTime, brakeApplied]
  );
  const sensorFaultMeta = SENSOR_FAILURE_MODES[sensorId];

  // Compute Braking Result
  const brakingResult = useMemo(() => {
    const res = computeBrakingPhysics({
      speedKmh: brakingSpeed,
      totalMassKg: 185,
      surfaceType,
      regenEnabled,
    });
    return { ...res, initialSpeedKmh: brakingSpeed, surfaceType };
  }, [brakingSpeed, surfaceType, regenEnabled]);

  // Compute Slope Result
  const slopeResult = useMemo(
    () =>
      computeSlopeClimbPhysics({
        speedKmh: slopeSpeed,
        gradePct,
        scooterMassKg: 115,
        payloadKg,
      }),
    [slopeSpeed, gradePct, payloadKg]
  );

  // Sample sensor divergence chart while in Sensor Failure mode
  const lastSampledRef = useRef(-1);
  const handleTick = (t) => {
    // Throttle React state updates to ~12 Hz for smooth HUD without excess renders
    if (Math.abs(t - lastSampledRef.current) >= 0.08) {
      lastSampledRef.current = t;
      setSimTime(t);
      if (mode === 'sensor') {
        const snap = stepSensorFailurePhysics({
          sensorId,
          faultInjected,
          initialSpeedKmh: sensorInitSpeed,
          elapsedSec: t,
          brakeApplied,
        });
        setSensorHistory((prev) =>
          [
            ...prev,
            {
              t: t.toFixed(1),
              actual: Number(snap.readings.actual.toFixed(1)),
              reported: Number(snap.readings.reported.toFixed(1)),
              speed: Number(snap.speedKmh.toFixed(1)),
            },
          ].slice(-30)
        );
      }
    }
  };

  // Load backend forecast when Forecast tab is selected
  useEffect(() => {
    if (mode !== 'forecast') return;
    setForecastError(null);
    twinApi
      .runSimulation('degradation', {
        vehicle_id: vehicleId,
        subsystem: forecastSub,
        horizon_hours: forecastHorizon,
      })
      .then((res) => setForecastData(res.data_points || []))
      .catch((err) => setForecastError(err.message));
  }, [mode, vehicleId, forecastSub, forecastHorizon]);

  const sensorChartConfig = {
    labels: sensorHistory.map((p) => `${p.t}s`),
    datasets: [
      {
        label: `Actual Physical (${sensorState.readings.unit})`,
        data: sensorHistory.map((p) => p.actual),
        borderColor: '#059669',
        backgroundColor: 'rgba(5, 150, 105, 0.1)',
        borderWidth: 2,
        tension: 0.3,
      },
      {
        label: `Sensor Reading (${sensorState.readings.unit})`,
        data: sensorHistory.map((p) => p.reported),
        borderColor: '#DC2626',
        borderDash: [5, 4],
        borderWidth: 2,
        tension: 0.2,
      },
      {
        label: 'Scooter Speed (km/h)',
        data: sensorHistory.map((p) => p.speed),
        borderColor: '#4F46E5',
        borderWidth: 2,
        tension: 0.3,
      },
    ],
  };

  const forecastChartConfig = {
    labels: forecastData.map((p) => `${Math.round(p.hour)}h`),
    datasets: [
      {
        label: `${forecastSub.toUpperCase()} Projected Health (%)`,
        data: forecastData.map((p) => Number((p.health_score * 100).toFixed(1))),
        borderColor: '#4F46E5',
        backgroundColor: 'rgba(79, 70, 229, 0.1)',
        fill: true,
        tension: 0.35,
        borderWidth: 2,
      },
    ],
  };

  const isPostImpact = mode === 'collision' && simTime >= 2.0;

  return (
    <div className={`flex flex-col gap-4 ${expanded ? '' : 'fade-in'}`}>
      {/* Studio Header */}
      <div className="card-glass p-4 flex flex-wrap justify-between items-center gap-3 bg-gradient-to-r from-white via-indigo-50/40 to-white">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm">
            <FlaskConical className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-[var(--color-text-primary)]">
              AI Simulation Studio — Physics & Fault Lab
            </h2>
            <p className="text-xs text-[var(--color-text-muted)]">
              Simulate truck–scooter impacts, sensor failures, braking friction, slope loads, and subsystem aging
            </p>
          </div>
        </div>

        {/* Playback & Camera Controls */}
        {mode !== 'forecast' && (
          <div className="flex items-center gap-2">
            <button
              onClick={() => setIsPlaying(!isPlaying)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--color-primary)] text-white text-xs font-bold cursor-pointer border-none"
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {isPlaying ? 'Pause' : 'Play'}
            </button>
            <button
              onClick={() => resetSim(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[var(--color-border)] text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Replay
            </button>
            <div className="flex items-center bg-slate-100 rounded-lg p-0.5 text-[11px] font-semibold">
              {[0.25, 0.5, 1].map((rate) => (
                <button
                  key={rate}
                  onClick={() => setPlaybackRate(rate)}
                  className={`px-2 py-1 rounded-md cursor-pointer border-none ${
                    playbackRate === rate ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600 bg-transparent'
                  }`}
                >
                  {rate}x
                </button>
              ))}
            </div>
            <div className="flex items-center bg-slate-100 rounded-lg p-0.5 text-[11px] font-semibold">
              {[
                { key: 'cinematic', label: '3/4' },
                { key: 'side', label: 'Side' },
                { key: 'top', label: 'Top' },
              ].map((cam) => (
                <button
                  key={cam.key}
                  onClick={() => {
                    setCameraPreset(cam.key);
                    setCameraNonce((n) => n + 1);
                    setFocusedCoords(null);
                  }}
                  className={`px-2.5 py-1 rounded-md cursor-pointer border-none ${
                    cameraPreset === cam.key && !focusedCoords
                      ? 'bg-white text-indigo-700 shadow-sm'
                      : 'text-slate-600 bg-transparent'
                  }`}
                >
                  {cam.label}
                </button>
              ))}
            </div>
            <button
              onClick={toggleFullScreen}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[var(--color-border)] text-xs font-semibold text-slate-700 hover:text-indigo-600 hover:border-indigo-300 cursor-pointer"
              title={expanded ? 'Exit Full Screen' : 'Acquire Full Screen'}
            >
              {expanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              <span>{expanded ? 'Minimize' : 'Full Screen'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Mode Switcher Tabs */}
      <div className="flex flex-wrap gap-2">
        {MODES.map((m) => {
          const Icon = m.icon;
          const active = mode === m.id;
          return (
            <button
              key={m.id}
              onClick={() => handleModeSwitch(m.id)}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                active
                  ? 'bg-[var(--color-primary)] text-white border-[var(--color-primary)] shadow-sm'
                  : 'bg-white text-slate-600 border-[var(--color-border)] hover:bg-slate-50'
              }`}
            >
              <Icon className="w-4 h-4" />
              {m.label}
            </button>
          );
        })}
      </div>

      {/* Main Workspace */}
      {mode === 'forecast' ? (
        <div className="card-glass p-5 flex flex-col gap-4">
          <div className="flex justify-between items-center">
            <div className="flex items-center gap-2">
              {['battery', 'motor', 'controller', 'braking'].map((s) => (
                <button
                  key={s}
                  onClick={() => setForecastSub(s)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize cursor-pointer border-none ${
                    forecastSub === s ? 'bg-[var(--color-primary)] text-white' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-3 text-xs font-mono">
              <span>Horizon: {forecastHorizon}h</span>
              <input
                type="range"
                min="100"
                max="2000"
                step="100"
                value={forecastHorizon}
                onChange={(e) => setForecastHorizon(Number(e.target.value))}
                className="accent-indigo-600"
              />
            </div>
          </div>
          {forecastError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
              {forecastError}
            </div>
          )}
          <div style={{ height: 320 }}>
            <Line
              data={forecastChartConfig}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                scales: { y: { min: 0, max: 100 } },
              }}
            />
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-[1.45fr_1fr] gap-4">
          {/* Left: 3D Physics Viewport + Live Telemetry Strip */}
          <div className="flex flex-col gap-4">
            <div
              ref={viewportRef}
              className={
                expanded
                  ? 'fixed inset-0 w-screen h-screen z-[9999] bg-slate-950 overflow-hidden'
                  : 'card-glass overflow-hidden relative'
              }
              style={expanded ? undefined : { height: 420 }}
            >
              <PhysicsSimulationCanvas
                mode={mode}
                isPlaying={isPlaying}
                playbackRate={playbackRate}
                simTime={simTime}
                simTimeRef={simTimeRef}
                onTick={handleTick}
                collisionResult={collisionResult}
                sensorState={sensorState}
                sensorFaultMeta={sensorFaultMeta}
                faultInjected={faultInjected}
                brakingResult={brakingResult}
                slopeParams={{ speedKmh: slopeSpeed, gradeDeg: slopeResult.gradeDeg, payloadKg, steadyMotorTempC: slopeResult.steadyMotorTempC }}
                cameraPreset={cameraPreset}
                cameraNonce={cameraNonce}
                onSceneFocus={(pt) => setFocusedCoords(pt)}
              />

              {/* Top-left Live Phase Pill */}
              <div className="absolute top-3 left-3 z-10 flex items-center gap-2 bg-white/90 backdrop-blur-md border border-[var(--color-border)] rounded-full px-3 py-1 text-[11px] font-mono font-bold text-slate-700 shadow-sm">
                <span>t = {simTime.toFixed(2)}s</span>
                <span>•</span>
                {mode === 'collision' ? (
                  <span className={isPostImpact ? 'text-red-600' : 'text-indigo-600'}>
                    {isPostImpact ? 'POST-IMPACT SLIDE' : 'APPROACH'}
                  </span>
                ) : mode === 'sensor' ? (
                  <span className={faultInjected ? 'text-amber-600' : 'text-emerald-600'}>
                    {faultInjected ? `FAULT: ${sensorFaultMeta.dtc}` : 'NOMINAL'}
                  </span>
                ) : mode === 'braking' ? (
                  <span className="text-blue-600">{brakingResult.surface.label}</span>
                ) : (
                  <span className="text-amber-700">{gradePct}% GRADE • {payloadKg} kg PAYLOAD</span>
                )}
              </div>

              {/* Top-right Viewport Controls (Play/Pause, Replay, Speed, Maximize/Minimize) */}
              <div className="absolute top-3 right-3 z-10 flex items-center gap-1.5">
                {expanded && (
                  <>
                    <button
                      onClick={() => setIsPlaying(!isPlaying)}
                      className="flex items-center gap-1 bg-indigo-600 text-white rounded-lg px-2.5 py-1.5 text-[11px] font-bold border-none cursor-pointer shadow-sm"
                    >
                      {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      {isPlaying ? 'Pause' : 'Play'}
                    </button>
                    <button
                      onClick={() => resetSim(true)}
                      className="flex items-center gap-1 bg-white/95 backdrop-blur-md border border-[var(--color-border)] rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:text-indigo-600 cursor-pointer shadow-sm"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Replay
                    </button>
                    <div className="flex items-center bg-white/95 backdrop-blur-md border border-[var(--color-border)] rounded-lg p-0.5 text-[10px] font-semibold shadow-sm">
                      {[
                        { key: 'cinematic', label: '3/4' },
                        { key: 'side', label: 'Side' },
                        { key: 'top', label: 'Top' },
                      ].map((cam) => (
                        <button
                          key={cam.key}
                          onClick={() => {
                            setCameraPreset(cam.key);
                            setCameraNonce((n) => n + 1);
                            setFocusedCoords(null);
                          }}
                          className={`px-2 py-1 rounded cursor-pointer border-none ${
                            cameraPreset === cam.key && !focusedCoords
                              ? 'bg-indigo-600 text-white'
                              : 'text-slate-600 bg-transparent'
                          }`}
                        >
                          {cam.label}
                        </button>
                      ))}
                    </div>
                  </>
                )}
                <button
                  onClick={toggleFullScreen}
                  className="flex items-center gap-1 bg-white/95 backdrop-blur-md border border-[var(--color-border)] rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:text-indigo-600 hover:border-indigo-300 cursor-pointer shadow-sm"
                  title={expanded ? 'Exit Full Screen (Esc)' : 'Acquire Full Screen'}
                >
                  {expanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                  <span>{expanded ? 'Exit Full Screen' : 'Full Screen'}</span>
                </button>
              </div>

              {/* Bottom-left Click-to-Redirect Focus Hint / Reset Pill */}
              <div className="absolute bottom-3 left-3 z-10 flex items-center gap-2 bg-white/90 backdrop-blur-md border border-[var(--color-border)] rounded-full px-3 py-1 text-[10px] font-semibold text-slate-700 shadow-sm">
                {focusedCoords ? (
                  <>
                    <span className="font-mono text-sky-700">
                      Focus: ({focusedCoords[0].toFixed(1)}, {focusedCoords[2].toFixed(1)}m)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setCameraNonce((n) => n + 1);
                        setFocusedCoords(null);
                      }}
                      className="px-2 py-0.5 rounded-full bg-indigo-600 text-white border-none cursor-pointer text-[10px] font-bold"
                    >
                      Reset View
                    </button>
                  </>
                ) : (
                  <span>Click anywhere on road, scooter, or truck to redirect view</span>
                )}
              </div>
            </div>

            {/* Bottom Live Chart (Sensor Divergence or Physics Readouts) */}
            {mode === 'sensor' && (
              <div className="card-glass p-4">
                <div className="flex justify-between items-center mb-2">
                  <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                    Live Sensor Reading vs. Physical Truth
                  </h3>
                  <span className="text-[10px] font-mono text-slate-500">
                    Live telemetry baseline: {(telemetry.speed ?? 0).toFixed(0)} km/h
                  </span>
                </div>
                <div style={{ height: 180 }}>
                  <Line
                    data={sensorChartConfig}
                    options={{ responsive: true, maintainAspectRatio: false }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Right: Physics Controls, Equations & AI Impact Panel */}
          <div className="card-glass p-4 flex flex-col gap-4 overflow-y-auto" style={{ maxHeight: 640 }}>
            {/* ── PANEL 1: TRUCK–SCOOTER COLLISION ── */}
            {mode === 'collision' && (
              <>
                {/* 4-Direction Collision Geometry */}
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                    Truck Approach Direction
                  </h3>
                  <div className="grid grid-cols-2 gap-1.5">
                    {Object.entries(COLLISION_ANGLES).map(([key, cfg]) => (
                      <button
                        key={key}
                        onClick={() => {
                          setAngleKey(key);
                          resetSim(true);
                        }}
                        className={`p-2.5 rounded-lg border text-left text-[11px] cursor-pointer ${
                          angleKey === key
                            ? 'border-indigo-600 bg-indigo-50 text-indigo-900 font-bold'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <div>{cfg.label}</div>
                      </button>
                    ))}
                  </div>
                  <p className="text-[10px] text-slate-500 mt-1.5">
                    {COLLISION_ANGLES[angleKey]?.description}
                  </p>
                </div>

                {/* Physics Sliders */}
                <div className="flex flex-col gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs">
                  <div>
                    <div className="flex justify-between font-semibold mb-1">
                      <span>Truck Speed</span>
                      <span className="font-mono text-red-600">{truckSpeed} km/h</span>
                    </div>
                    <input type="range" min="15" max="90" value={truckSpeed} onChange={(e) => { setTruckSpeed(Number(e.target.value)); resetSim(true); }} className="w-full accent-red-600" />
                  </div>
                  <div>
                    <div className="flex justify-between font-semibold mb-1">
                      <span>Scooter Speed</span>
                      <span className="font-mono text-indigo-600">{scooterSpeed} km/h</span>
                    </div>
                    <input type="range" min="0" max="80" value={scooterSpeed} onChange={(e) => { setScooterSpeed(Number(e.target.value)); resetSim(true); }} className="w-full accent-indigo-600" />
                  </div>
                  <div>
                    <div className="flex justify-between font-semibold mb-1">
                      <span>Truck Mass</span>
                      <span className="font-mono text-slate-700">{truckMass} kg</span>
                    </div>
                    <input type="range" min="2000" max="12000" step="500" value={truckMass} onChange={(e) => { setTruckMass(Number(e.target.value)); resetSim(true); }} className="w-full accent-slate-700" />
                  </div>
                  <div>
                    <div className="flex justify-between font-semibold mb-1">
                      <span>Restitution (e)</span>
                      <span className="font-mono text-slate-700">{restitution.toFixed(2)}</span>
                    </div>
                    <input type="range" min="0.05" max="0.85" step="0.05" value={restitution} onChange={(e) => { setRestitution(Number(e.target.value)); resetSim(true); }} className="w-full accent-slate-700" />
                  </div>
                </div>

                {/* Calculated Physics Readouts */}
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="p-2.5 rounded-lg bg-red-50 border border-red-200">
                    <div className="text-[10px] text-red-700 font-bold uppercase">Peak Impact Force</div>
                    <div className="text-base font-extrabold font-mono text-red-800">{collisionResult.peakGForce.toFixed(1)} g</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200">
                    <div className="text-[10px] text-amber-700 font-bold uppercase">Energy Dissipated</div>
                    <div className="text-base font-extrabold font-mono text-amber-800">{collisionResult.deltaKEKj.toFixed(1)} kJ</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                    <div className="text-[10px] text-slate-500 font-bold uppercase">Impulse J</div>
                    <div className="text-sm font-bold font-mono text-slate-800">{Math.round(collisionResult.impulseNs)} N·s</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                    <div className="text-[10px] text-slate-500 font-bold uppercase">Post-Impact Slide</div>
                    <div className="text-sm font-bold font-mono text-slate-800">
                      {collisionResult.slideDistanceM.toFixed(1)} m ({collisionResult.scooterPostSpeedKmh.toFixed(0)} km/h)
                    </div>
                  </div>
                </div>

                {/* Post-Accident Reactions for BOTH Truck & Scooter */}
                <div className="p-3 rounded-xl border border-red-200 bg-red-50/70 flex flex-col gap-1 text-[11px]">
                  <div className="font-bold text-red-950">Scooter Throw & Damage Summary</div>
                  <div className="text-red-900">
                    Struck Zone: <strong className="uppercase">{collisionResult.scenarioConfig.damagedZone}</strong> • Thrown {collisionResult.clampedSlideM.toFixed(1)} m (apex {collisionResult.throwApexHeightM.toFixed(1)} m){collisionResult.hitBarrier ? ' • Deflected off concrete jersey barrier' : ''}
                  </div>
                  <div className="font-mono text-red-950 font-semibold">
                    Landing Pos: X={collisionResult.scooterLandingX.toFixed(1)}m, Z={collisionResult.scooterLandingZ.toFixed(1)}m
                  </div>
                </div>

                <div className="p-3 rounded-xl border border-amber-200 bg-amber-50/70 flex flex-col gap-1.5 text-[11px]">
                  <div className="font-bold text-amber-950">Truck Post-Accident Reaction (Same Road)</div>
                  <div className="text-amber-900">
                    Emergency ABS Braking ({collisionResult.truckBrakeDecelG.toFixed(2)}g) • Evasive lane steer to {collisionResult.truckTargetLaneX < 0 ? 'left lane' : 'right lane'} • Hazard blinkers & brake lights active
                  </div>
                  <div className="font-mono text-amber-950 font-semibold">
                    Truck Stop Distance: {collisionResult.truckStopDistM.toFixed(1)} m ({collisionResult.truckStopDurSec.toFixed(1)} s)
                  </div>
                </div>

                {/* Subsystem Post-Crash Integrity & DTCs */}
                <div className="p-3 rounded-xl border border-slate-200 bg-white flex flex-col gap-2">
                  <div className="flex justify-between items-center text-xs font-bold">
                    <span>AI Post-Collision Subsystem Health</span>
                    <span className="px-2 py-0.5 rounded bg-red-100 text-red-700 text-[10px]">
                      {collisionResult.riskLevel} Risk
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-2 text-center font-mono text-[11px]">
                    {Object.entries(collisionResult.subsystemHealth).map(([sub, val]) => (
                      <div key={sub} className="p-2 rounded bg-slate-50 border border-slate-100">
                        <div className="text-[9px] uppercase text-slate-500">{sub}</div>
                        <div className={`font-bold ${val < 50 ? 'text-red-600' : 'text-amber-600'}`}>{val}%</div>
                      </div>
                    ))}
                  </div>
                  {collisionResult.dtcs.map((d) => (
                    <div key={d.code} className="flex items-center gap-2 text-[11px] text-red-700 bg-red-50 px-2.5 py-1.5 rounded">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span className="font-mono font-bold">{d.code}</span>
                      <span>{d.desc}</span>
                    </div>
                  ))}
                </div>
              </>
            )}

            {/* ── PANEL 2: SENSOR FAILURE INJECTION ── */}
            {mode === 'sensor' && (
              <>
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                    Select Sensor to Fail
                  </h3>
                  <div className="flex flex-col gap-1.5">
                    {Object.values(SENSOR_FAILURE_MODES).map((s) => (
                      <button
                        key={s.id}
                        onClick={() => {
                          setSensorId(s.id);
                          resetSim(true);
                        }}
                        className={`p-2.5 rounded-lg border text-left text-xs cursor-pointer ${
                          sensorId === s.id
                            ? 'border-amber-500 bg-amber-50 text-amber-950 font-bold'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex justify-between">
                          <span>{s.label}</span>
                          <span className="font-mono text-[10px] text-amber-700">{s.dtc}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex gap-2">
                  <button
                    onClick={() => {
                      setFaultInjected(!faultInjected);
                      resetSim(true);
                    }}
                    className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold cursor-pointer border-none ${
                      faultInjected ? 'bg-red-600 text-white' : 'bg-emerald-600 text-white'
                    }`}
                  >
                    {faultInjected ? 'Fault Active (Click to Restore)' : 'Inject Sensor Failure'}
                  </button>
                  <button
                    onClick={() => {
                      setBrakeApplied(!brakeApplied);
                      resetSim(true);
                    }}
                    className={`py-2 px-3 rounded-lg text-xs font-bold cursor-pointer border ${
                      brakeApplied ? 'bg-amber-100 border-amber-400 text-amber-900' : 'bg-white border-slate-200 text-slate-700'
                    }`}
                  >
                    {brakeApplied ? 'Braking ON' : 'Test Brake'}
                  </button>
                </div>

                <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs">
                  <div className="flex justify-between font-semibold mb-1">
                    <span>Initial Ride Speed</span>
                    <span className="font-mono text-indigo-600">{sensorInitSpeed} km/h</span>
                  </div>
                  <input type="range" min="20" max="85" value={sensorInitSpeed} onChange={(e) => { setSensorInitSpeed(Number(e.target.value)); resetSim(true); }} className="w-full accent-indigo-600" />
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="p-2.5 rounded-lg bg-red-50 border border-red-200">
                    <div className="text-[10px] text-red-700 font-bold uppercase">Faulty Sensor Output</div>
                    <div className="text-base font-extrabold font-mono text-red-800">
                      {faultInjected ? `${sensorState.readings.reported.toFixed(1)} ${sensorState.readings.unit}` : `${sensorState.readings.actual.toFixed(1)} ${sensorState.readings.unit}`}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200">
                    <div className="text-[10px] text-emerald-700 font-bold uppercase">Actual Physical Value</div>
                    <div className="text-base font-extrabold font-mono text-emerald-800">
                      {sensorState.readings.actual.toFixed(1)} {sensorState.readings.unit}
                    </div>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs flex flex-col gap-1.5">
                  <div className="font-bold text-amber-900">Physical Reaction ({sensorFaultMeta.module})</div>
                  <p className="text-[11px] text-amber-900 leading-relaxed">{sensorFaultMeta.physicsEffect}</p>
                  <div className="text-[11px] font-mono text-amber-800 pt-1 border-t border-amber-200">
                    Scooter Speed: {sensorState.speedKmh.toFixed(1)} km/h • Stop Dist: {sensorState.stoppingDistFaultM.toFixed(1)} m (Nominal {sensorState.stoppingDistNominalM.toFixed(1)} m)
                  </div>
                </div>
              </>
            )}

            {/* ── PANEL 3: BRAKING & FRICTION ── */}
            {mode === 'braking' && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  {Object.entries(ROAD_SURFACES).map(([k, s]) => (
                    <button
                      key={k}
                      onClick={() => { setSurfaceType(k); resetSim(true); }}
                      className={`p-2.5 rounded-lg border text-left text-xs cursor-pointer ${
                        surfaceType === k ? 'border-indigo-600 bg-indigo-50 font-bold text-indigo-900' : 'border-slate-200 bg-white text-slate-700'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
                <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs flex flex-col gap-3">
                  <div>
                    <div className="flex justify-between font-semibold mb-1">
                      <span>Initial Speed</span>
                      <span className="font-mono text-indigo-600">{brakingSpeed} km/h</span>
                    </div>
                    <input type="range" min="20" max="95" value={brakingSpeed} onChange={(e) => { setBrakingSpeed(Number(e.target.value)); resetSim(true); }} className="w-full accent-indigo-600" />
                  </div>
                  <label className="flex items-center justify-between font-semibold cursor-pointer">
                    <span>Regenerative Braking Blend</span>
                    <input type="checkbox" checked={regenEnabled} onChange={(e) => { setRegenEnabled(e.target.checked); resetSim(true); }} />
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="p-2.5 rounded-lg bg-indigo-50 border border-indigo-200">
                    <div className="text-[10px] text-indigo-700 font-bold uppercase">Total Stopping Dist</div>
                    <div className="text-base font-extrabold font-mono text-indigo-900">{brakingResult.totalStoppingDistM.toFixed(1)} m</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200">
                    <div className="text-[10px] text-emerald-700 font-bold uppercase">Regen Recovered</div>
                    <div className="text-base font-extrabold font-mono text-emerald-800">{brakingResult.regenRecoveredKj.toFixed(1)} kJ</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                    <div className="text-[10px] text-slate-500 font-bold uppercase">Deceleration</div>
                    <div className="text-sm font-bold font-mono">{brakingResult.decelG.toFixed(2)} g ({brakingResult.brakingTimeSec.toFixed(1)} s)</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200">
                    <div className="text-[10px] text-amber-700 font-bold uppercase">Traction Status</div>
                    <div className="text-sm font-bold text-amber-900">{brakingResult.skidRisk}</div>
                  </div>
                </div>
              </>
            )}

            {/* ── PANEL 4: SLOPE & PAYLOAD CLIMB ── */}
            {mode === 'slope' && (
              <>
                <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs flex flex-col gap-3">
                  <div>
                    <div className="flex justify-between font-semibold mb-1">
                      <span>Road Grade</span>
                      <span className="font-mono text-amber-700">{gradePct}% ({slopeResult.gradeDeg.toFixed(1)}°)</span>
                    </div>
                    <input type="range" min="0" max="30" value={gradePct} onChange={(e) => setGradePct(Number(e.target.value))} className="w-full accent-amber-600" />
                  </div>
                  <div>
                    <div className="flex justify-between font-semibold mb-1">
                      <span>Rider + Cargo Payload</span>
                      <span className="font-mono text-indigo-600">{payloadKg} kg</span>
                    </div>
                    <input type="range" min="40" max="160" value={payloadKg} onChange={(e) => setPayloadKg(Number(e.target.value))} className="w-full accent-indigo-600" />
                  </div>
                  <div>
                    <div className="flex justify-between font-semibold mb-1">
                      <span>Climb Speed</span>
                      <span className="font-mono text-slate-700">{slopeSpeed} km/h</span>
                    </div>
                    <input type="range" min="10" max="70" value={slopeSpeed} onChange={(e) => setSlopeSpeed(Number(e.target.value))} className="w-full accent-slate-700" />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="p-2.5 rounded-lg bg-indigo-50 border border-indigo-200">
                    <div className="text-[10px] text-indigo-700 font-bold uppercase">Required Power</div>
                    <div className="text-base font-extrabold font-mono text-indigo-900">{slopeResult.elecPowerKw.toFixed(2)} kW</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200">
                    <div className="text-[10px] text-amber-700 font-bold uppercase">Battery Current</div>
                    <div className="text-base font-extrabold font-mono text-amber-900">{slopeResult.batteryCurrentA.toFixed(1)} A</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                    <div className="text-[10px] text-slate-500 font-bold uppercase">Motor Torque</div>
                    <div className="text-sm font-bold font-mono">{slopeResult.motorTorqueNm.toFixed(1)} Nm</div>
                  </div>
                  <div className={`p-2.5 rounded-lg border ${slopeResult.overloadWarning ? 'bg-red-50 border-red-200' : 'bg-emerald-50 border-emerald-200'}`}>
                    <div className="text-[10px] font-bold uppercase text-slate-600">Steady Motor Temp</div>
                    <div className={`text-sm font-bold font-mono ${slopeResult.overloadWarning ? 'text-red-700' : 'text-emerald-700'}`}>
                      {slopeResult.steadyMotorTempC.toFixed(1)} °C
                    </div>
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-white border border-slate-200 text-[11px] font-mono text-slate-600">
                  Forces (N): Gravity {Math.round(slopeResult.fGravity)} N • Rolling {Math.round(slopeResult.fRolling)} N • Aero {Math.round(slopeResult.fAero)} N
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
