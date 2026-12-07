import { useRef, useEffect, useMemo, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Line, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';

import Lighting from './Lighting';
import RoadEnvironment from './RoadEnvironment';
import CityEnvironment from './CityEnvironment';
import RealisticScooter from './RealisticScooter';
import TruckModel from './TruckModel';

const SIM_SCALE = 1.0;
const IMPACT_TIME_SEC = 2.0;
const CONTACT_DIST = 4.2 * SIM_SCALE;
const SCOOTER_REST_Y = 0.34; // Keeps tipped scooter cleanly ON TOP of road_two_way_200m.glb asphalt

const STUDIO_CAMERAS = {
  cinematic: { pos: [-9.5, 6.2, 12.0], target: [0, 0.7, -3.5] },
  side:      { pos: [-14.5, 3.2, -3.0], target: [0, 0.7, -3.0] },
  top:       { pos: [0, 23.0, 0.5],     target: [0, 0, -3.0] },
};

function StudioCameraController({ cameraPreset, cameraNonce = 0, focusTarget = null }) {
  const controlsRef = useRef();
  const { camera } = useThree();

  const desiredPosRef = useRef(new THREE.Vector3(...STUDIO_CAMERAS.cinematic.pos));
  const desiredTargetRef = useRef(new THREE.Vector3(...STUDIO_CAMERAS.cinematic.target));
  const animatingRef = useRef(false);

  // Snap initially and fly smoothly when preset or reset button is clicked
  useEffect(() => {
    const p = STUDIO_CAMERAS[cameraPreset] || STUDIO_CAMERAS.cinematic;
    desiredPosRef.current.set(...p.pos);
    desiredTargetRef.current.set(...p.target);
    if (cameraNonce === 0) {
      camera.position.set(...p.pos);
      if (controlsRef.current) {
        controlsRef.current.target.set(...p.target);
        controlsRef.current.update();
      }
      animatingRef.current = false;
    } else {
      animatingRef.current = true;
    }
  }, [cameraPreset, cameraNonce, camera]);

  // Smoothly redirect camera toward wherever the user clicks/taps in the 3D simulation scene
  useEffect(() => {
    if (!focusTarget?.point) return;

    const look = new THREE.Vector3(
      focusTarget.point[0],
      Math.max(0.25, focusTarget.point[1]),
      focusTarget.point[2]
    );

    const dir = camera.position.clone().sub(look);
    const currentDist = dir.length();
    if (dir.lengthSq() < 0.01) dir.set(-1, 0.65, 1);
    dir.normalize();

    const targetDist = THREE.MathUtils.clamp(currentDist * 0.55, 4.2, 9.5);
    const nextPos = look.clone().addScaledVector(dir, targetDist);
    nextPos.y = Math.max(1.35, nextPos.y);

    desiredTargetRef.current.copy(look);
    desiredPosRef.current.copy(nextPos);
    animatingRef.current = true;
  }, [focusTarget, camera]);

  useFrame(() => {
    if (!animatingRef.current || !controlsRef.current) return;

    camera.position.lerp(desiredPosRef.current, 0.14);
    controlsRef.current.target.lerp(desiredTargetRef.current, 0.14);
    controlsRef.current.update();

    if (
      camera.position.distanceTo(desiredPosRef.current) < 0.04 &&
      controlsRef.current.target.distanceTo(desiredTargetRef.current) < 0.04
    ) {
      camera.position.copy(desiredPosRef.current);
      controlsRef.current.target.copy(desiredTargetRef.current);
      controlsRef.current.update();
      animatingRef.current = false;
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      minDistance={2.2}
      maxDistance={52}
      maxPolarAngle={Math.PI / 2.04}
      onStart={() => {
        // Yield immediately if user drags to orbit/pan
        animatingRef.current = false;
      }}
    />
  );
}

/**
 * Inner R3F Scene Controller animating 4-direction Truck vs. Scooter collision,
 * throw arc, visible crash damage, debris, sensor failures, braking, and slope climb.
 */
function PhysicsSceneContent({
  mode,
  isPlaying,
  playbackRate,
  simTime = 0,
  simTimeRef,
  onTick,
  collisionResult,
  sensorState,
  sensorFaultMeta,
  faultInjected,
  brakingResult,
  slopeParams,
  cameraPreset,
  cameraNonce = 0,
  onSceneFocus,
}) {
  const worldTiltRef = useRef();
  const scooterRigRef = useRef();
  const truckRigRef = useRef();
  const shockwaveRef = useRef();
  const scooterSkidRef = useRef();
  const truckSkidRef = useRef();
  const debrisRefs = useRef([]);
  const [focusTarget, setFocusTarget] = useState(null);

  // Clear clicked focus target ring when camera preset/reset changes
  useEffect(() => {
    if (cameraNonce > 0) {
      setFocusTarget(null);
    }
  }, [cameraNonce]);

  // Precompute 3D throw trajectory arc points & debris scatter vectors for collision mode
  const { throwArcPoints, debrisOffsets } = useMemo(() => {
    if (!collisionResult) {
      return { throwArcPoints: [], debrisOffsets: [] };
    }
    const cfg = collisionResult.scenarioConfig;
    const x0 = cfg.scooterLaneX;
    const x1 = collisionResult.scooterLandingX;
    const z1 = collisionResult.scooterLandingZ;
    const apex = collisionResult.throwApexHeightM * SIM_SCALE;

    const pts = [];
    const steps = 28;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const prog = 2 * u - u * u;
      const airU = Math.min(1, u / 0.45);
      const y =
        0.55 * (1 - u) +
        SCOOTER_REST_Y * u +
        (u < 0.45 ? Math.sin(airU * Math.PI) * apex : 0);
      pts.push([THREE.MathUtils.lerp(x0, x1, prog), y, THREE.MathUtils.lerp(0, z1, prog)]);
    }

    const dirX = Math.sign(x1 - x0) || 1;
    const dirZ = Math.sign(z1) || -1;
    const offsets = [
      { dx: dirX * 1.4, dz: dirZ * 3.2, size: [0.22, 0.08, 0.16] },
      { dx: dirX * 2.1, dz: dirZ * 5.0, size: [0.18, 0.07, 0.24] },
      { dx: dirX * 0.7, dz: dirZ * 4.4, size: [0.16, 0.06, 0.16] },
      { dx: dirX * 1.9, dz: dirZ * 6.8, size: [0.24, 0.06, 0.14] },
      { dx: dirX * 1.1, dz: dirZ * 8.1, size: [0.14, 0.08, 0.18] },
    ];

    return { throwArcPoints: pts, debrisOffsets: offsets };
  }, [collisionResult]);

  useEffect(() => {
    if (simTime === 0) {
      const startX = mode === 'collision' ? (collisionResult?.scenarioConfig?.scooterLaneX ?? 1.85) : 0;
      if (scooterRigRef.current) {
        scooterRigRef.current.position.set(startX, 0, 0);
        scooterRigRef.current.rotation.set(0, 0, 0);
      }
      if (truckRigRef.current) {
        truckRigRef.current.position.set(startX, 0, 24);
        truckRigRef.current.rotation.set(0, 0, 0);
      }
      if (shockwaveRef.current) shockwaveRef.current.visible = false;
      if (scooterSkidRef.current) scooterSkidRef.current.visible = false;
      if (truckSkidRef.current) truckSkidRef.current.visible = false;
      debrisRefs.current.forEach((d) => {
        if (d) d.visible = false;
      });
    }
  }, [mode, simTime, collisionResult]);

  useFrame((_, delta) => {
    const dt = isPlaying ? Math.min(delta, 0.05) * playbackRate : 0;
    if (dt > 0) {
      simTimeRef.current += dt;
      onTick(simTimeRef.current);
    }

    const t = simTimeRef.current;

    if (worldTiltRef.current) {
      const targetSlopeRad =
        mode === 'slope' ? THREE.MathUtils.degToRad(slopeParams.gradeDeg || 0) : 0;
      worldTiltRef.current.rotation.x += (targetSlopeRad - worldTiltRef.current.rotation.x) * 0.1;
    }

    // ── MODE 1: 4-DIRECTION TRUCK vs. SCOOTER ACCIDENT ──
    if (mode === 'collision' && collisionResult && scooterRigRef.current && truckRigRef.current) {
      const cfg = collisionResult.scenarioConfig;
      const dir = collisionResult.truckApproachDir;
      const approachYaw = Math.atan2(-dir.x, -dir.z);
      const impactX = cfg.scooterLaneX;

      const contactTruckX = impactX - dir.x * CONTACT_DIST;
      const contactTruckZ = -dir.z * CONTACT_DIST;

      if (t < IMPACT_TIME_SEC) {
        const vs = { x: 0, z: -collisionResult.scooterSpeedMs };
        const vt = {
          x: dir.x * collisionResult.truckSpeedMs,
          z: dir.z * collisionResult.truckSpeedMs,
        };
        const relVx = (vt.x - vs.x) * SIM_SCALE;
        const relVz = (vt.z - vs.z) * SIM_SCALE;
        const rem = IMPACT_TIME_SEC - t;

        scooterRigRef.current.position.set(impactX, 0, 0);
        scooterRigRef.current.rotation.set(0, 0, 0);

        truckRigRef.current.position.set(
          contactTruckX - relVx * rem,
          0,
          contactTruckZ - relVz * rem
        );
        truckRigRef.current.rotation.set(0, approachYaw, 0);

        if (shockwaveRef.current) shockwaveRef.current.visible = false;
        if (scooterSkidRef.current) scooterSkidRef.current.visible = false;
        if (truckSkidRef.current) truckSkidRef.current.visible = false;
        debrisRefs.current.forEach((d) => {
          if (d) d.visible = false;
        });
      } else {
        const postT = t - IMPACT_TIME_SEC;

        // ── 1. Scooter Thrown Along Arc & Slides Cleanly ON TOP of Asphalt ──
        const slideDur = collisionResult.slideDurationSec;
        const uS = Math.min(1, postT / slideDur);
        const progS = 2 * uS - uS * uS;

        const sx = THREE.MathUtils.lerp(impactX, collisionResult.scooterLandingX, progS);
        const sz = THREE.MathUtils.lerp(0, collisionResult.scooterLandingZ, progS);

        const airDur = slideDur * 0.45;
        const airborneY =
          postT < airDur
            ? Math.sin((postT / airDur) * Math.PI) * collisionResult.throwApexHeightM * SIM_SCALE
            : 0;
        const restElevation = SCOOTER_REST_Y * Math.min(1, postT / 0.35);
        const sy = restElevation + airborneY;

        const tipSign = cfg.approachAngleDeg < 0 ? -1 : 1;
        const rollTarget = tipSign * 1.26 * Math.min(1, postT / 0.4);
        const yawSpin = tipSign * Math.min(1.4, 0.45 + collisionResult.peakGForce * 0.06) * progS;

        scooterRigRef.current.position.set(sx, sy, sz);
        scooterRigRef.current.rotation.set(0, yawSpin, rollTarget);

        // ── 2. Truck Brakes & Swerves into Adjacent Lane (never covers scooter!) ──
        const truckDur = collisionResult.truckStopDurSec;
        const uT = Math.min(1, postT / truckDur);
        const progT = 2 * uT - uT * uT;

        // Stop truck cleanly behind/beside the scooter on the opposite lane
        const truckStopTravel = Math.min(collisionResult.truckStopDistM, 8.5) * SIM_SCALE;
        const truckDirZ = cfg.approachAngleDeg === 180 ? 1 : -1;
        const truckX = THREE.MathUtils.lerp(contactTruckX, collisionResult.truckTargetLaneX, Math.min(1, progT * 1.15));
        const truckZ = contactTruckZ + truckDirZ * truckStopTravel * progT;

        const settledYaw = cfg.approachAngleDeg === 180 ? Math.PI : 0;
        const swervePeakYaw = settledYaw + (cfg.truckPostLaneX < impactX ? 0.18 : -0.18);
        const truckYaw = THREE.MathUtils.lerp(swervePeakYaw, settledYaw, uT);

        truckRigRef.current.position.set(truckX, 0, truckZ);
        truckRigRef.current.rotation.set(0, truckYaw, 0);

        // Impact shockwave ring
        if (shockwaveRef.current) {
          shockwaveRef.current.visible = postT < 1.3;
          shockwaveRef.current.position.set(impactX, 0.08, 0);
          const ringScale = 1 + postT * 5.2;
          shockwaveRef.current.scale.set(ringScale, ringScale, 1);
        }

        // Debris shards flying outward and resting on asphalt
        debrisRefs.current.forEach((d, idx) => {
          if (!d || !debrisOffsets[idx]) return;
          d.visible = true;
          const off = debrisOffsets[idx];
          const du = Math.min(1, postT / 0.75);
          const dProg = 2 * du - du * du;
          const dY = 0.05 + (du < 1 ? Math.sin(du * Math.PI) * 0.9 : 0);
          d.position.set(impactX + off.dx * dProg, dY, off.dz * dProg);
          d.rotation.set(du * 3.1, du * 4.5, du * 2.2);
        });

        // Asphalt skid marks behind scooter & truck
        if (scooterSkidRef.current) {
          scooterSkidRef.current.visible = progS > 0.05;
          const midX = (impactX + sx) * 0.5;
          const midZ = sz * 0.5;
          const len = Math.max(0.2, Math.hypot(sx - impactX, sz));
          scooterSkidRef.current.position.set(midX, 0.02, midZ);
          scooterSkidRef.current.rotation.set(-Math.PI / 2, 0, Math.atan2(sx - impactX, sz));
          scooterSkidRef.current.scale.set(0.35, len, 1);
        }

        if (truckSkidRef.current) {
          truckSkidRef.current.visible = progT > 0.04;
          const midX = (contactTruckX + truckX) * 0.5;
          const midZ = (contactTruckZ + truckZ) * 0.5;
          const len = Math.max(0.2, Math.hypot(truckX - contactTruckX, truckZ - contactTruckZ));
          truckSkidRef.current.position.set(midX, 0.02, midZ);
          truckSkidRef.current.rotation.set(-Math.PI / 2, 0, Math.atan2(truckX - contactTruckX, truckZ - contactTruckZ));
          truckSkidRef.current.scale.set(1.5, len, 1);
        }
      }
      return;
    }

    // ── MODE 2: SENSOR FAILURE ──
    if (mode === 'sensor' && scooterRigRef.current) {
      const wobble = faultInjected ? sensorState.wobbleRad : 0;
      scooterRigRef.current.position.set(wobble * 1.8, 0, 0);
      scooterRigRef.current.rotation.set(0, wobble * 0.5, wobble);
      return;
    }

    if (scooterRigRef.current) {
      scooterRigRef.current.position.set(0, 0, 0);
      scooterRigRef.current.rotation.set(0, 0, 0);
    }
  });

  const t = simTime;
  const isPostImpact = mode === 'collision' && t >= IMPACT_TIME_SEC;

  let activeSpeed = 45;
  let activeBrake = 0;
  let activeMotorTemp = 60;

  if (mode === 'collision' && collisionResult) {
    activeSpeed = isPostImpact ? 0 : collisionResult.scooterSpeedMs * 3.6;
    activeBrake = isPostImpact ? 5.0 : 0;
  } else if (mode === 'sensor') {
    activeSpeed = sensorState.speedKmh;
    activeBrake = sensorState.brakeLightOn ? 4.0 : 0;
    activeMotorTemp = sensorState.motorTemp;
  } else if (mode === 'braking' && brakingResult) {
    const decelKmh = brakingResult.decelG * 9.81 * 3.6 * Math.max(0, t - 0.65);
    activeSpeed = Math.max(0, brakingResult.initialSpeedKmh - decelKmh);
    activeBrake = t >= 0.65 && activeSpeed > 0.5 ? 4.5 : 0;
  } else if (mode === 'slope') {
    activeSpeed = slopeParams.speedKmh;
    activeMotorTemp = slopeParams.steadyMotorTempC;
  }

  const activeScale = SIM_SCALE;
  const crashDamage =
    mode === 'collision' && isPostImpact && collisionResult
      ? {
          zone: collisionResult.scenarioConfig.damagedZone,
          severity: Math.min(1, collisionResult.peakGForce / 14),
        }
      : null;

  const handleSceneClick = (e) => {
    // Ignore pointer-drag orbits; only redirect camera on intentional clicks/taps
    if (e.delta > 5) return;
    e.stopPropagation();
    const pt = [e.point.x, Math.max(0.25, e.point.y), e.point.z];
    setFocusTarget({ point: pt, nonce: Date.now() });
    onSceneFocus?.(pt);
  };

  return (
    <>
      <Lighting />
      <StudioCameraController
        cameraPreset={cameraPreset}
        cameraNonce={cameraNonce}
        focusTarget={focusTarget}
      />

      <group ref={worldTiltRef} onClick={handleSceneClick}>
        <RoadEnvironment
          speed={activeSpeed}
          xOffset={mode === 'collision' ? 0 : -2.35}
          surfaceType={mode === 'braking' ? brakingResult?.surfaceType : 'dry'}
        />
        <CityEnvironment speed={activeSpeed} />

        {/* Click Focus Marker Ring */}
        {focusTarget?.point && (
          <mesh
            rotation={[-Math.PI / 2, 0, 0]}
            position={[focusTarget.point[0], focusTarget.point[1] + 0.04, focusTarget.point[2]]}
          >
            <ringGeometry args={[0.35, 0.52, 32]} />
            <meshBasicMaterial color="#0EA5E9" transparent opacity={0.9} side={THREE.DoubleSide} />
          </mesh>
        )}

        {/* Scooter Rig */}
        <group ref={scooterRigRef}>
          <RealisticScooter
            paintColor={null}
            isSystemView={false}
            scale={activeScale}
            crashDamage={crashDamage}
            telemetry={{
              speed: activeSpeed,
              brake_pressure: activeBrake,
              motor_temperature: activeMotorTemp,
            }}
          />

          {mode === 'slope' && slopeParams.payloadKg > 0 && (
            <mesh
              position={[0, 0.92, 0.38]}
              castShadow
              scale={[
                0.7 + (slopeParams.payloadKg / 150) * 0.4,
                0.5 + (slopeParams.payloadKg / 150) * 0.5,
                0.7 + (slopeParams.payloadKg / 150) * 0.4,
              ]}
            >
              <boxGeometry args={[0.36, 0.3, 0.42]} />
              <meshStandardMaterial color="#D97706" roughness={0.6} />
            </mesh>
          )}
        </group>

        {/* Truck Rig */}
        {mode === 'collision' && (
          <group ref={truckRigRef}>
            <TruckModel
              scale={SIM_SCALE}
              speedKmh={isPostImpact ? (t - IMPACT_TIME_SEC < 1.0 ? 15 : 0) : (collisionResult?.truckSpeedMs || 0) * 3.6}
              hazardOn={isPostImpact}
              braking={isPostImpact}
            />
          </group>
        )}

        {/* Throw Trajectory Arc + Landing Ring + Debris Shards */}
        {mode === 'collision' && isPostImpact && throwArcPoints.length > 1 && (
          <>
            <Line
              points={throwArcPoints}
              color="#EF4444"
              lineWidth={3}
              dashed
              dashSize={0.6}
              gapSize={0.35}
            />
            {/* Landing Target Ring */}
            <mesh
              rotation={[-Math.PI / 2, 0, 0]}
              position={[collisionResult.scooterLandingX, 0.04, collisionResult.scooterLandingZ]}
            >
              <ringGeometry args={[1.1, 1.35, 36]} />
              <meshBasicMaterial color="#F59E0B" transparent opacity={0.85} side={THREE.DoubleSide} />
            </mesh>
          </>
        )}

        {mode === 'collision' &&
          debrisOffsets.map((d, idx) => (
            <mesh
              key={`debris-${idx}`}
              ref={(el) => { debrisRefs.current[idx] = el; }}
              visible={false}
              castShadow
            >
              <boxGeometry args={d.size} />
              <meshStandardMaterial color={idx % 2 === 0 ? '#1E293B' : '#DC2626'} roughness={0.6} metalness={0.4} />
            </mesh>
          ))}

        {/* Impact Origin Shockwave Ring */}
        {mode === 'collision' && (
          <mesh ref={shockwaveRef} rotation={[-Math.PI / 2, 0, 0]} position={[1.85, 0.08, 0]} visible={false}>
            <ringGeometry args={[0.7, 1.0, 48]} />
            <meshBasicMaterial color="#EF4444" transparent opacity={0.75} side={THREE.DoubleSide} />
          </mesh>
        )}

        {/* Tire / Slide Skid Marks on Asphalt */}
        {mode === 'collision' && (
          <>
            <mesh ref={scooterSkidRef} visible={false}>
              <planeGeometry args={[1, 1]} />
              <meshBasicMaterial color="#0F172A" transparent opacity={0.7} side={THREE.DoubleSide} />
            </mesh>
            <mesh ref={truckSkidRef} visible={false}>
              <planeGeometry args={[1, 1]} />
              <meshBasicMaterial color="#0F172A" transparent opacity={0.55} side={THREE.DoubleSide} />
            </mesh>
          </>
        )}
      </group>
    </>
  );
}

export default function PhysicsSimulationCanvas(props) {
  return (
    <Canvas
      shadows
      camera={{ position: [-9.5, 6.2, 12.0], fov: 45 }}
      gl={{ antialias: true, alpha: false, powerPreference: 'high-performance' }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.05;
      }}
    >
      <PhysicsSceneContent {...props} />
    </Canvas>
  );
}
