import { useRef, useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';

const TRUCK_GLB_URL = '/assets/models/truck_detailed.glb';
const WHEEL_NAMES = new Set(['Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR']);

/**
 * TruckModel — Renders the uploaded Blender truck_detailed.glb model
 * with spinning wheels, emergency ABS braking nose-dive, bright rear brake lights,
 * and flashing amber hazard indicators.
 */
export default function TruckModel({
  speedKmh = 50,
  hazardOn = false,
  braking = false,
  scale = 1.0,
}) {
  const groupRef = useRef();
  const wheelRefs = useRef([]);
  const amberMatsRef = useRef([]);
  const redMatsRef = useRef([]);
  const currentPitch = useRef(0);

  const { scene } = useGLTF(TRUCK_GLB_URL);

  const clonedScene = useMemo(() => {
    if (!scene) return null;
    const clone = scene.clone(true);
    const wheels = [];
    const ambers = [];
    const reds = [];

    clone.traverse((child) => {
      if (WHEEL_NAMES.has(child.name)) {
        wheels.push(child);
      }
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
        if (child.material) {
          const mat = child.material.clone();
          const name = (mat.name || '').toLowerCase();
          mat.userData.origEmissive = mat.emissive ? mat.emissive.clone() : new THREE.Color('#000000');
          mat.userData.origEmissiveIntensity = mat.emissiveIntensity ?? 1.0;

          if (name.includes('amber')) ambers.push(mat);
          if (name.includes('red')) reds.push(mat);
          child.material = mat;
        }
      }
    });

    wheelRefs.current = wheels;
    amberMatsRef.current = ambers;
    redMatsRef.current = reds;
    return clone;
  }, [scene]);

  useEffect(() => {
    redMatsRef.current.forEach((mat) => {
      mat.emissive.set('#EF4444');
      mat.emissiveIntensity = braking ? 5.5 : 1.1;
      mat.needsUpdate = true;
    });
  }, [braking]);

  useFrame((_, delta) => {
    // Spin truck wheels around local axle (radius ~0.52m, front is +Z in GLB)
    const vMs = speedKmh / 3.6;
    if (vMs > 0.1) {
      const wheelDelta = (vMs / 0.52) * delta;
      wheelRefs.current.forEach((w) => {
        if (w) w.rotation.x += wheelDelta;
      });
    }

    // Emergency braking nose-dive (local +Z is front, so pitching forward is +X rotation)
    if (groupRef.current) {
      const targetPitch = braking ? 0.038 : 0;
      currentPitch.current += (targetPitch - currentPitch.current) * 0.12;
      groupRef.current.rotation.x = currentPitch.current;
    }

    // Hazard lights flashing
    const blink = hazardOn && Math.floor(Date.now() / 320) % 2 === 0;
    amberMatsRef.current.forEach((mat) => {
      mat.emissive.set('#F59E0B');
      mat.emissiveIntensity = blink ? 5.5 : 0.4;
    });
  });

  return (
    <group ref={groupRef} position={[0, 0.025, 0]} rotation={[0, Math.PI, 0]} scale={scale}>
      {clonedScene && <primitive object={clonedScene} />}
    </group>
  );
}

try {
  useGLTF.preload(TRUCK_GLB_URL);
} catch (_) {}
