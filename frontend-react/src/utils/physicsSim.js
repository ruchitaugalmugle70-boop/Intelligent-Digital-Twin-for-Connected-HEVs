/**
 * Physics Simulation Engine for Elespa Digital Twin AI Simulation Studio
 * ---------------------------------------------------------------------
 * Implements same-road Truck vs. Scooter collision impulse/momentum and
 * post-accident vehicle reaction physics, sensor-failure fault injection,
 * road-friction braking distance, and grade climbing physics.
 */

const G = 9.81;

// Road lane X coordinates matching road_two_way_200m.glb (10m wide asphalt: x = -5.0 .. +5.0)
export const ROAD_BOUNDS = {
  minX: -4.4,
  maxX: 4.4,
  leftLaneX: -2.35,
  rightLaneX: 2.35,
};

export const COLLISION_ANGLES = {
  back: {
    label: 'Back (Rear-End)',
    angleDeg: 0,
    scooterLaneX: 2.35,
    approachAngleDeg: 0,
    truckPostLaneX: -2.35,
    damagedZone: 'rear',
    description: 'Truck approaches from behind in the right lane and strikes scooter rear',
  },
  front: {
    label: 'Front (Head-On)',
    angleDeg: 180,
    scooterLaneX: 2.35,
    approachAngleDeg: 180,
    truckPostLaneX: -2.35,
    damagedZone: 'front',
    description: 'Truck approaches from the front (opposing traffic) and collides head-on',
  },
  left: {
    label: 'Left Side Impact',
    angleDeg: 45,
    scooterLaneX: 2.35,
    approachAngleDeg: 45,
    truckPostLaneX: -2.35,
    damagedZone: 'left',
    description: 'Truck cuts in from the left lane at 45° and strikes scooter left flank',
  },
  right: {
    label: 'Right Side Impact',
    angleDeg: -45,
    scooterLaneX: -2.35,
    approachAngleDeg: -45,
    truckPostLaneX: 2.35,
    damagedZone: 'right',
    description: 'Truck merges from the right lane at 45° and strikes scooter right flank',
  },
};

function clampToRoad(x, vx) {
  if (x > ROAD_BOUNDS.maxX) {
    // Concrete jersey barrier deflection on right edge
    return { x: ROAD_BOUNDS.maxX - (x - ROAD_BOUNDS.maxX) * 0.35, hitBarrier: true, vx: -Math.abs(vx) * 0.3 };
  }
  if (x < ROAD_BOUNDS.minX) {
    return { x: ROAD_BOUNDS.minX + (ROAD_BOUNDS.minX - x) * 0.35, hitBarrier: false, vx: Math.abs(vx) * 0.3 };
  }
  return { x, hitBarrier: false, vx };
}

/**
 * Compute same-road rigid-body collision + post-accident reaction trajectories
 * for BOTH the scooter and the truck so both remain on the same highway road.
 */
