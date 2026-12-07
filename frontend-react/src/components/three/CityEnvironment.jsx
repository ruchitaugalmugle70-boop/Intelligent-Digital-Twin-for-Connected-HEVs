import { useRef, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

/**
 * CityEnvironment — Daylight sky dome and distant skyline backdrop
 * complementing road_two_way_200m.glb without overlapping its roadside props.
 */
export default function CityEnvironment({ speed = 0 }) {
  const buildingsRef = useRef([]);

  useFrame((_, delta) => {
    if (speed <= 0) return;
    const scrollRate = (speed / 3.6) * delta * 0.25;

    buildingsRef.current.forEach((bld) => {
      if (!bld) return;
      bld.position.z += scrollRate;
      if (bld.position.z > 140) bld.position.z -= 300;
    });
  });

  const skyscrapers = useMemo(() => {
    const items = [];
    const colors = ['#94A3B8', '#CBD5E1', '#E2E8F0', '#B0C4DE', '#A0B4C8'];
    for (let i = 0; i < 16; i++) {
      const z = -140 + i * 18;
      const x = -55 - (i % 3) * 14;
      const h = 24 + Math.abs(Math.sin(i * 3.7)) * 42;
      const w = 9 + (i % 4) * 3;
      const d = 9 + (i % 3) * 4;
      const color = colors[i % colors.length];
      items.push({ id: `tower-${i}`, x, z, h, w, d, color });
    }
    return items;
  }, []);

  return (
    <group>
      {/* Daylight Sky Dome */}
      <mesh>
        <sphereGeometry args={[380, 32, 16]} />
        <meshBasicMaterial color="#7BA7D7" side={THREE.BackSide} />
      </mesh>

      {/* Atmospheric Horizon Layer */}
      <mesh position={[0, -20, 0]}>
        <sphereGeometry args={[350, 24, 12]} />
        <meshBasicMaterial color="#C5DBF2" side={THREE.BackSide} transparent opacity={0.6} />
      </mesh>

      {/* Distant Skyline Towers */}
      {skyscrapers.map((b, i) => (
        <group
          key={b.id}
          ref={(el) => { buildingsRef.current[i] = el; }}
          position={[b.x, b.h / 2, b.z]}
        >
          <mesh castShadow receiveShadow>
            <boxGeometry args={[b.w, b.h, b.d]} />
            <meshStandardMaterial color={b.color} roughness={0.45} metalness={0.5} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
