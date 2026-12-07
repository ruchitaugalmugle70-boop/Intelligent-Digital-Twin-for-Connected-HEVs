import { useRef, useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';

const GLB_URL = '/assets/models/scooter_detailed.glb';

const BODY_SHELL_GROUPS = new Set([
  'Body_Front',
  'Body_Rear',
  'Front_Fender',
  'Rear_Fender',
  'Floorboard_Tunnel',
  'Seat',
]);

const PAINTABLE_BODY_GROUPS = new Set([
  'Body_Front',
  'Body_Rear',
  'Front_Fender',
]);

const DAMAGED_ASSEMBLIES_BY_ZONE = {
  rear: new Set(['Body_Rear', 'Rear_Fender', 'Tail_Light', 'Motor_Swingarm', 'Grab_Rail', 'Shock_L', 'Shock_R']),
  front: new Set(['Body_Front', 'Front_Fender', 'Headlight', 'Front_Fork', 'Handlebar_Assembly', 'Mirror_L', 'Mirror_R']),
  left: new Set(['Body_Front', 'Body_Rear', 'Floorboard_Tunnel', 'Mirror_L', 'Shock_L', 'Motor_Swingarm']),
  right: new Set(['Body_Front', 'Body_Rear', 'Floorboard_Tunnel', 'Mirror_R', 'Shock_R', 'Side_Stand']),
};

function getTopAssemblyName(obj) {
  let curr = obj;
  while (curr && curr.parent && curr.parent.name !== 'Scooter') {
    curr = curr.parent;
  }
  return curr?.name || obj.name || '';
}

function mapAssemblyToSubsystem(assemblyName) {
  if (['Motor_Swingarm', 'Rear_Wheel', 'Shock_L', 'Shock_R'].includes(assemblyName)) return 'motor';
  if (['Front_Wheel', 'Front_Fork', 'Rear_Fender', 'Front_Fender'].includes(assemblyName)) return 'braking';
  if (['Floorboard_Tunnel', 'Side_Stand'].includes(assemblyName)) return 'battery';
  if (['Seat', 'Body_Rear', 'Handlebar_Assembly', 'Headlight', 'Tail_Light'].includes(assemblyName)) return 'controller';
  return 'scooter';
}

/**
 * RealisticScooter — Renders scooter_detailed.glb with live telemetry,
 * optional paint override, System View X-ray, post-crash damage, and 3D click picking.
 */
export default function RealisticScooter({
  paintColor = null,
  telemetry = {},
  isSystemView = false,
  steeringAngle = 0,
  scale = 1.0,
  crashDamage = null, // { zone: 'rear'|'front'|'left'|'right', severity: 0..1 }
  onPartClick = null,
}) {
  const groupRef = useRef();
  const wheelRefs = useRef([]);
  const prevSpeed = useRef(0);
  const currentLean = useRef(0);
  const currentPitch = useRef(0);

  const { scene } = useGLTF(GLB_URL);

  const clonedScene = useMemo(() => {
    if (!scene) return null;
    const clone = scene.clone(true);
    const wheels = [];

    clone.traverse((child) => {
      if (child.name === 'Front_Wheel' || child.name === 'Rear_Wheel') {
        wheels.push(child);
      }
      child.userData.origTransform = {
        pos: child.position.clone(),
        rot: child.rotation.clone(),
      };
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
        if (child.material) {
          const mat = child.material.clone();
          mat.userData.orig = {
            color: mat.color ? mat.color.clone() : new THREE.Color('#CBD5E1'),
            roughness: mat.roughness ?? 0.5,
            metalness: mat.metalness ?? 0.1,
            transparent: Boolean(mat.transparent),
            opacity: mat.opacity ?? 1.0,
            emissive: mat.emissive ? mat.emissive.clone() : new THREE.Color('#000000'),
            emissiveIntensity: mat.emissiveIntensity ?? 0,
          };
          child.material = mat;
        }
      }
    });

    wheelRefs.current = wheels;
    return clone;
  }, [scene]);

  // Apply System View, paint override, live lights, and post-crash structural/thermal damage
  useEffect(() => {
    if (!clonedScene) return;

    const braking = (telemetry.brake_pressure || 0) > 0.5;
    const motorTemp = telemetry.motor_temperature || 0;
    const motorHot = motorTemp > 75;
    const damagedSet = crashDamage?.zone ? DAMAGED_ASSEMBLIES_BY_ZONE[crashDamage.zone] : null;
    const dmgSev = crashDamage?.severity ?? 0;

    clonedScene.traverse((child) => {
      const origT = child.userData.origTransform;
      const assemblyName = getTopAssemblyName(child);
      const isStruckPart = Boolean(damagedSet && damagedSet.has(assemblyName));

      // Reset or apply structural dent/bend on top-level struck parts
      if (origT && child.parent?.name === 'Scooter') {
        child.position.copy(origT.pos);
        child.rotation.copy(origT.rot);
        if (isStruckPart && dmgSev > 0) {
          if (child.name.includes('Mirror')) {
            child.rotation.z = 0.48 * dmgSev;
            child.rotation.x = -0.35 * dmgSev;
          } else if (child.name.includes('Fender') || child.name.includes('Handlebar')) {
            child.rotation.x += 0.14 * dmgSev;
            child.rotation.z += 0.12 * dmgSev;
          } else if (child.name.includes('Body_') || child.name === 'Floorboard_Tunnel') {
            child.rotation.z += (crashDamage.zone === 'left' ? -0.06 : 0.06) * dmgSev;
          }
        }
      }

      if (!child.isMesh || !child.material) return;

      const mat = child.material;
      const orig = mat.userData.orig;
      if (!orig) return;

      const matName = (mat.name || '').toLowerCase();

      mat.color.copy(orig.color);
      mat.roughness = orig.roughness;
      mat.metalness = orig.metalness;
      mat.transparent = orig.transparent;
      mat.opacity = orig.opacity;
      mat.emissive.copy(orig.emissive);
      mat.emissiveIntensity = orig.emissiveIntensity;
      mat.depthWrite = !orig.transparent;

      if (isSystemView && BODY_SHELL_GROUPS.has(assemblyName)) {
        mat.transparent = true;
        mat.opacity = 0.16;
        mat.depthWrite = false;
        mat.color.set('#CBD5E1');
        mat.roughness = 0.15;
        mat.metalness = 0.05;
      } else if (
        paintColor &&
        PAINTABLE_BODY_GROUPS.has(assemblyName) &&
        matName.includes('silver')
      ) {
        mat.color.set(paintColor);
        mat.roughness = 0.18;
        mat.metalness = 0.25;
      }

      // Highlight struck impact zone visibly with crimson stress & scuff roughness
      if (isStruckPart && dmgSev > 0) {
        mat.color.lerp(new THREE.Color('#B91C1C'), Math.min(0.75, 0.35 + dmgSev * 0.4));
        mat.roughness = Math.min(0.95, orig.roughness + 0.35);
        mat.emissive.set('#DC2626');
        mat.emissiveIntensity = 0.35 + dmgSev * 0.6;
      }

      if (assemblyName === 'Tail_Light' && matName.includes('red')) {
        mat.emissive.set('#EF4444');
        mat.emissiveIntensity = crashDamage ? 0.2 : braking ? 5.5 : 1.4;
      }

      if (assemblyName === 'Headlight' && crashDamage?.zone === 'front') {
        mat.emissive.set('#7F1D1D');
        mat.emissiveIntensity = 0.3;
      }

      if (assemblyName === 'Motor_Swingarm' && motorHot && (matName.includes('teal') || matName.includes('alloy'))) {
        mat.emissive.set('#EF4444');
        mat.emissiveIntensity = Math.min(2.0, (motorTemp - 75) * 0.08);
      }

      mat.needsUpdate = true;
    });
  }, [paintColor, isSystemView, clonedScene, telemetry.brake_pressure, telemetry.motor_temperature, crashDamage]);

  const speed = telemetry.speed || 0;
  const braking = (telemetry.brake_pressure || 0) > 0.5;

  useFrame((_, delta) => {
    if (!groupRef.current) return;

    const accel = speed > prevSpeed.current;
    let targetPitch = 0;
    if (braking) targetPitch = -0.035;
    else if (accel && speed > 5) targetPitch = 0.03;

    currentPitch.current += (targetPitch - currentPitch.current) * 0.08;
    groupRef.current.rotation.x = currentPitch.current;

    const targetLean = (steeringAngle || 0) * -0.25;
    currentLean.current += (targetLean - currentLean.current) * 0.1;
    groupRef.current.rotation.z = currentLean.current;

    if (speed > 1 && !crashDamage) {
      groupRef.current.position.y = Math.sin(Date.now() * 0.018) * 0.004;
    } else {
      groupRef.current.position.y = 0;
    }

    if (speed > 0.1 && !crashDamage) {
      const wheelDelta = ((speed / 3.6) / 0.285) * delta;
      wheelRefs.current.forEach((wheelObj) => {
        wheelObj.rotation.x += wheelDelta;
      });
    }

    prevSpeed.current = speed;
  });

  const handleClick = (e) => {
    if (!onPartClick || e.delta > 4) return;
    e.stopPropagation();
    const assemblyName = getTopAssemblyName(e.object);
    const partId = mapAssemblyToSubsystem(assemblyName);
    onPartClick({
      partId,
      assemblyName,
      point: [e.point.x, e.point.y, e.point.z],
    });
  };

  return (
    <group
      ref={groupRef}
      position={[0, 0.025, 0]}
      rotation={[0, Math.PI, 0]}
      scale={scale}
      onClick={handleClick}
      onPointerOver={onPartClick ? () => { document.body.style.cursor = 'pointer'; } : undefined}
      onPointerOut={onPartClick ? () => { document.body.style.cursor = 'auto'; } : undefined}
    >
      {clonedScene && <primitive object={clonedScene} />}
    </group>
  );
}

try {
  useGLTF.preload(GLB_URL);
} catch (_) {}