export function computeCollisionPhysics({
  scenarioKey = 'back',
  scooterMassKg = 115,
  scooterSpeedKmh = 35,
  truckMassKg = 4500,
  truckSpeedKmh = 65,
  restitution = 0.35,
}) {
  const cfg = COLLISION_ANGLES[scenarioKey] || COLLISION_ANGLES.back;
  const vScooter0 = scooterSpeedKmh / 3.6;
  const vTruck0 = truckSpeedKmh / 3.6;

  // Scooter moves forward along -Z
  const vs = { x: 0, z: -vScooter0 };

  // Truck travel direction vector in road coordinates:
  // 0° (back): +Z -> -Z  => (0, -1)
  // 180° (front): -Z -> +Z => (0, +1)
  // +45° (left side): (-X, +Z) -> (+X, -Z) => (+sin45, -cos45)
  // -45° (right side): (+X, +Z) -> (-X, -Z) => (-sin45, -cos45)
  const rad = (cfg.approachAngleDeg * Math.PI) / 180;
  const dirTruck = {
    x: Math.sin(rad),
    z: -Math.cos(rad),
  };
  const vt = {
    x: dirTruck.x * vTruck0,
    z: dirTruck.z * vTruck0,
  };

  // Contact normal n from truck into scooter
  const n = { x: dirTruck.x, z: dirTruck.z };
  const relVelN = (vs.x - vt.x) * n.x + (vs.z - vt.z) * n.z;
  const closingSpeed = Math.max(2.0, -relVelN);

  const invMassSum = 1 / scooterMassKg + 1 / truckMassKg;
  const impulseNs = ((1 + restitution) * closingSpeed) / invMassSum;

  // Give slight lateral deflection on rear/front impacts so scooter is thrown clear onto road shoulder
  const lateralKick =
    cfg.approachAngleDeg === 0 ? 2.2 : cfg.approachAngleDeg === 180 ? 2.6 : 0;

  const vsAfter = {
    x: vs.x + (impulseNs / scooterMassKg) * n.x + lateralKick,
    z: vs.z + (impulseNs / scooterMassKg) * n.z,
  };
  const vtAfter = {
    x: vt.x - (impulseNs / truckMassKg) * n.x,
    z: vt.z - (impulseNs / truckMassKg) * n.z,
  };

  const scooterPostSpeedMs = Math.hypot(vsAfter.x, vsAfter.z);
  const truckPostSpeedMs = Math.hypot(vtAfter.x, vtAfter.z);

  const reducedMass = (scooterMassKg * truckMassKg) / (scooterMassKg + truckMassKg);
  const deltaKEJoules = 0.5 * reducedMass * closingSpeed * closingSpeed * (1 - restitution * restitution);

  const contactDurationSec = 0.14;
  const peakGForce = (impulseNs / scooterMassKg) / (contactDurationSec * G);

  const scooterSlideMu = 0.58;
  const truckBrakeMu = 0.72;

  const slideDistanceM = (scooterPostSpeedMs * scooterPostSpeedMs) / (2 * scooterSlideMu * G);
  const slideDurationSec = Math.max(1.1, scooterPostSpeedMs / (scooterSlideMu * G));

  const truckStopDistM = (truckPostSpeedMs * truckPostSpeedMs) / (2 * truckBrakeMu * G);
  const truckStopDurSec = Math.max(1.2, truckPostSpeedMs / (truckBrakeMu * G));

  const truckTargetLaneX = cfg.truckPostLaneX;

  // Deterministic world landing offsets (1:1 meters relative to impact point)
  const postMag = Math.max(0.1, Math.hypot(vsAfter.x, vsAfter.z));
  const unitPostX = vsAfter.x / postMag;
  const unitPostZ = vsAfter.z / postMag;
  const clampedSlideM = Math.max(6.5, Math.min(slideDistanceM, 14.5));
  const rawFinalX = cfg.scooterLaneX + unitPostX * clampedSlideM;
  const clampedLanding = clampToRoad(rawFinalX, vsAfter.x);
  const throwApexHeightM = Math.min(1.6, 0.45 + peakGForce * 0.08);

  const severityFactor = Math.min(1, peakGForce / 16);
  const batteryHealth = Math.max(5, Math.round(92 - severityFactor * 66));
  const motorHealth = Math.max(10, Math.round(89 - severityFactor * 54));
  const controllerHealth = Math.max(8, Math.round(95 - severityFactor * 60));
  const brakingHealth = Math.max(12, Math.round(84 - severityFactor * 48));

  const riskLevel =
    peakGForce >= 10 ? 'Critical' : peakGForce >= 5 ? 'High' : peakGForce >= 2 ? 'Moderate' : 'Low';

  const dtcs = [];
  if (peakGForce >= 2.0) {
    dtcs.push({ code: 'B0090', module: 'IMU', desc: `Impact event detected (${peakGForce.toFixed(1)} g peak)` });
  }
  if (peakGForce >= 4.0) {
    dtcs.push({ code: 'P0A0D', module: 'BMS', desc: 'HV Contactor Emergency Open (Impact Cutoff)' });
  }
  if (peakGForce >= 6.5) {
    dtcs.push({ code: 'U0100', module: 'CAN', desc: 'Lost communication with rear PMSM/ECU harness' });
  }

  return {
    scenarioKey,
    scenarioConfig: cfg,
    scooterSpeedMs: vScooter0,
    truckSpeedMs: vTruck0,
    closingSpeedMs: closingSpeed,
    closingSpeedKmh: closingSpeed * 3.6,
    impulseNs,
    deltaKEKj: deltaKEJoules / 1000,
    peakGForce,
    scooterPostVel: vsAfter,
    scooterPostSpeedKmh: scooterPostSpeedMs * 3.6,
    truckPostVel: vtAfter,
    truckPostSpeedKmh: truckPostSpeedMs * 3.6,
    truckApproachDir: dirTruck,
    slideDistanceM,
    slideDurationSec,
    truckStopDistM,
    truckStopDurSec,
    truckBrakeDecelG: truckBrakeMu,
    truckTargetLaneX,
    clampedSlideM,
    scooterLandingX: clampedLanding.x,
    scooterLandingZ: unitPostZ * clampedSlideM,
    hitBarrier: clampedLanding.hitBarrier,
    throwApexHeightM,
    clampToRoad,
    riskLevel,
    subsystemHealth: {
      battery: batteryHealth,
      motor: motorHealth,
      controller: controllerHealth,
      braking: brakingHealth,
    },
    dtcs,
  };
}

