import { useRef, useEffect } from 'react';
import { useThree, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';

const PRESETS = {
  chase: { pos: [-2.1, 1.45, 3.2], target: [0, 0.72, 0] },
  side:  { pos: [-3.9, 1.05, 0.0], target: [0, 0.72, 0] },
  top:   { pos: [0, 6.5, 0.15],    target: [0, 0, 0] },
  front: { pos: [0.35, 1.15, -3.6], target: [0, 0.72, 0] },
};

export const COMPONENT_CAMERA_PRESETS = {
  scooter:    { pos: [-2.1, 1.45, 3.2],   target: [0, 0.72, 0] },
  battery:    { pos: [-1.45, 0.92, 1.1],  target: [0, 0.38, -0.05] },
  motor:      { pos: [-1.45, 0.65, 1.55], target: [0, 0.28, 0.62] },
  controller: { pos: [1.45, 1.05, 1.45],  target: [0, 0.52, 0.35] },
  braking:    { pos: [-1.35, 0.62, -1.4], target: [0, 0.28, -0.66] },
};

/**
 * CameraController — Smoothly flies/redirects camera to preset views,
 * clicked subsystem cards, or any 3D point clicked directly on the scooter.
 */
export default function CameraController({ mode = 'chase', focusTarget = null }) {
  const controlsRef = useRef();
  const { camera } = useThree();

  const desiredPosRef = useRef(new THREE.Vector3(...PRESETS.chase.pos));
  const desiredLookRef = useRef(new THREE.Vector3(...PRESETS.chase.target));
  const animatingRef = useRef(false);

  // Camera preset button changed
  useEffect(() => {
    const preset = PRESETS[mode] || PRESETS.chase;
    desiredPosRef.current.set(...preset.pos);
    desiredLookRef.current.set(...preset.target);
    animatingRef.current = true;
  }, [mode]);

  // User clicked on the 3D scooter or on an inspector card
  useEffect(() => {
    if (!focusTarget) return;

    if (focusTarget.point) {
      const look = new THREE.Vector3(
        focusTarget.point[0],
        Math.max(0.2, focusTarget.point[1]),
        focusTarget.point[2]
      );
      // Keep current viewing direction from clicked point, zooming smoothly to ~1.55m
      const dir = camera.position.clone().sub(look);
      if (dir.lengthSq() < 0.01) dir.set(-1.1, 0.6, 1.1);
      dir.normalize().multiplyScalar(1.55);
      const nextPos = look.clone().add(dir);
      nextPos.y = Math.max(0.55, nextPos.y);

      desiredLookRef.current.copy(look);
      desiredPosRef.current.copy(nextPos);
      animatingRef.current = true;
    } else if (focusTarget.partId && COMPONENT_CAMERA_PRESETS[focusTarget.partId]) {
      const p = COMPONENT_CAMERA_PRESETS[focusTarget.partId];
      desiredPosRef.current.set(...p.pos);
      desiredLookRef.current.set(...p.target);
      animatingRef.current = true;
    }
  }, [focusTarget, camera]);

  useFrame(() => {
    if (!animatingRef.current || !controlsRef.current) return;

    camera.position.lerp(desiredPosRef.current, 0.12);
    controlsRef.current.target.lerp(desiredLookRef.current, 0.12);
    controlsRef.current.update();

    if (
      camera.position.distanceTo(desiredPosRef.current) < 0.02 &&
      controlsRef.current.target.distanceTo(desiredLookRef.current) < 0.02
    ) {
      camera.position.copy(desiredPosRef.current);
      controlsRef.current.target.copy(desiredLookRef.current);
      controlsRef.current.update();
      animatingRef.current = false;
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      enablePan={true}
      enableZoom={true}
      enableRotate={true}
      minDistance={1.0}
      maxDistance={22}
      maxPolarAngle={Math.PI / 2.05}
      target={[0, 0.72, 0]}
      onStart={() => {
        animatingRef.current = false;
      }}
    />
  );
}