/**
 * Sensor Failure Mode Definitions & Physical Reaction Model
 */
export const SENSOR_FAILURE_MODES = {
  motor_temp: {
    id: 'motor_temp',
    label: 'Motor Temperature NTC Sensor Failure',
    faultType: 'Open Circuit / Stuck Reading (-40 °C or 150 °C)',
    dtc: 'P0C73',
    module: 'MOTOR',
    physicsEffect:
      'ECU loses true stator thermal feedback; either triggers forced thermal derate (50% torque cap) or fails to throttle load causing winding overheat.',
    reactionSummary: 'Torque oscillation & ECU limp-home speed cap (25 km/h)',
    sensorDisplay: (actual) => ({ reported: -40.0, actual: actual.motorTemp, unit: '°C' }),
  },
  battery_voltage: {
    id: 'battery_voltage',
    label: 'BMS Pack Voltage / Cell Tap Fault',
    faultType: 'Dropped Cell Sense Line (False 0% SOC)',
    dtc: 'P0A7F',
    module: 'BMS',
    physicsEffect:
      'BMS detects cell-imbalance/under-voltage fault and opens main HV contactor. Propulsion torque drops immediately to 0 Nm; scooter coasts under rolling & aero drag.',
    reactionSummary: 'Immediate HV propulsion cutoff & unpowered coasting deceleration',
    sensorDisplay: (actual) => ({ reported: 41.2, actual: actual.voltage, unit: 'V' }),
  },
  wheel_speed: {
    id: 'wheel_speed',
    label: 'Wheel Speed / Hall RPM Sensor Failure',
    faultType: 'Missing Pulse Signal (Reports 0 km/h while moving)',
    dtc: 'P0500',
    module: 'ECU',
    physicsEffect:
      'Speedometer & closed-loop traction control drop to 0; regenerative braking locks out to prevent wheel lockup and FOC commutation jitters.',
    reactionSummary: 'Speed readout freezes at 0, regen braking disabled, torque ripple wobble',
    sensorDisplay: (actual) => ({ reported: 0.0, actual: actual.speedKmh, unit: 'km/h' }),
  },
  brake_pressure: {
    id: 'brake_pressure',
    label: 'Brake Pressure Transducer Failure',
    faultType: 'Zero-Bias Drift (0.0 Bar reported during lever pull)',
    dtc: 'B1245',
    module: 'BRAKE',
    physicsEffect:
      'Regenerative braking blend fails to engage and tail-light brake trigger lags, increasing total stopping distance solely onto mechanical disc friction.',
    reactionSummary: 'Regen loss + tail-light failure + ~38% longer stopping distance',
    sensorDisplay: (actual) => ({ reported: 0.0, actual: actual.brakeBar, unit: 'Bar' }),
  },
  imu_lean: {
    id: 'imu_lean',
    label: 'IMU / Lean & Gyro Sensor Drift',
    faultType: 'Gyro Bias Runaway (+22° false roll angle)',
    dtc: 'C0061',
    module: 'IMU',
    physicsEffect:
      'Stability/traction limiter misinterprets upright riding as steep cornering, inducing asymmetric torque cuts and steering wobble.',
    reactionSummary: 'False lean-angle torque cut & lateral chassis oscillation',
    sensorDisplay: (actual) => ({ reported: 22.4, actual: actual.leanDeg, unit: '°' }),
  },
};

export function stepSensorFailurePhysics({
  sensorId,
  faultInjected,
  initialSpeedKmh = 55,
  elapsedSec = 0,
  brakeApplied = false,
}) {
  const massKg = 115;
  const rollingCoeff = 0.015;
  const dragArea = 0.52;
  const airDensity = 1.225;
  const v0 = initialSpeedKmh / 3.6;

  let actualSpeedMs = v0;
  let motorTemp = 58 + (initialSpeedKmh / 80) * 18;
  let voltage = 72.4;
  let currentA = 14 + (initialSpeedKmh / 80) * 20;
  let brakeBar = brakeApplied ? 4.0 : 0;
  let leanDeg = 0;
  let wobbleRad = 0;
  let brakeLightOn = brakeApplied;

  if (faultInjected) {
    if (sensorId === 'motor_temp') {
      const capMs = 25 / 3.6;
      actualSpeedMs = v0 + (capMs - v0) * Math.min(1, elapsedSec / 3.5);
      motorTemp = Math.min(104, motorTemp + elapsedSec * 2.8);
      currentA = actualSpeedMs > capMs + 0.5 ? 6.0 : 9.5;
    } else if (sensorId === 'battery_voltage') {
      const decel = rollingCoeff * G + (0.5 * airDensity * dragArea * v0 * v0) / massKg;
      actualSpeedMs = Math.max(0, v0 - decel * elapsedSec);
      currentA = 0;
      voltage = 72.4;
    } else if (sensorId === 'wheel_speed') {
      const ripple = Math.sin(elapsedSec * 9.0) * 1.4;
      actualSpeedMs = Math.max(0, v0 - elapsedSec * 0.6 + ripple * 0.25);
      wobbleRad = Math.sin(elapsedSec * 11.0) * 0.05;
      currentA = 16 + Math.sin(elapsedSec * 9.0) * 5.0;
    } else if (sensorId === 'brake_pressure') {
      brakeBar = 4.2;
      const mu = 0.48;
      actualSpeedMs = Math.max(0, v0 - mu * G * elapsedSec);
      brakeLightOn = false;
      currentA = 0;
    } else if (sensorId === 'imu_lean') {
      actualSpeedMs = Math.max(0, v0 * 0.72);
      wobbleRad = Math.sin(elapsedSec * 6.5) * 0.14;
      leanDeg = (wobbleRad * 180) / Math.PI;
    }
  } else if (brakeApplied) {
    const mu = 0.72;
    actualSpeedMs = Math.max(0, v0 - mu * G * elapsedSec);
    currentA = actualSpeedMs > 1 ? -12 : 0;
  }

  const speedKmh = actualSpeedMs * 3.6;
  const stoppingDistNominalM = (v0 * v0) / (2 * 0.72 * G);
  const stoppingDistFaultM =
    sensorId === 'brake_pressure' && faultInjected
      ? (v0 * v0) / (2 * 0.48 * G)
      : stoppingDistNominalM;

  const meta = SENSOR_FAILURE_MODES[sensorId] || SENSOR_FAILURE_MODES.motor_temp;
  const readings = meta.sensorDisplay({
    motorTemp,
    voltage,
    speedKmh,
    brakeBar,
    leanDeg,
  });

  return {
    speedKmh,
    motorTemp,
    voltage,
    currentA,
    brakeBar,
    brakeLightOn,
    wobbleRad,
    readings,
    stoppingDistNominalM,
    stoppingDistFaultM,
  };
}

export const ROAD_SURFACES = {
  dry: { label: 'Dry Asphalt (μ = 0.85)', mu: 0.85, color: '#333742' },
  wet: { label: 'Wet Rain Road (μ = 0.45)', mu: 0.45, color: '#1E293B' },
  gravel: { label: 'Loose Gravel (μ = 0.35)', mu: 0.35, color: '#57534E' },
  ice: { label: 'Icy Surface (μ = 0.18)', mu: 0.18, color: '#BAE6FD' },
};

export function computeBrakingPhysics({
  speedKmh = 60,
  totalMassKg = 185,
  surfaceType = 'dry',
  regenEnabled = true,
}) {
  const v0 = speedKmh / 3.6;
  const surface = ROAD_SURFACES[surfaceType] || ROAD_SURFACES.dry;
  const reactionTimeSec = 0.65;
  const reactionDistM = v0 * reactionTimeSec;

  const effectiveMu = Math.min(0.9, surface.mu + (regenEnabled ? 0.05 : 0));
  const decelMs2 = effectiveMu * G;
  const brakingDistM = (v0 * v0) / (2 * decelMs2);
  const totalStoppingDistM = reactionDistM + brakingDistM;
  const brakingTimeSec = v0 / decelMs2;

  const kineticEnergyKj = (0.5 * totalMassKg * v0 * v0) / 1000;
  const regenRecoveredKj = regenEnabled ? kineticEnergyKj * 0.22 : 0;
  const heatDissipatedKj = kineticEnergyKj - regenRecoveredKj;

  return {
    surface,
    reactionDistM,
    brakingDistM,
    totalStoppingDistM,
    brakingTimeSec,
    decelG: effectiveMu,
    kineticEnergyKj,
    regenRecoveredKj,
    heatDissipatedKj,
    skidRisk: surface.mu < 0.4 && speedKmh > 45 ? 'High Skid Risk' : surface.mu < 0.5 ? 'Moderate Slip' : 'Traction Nominal',
  };
}

export function computeSlopeClimbPhysics({
  speedKmh = 35,
  gradePct = 12,
  scooterMassKg = 115,
  payloadKg = 75,
}) {
  const totalMass = scooterMassKg + payloadKg;
  const v = speedKmh / 3.6;
  const theta = Math.atan(gradePct / 100);
  const gradeDeg = (theta * 180) / Math.PI;

  const fGravity = totalMass * G * Math.sin(theta);
  const fRolling = 0.015 * totalMass * G * Math.cos(theta);
  const fAero = 0.5 * 1.225 * 0.52 * v * v;
  const fTotal = fGravity + fRolling + fAero;

  const wheelPowerW = fTotal * v;
  const drivetrainEff = 0.86;
  const elecPowerKw = Math.max(0, wheelPowerW / (drivetrainEff * 1000));
  const packVoltage = 72.0;
  const batteryCurrentA = (elecPowerKw * 1000) / packVoltage;
  const wheelRadius = 0.285;
  const motorTorqueNm = fTotal * wheelRadius;
  const steadyMotorTempC = 42 + elecPowerKw * 11.5;

  return {
    totalMass,
    gradeDeg,
    fGravity,
    fRolling,
    fAero,
    fTotal,
    elecPowerKw,
    batteryCurrentA,
    motorTorqueNm,
    steadyMotorTempC,
    overloadWarning: batteryCurrentA > 55 || steadyMotorTempC > 85,
  };
}
