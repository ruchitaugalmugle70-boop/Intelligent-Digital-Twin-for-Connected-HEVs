import { useRef } from 'react';

/**
 * InternalSystems — Renders clickable internal engineering subsystems for System View
 * aligned to scooter_detailed.glb at 1:1 meters.
 */
export default function InternalSystems({
  visible = false,
  telemetry = {},
  selectedComponent = null,
  onPartClick = null,
}) {
  const groupRef = useRef();

  if (!visible) return null;

  const motorTemp = telemetry.motor_temperature || 0;
  const batterySoc = telemetry.battery_soc || 0;
  const isHot = motorTemp > 75;

  const pickHandler = (partId) => (e) => {
    if (!onPartClick || e.delta > 4) return;
    e.stopPropagation();
    onPartClick({ partId, point: [e.point.x, e.point.y, e.point.z] });
  };

  const isSelected = (id) => selectedComponent === id;

  return (
    <group
      ref={groupRef}
      position={[0, 0.025, 0]}
      rotation={[0, Math.PI, 0]}
      scale={1.0}
      onPointerOver={onPartClick ? () => { document.body.style.cursor = 'pointer'; } : undefined}
      onPointerOut={onPartClick ? () => { document.body.style.cursor = 'auto'; } : undefined}
    >
      {/* 1. BATTERY PACK (Under Floorboard / Tunnel) */}
      <group position={[0, 0.36, 0.05]} onClick={pickHandler('battery')}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[0.24, 0.16, 0.42]} />
          <meshStandardMaterial
            color="#10B981"
            emissive="#059669"
            emissiveIntensity={isSelected('battery') ? 1.8 : batterySoc > 20 ? 0.6 : 0.2}
            roughness={0.25}
            metalness={0.6}
          />
        </mesh>
        {[-0.07, 0, 0.07].map((x, i) => (
          <mesh key={`cell-${i}`} position={[x, 0.09, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.022, 0.022, 0.36, 16]} />
            <meshStandardMaterial color="#34D399" metalness={0.8} roughness={0.2} />
          </mesh>
        ))}
      </group>

      {/* 2. BMS MODULE (Top of Battery) */}
      <mesh position={[0, 0.48, 0.14]} castShadow onClick={pickHandler('battery')}>
        <boxGeometry args={[0.15, 0.04, 0.11]} />
        <meshStandardMaterial
          color="#F59E0B"
          emissive="#D97706"
          emissiveIntensity={isSelected('battery') ? 1.6 : 0.5}
          roughness={0.2}
          metalness={0.7}
        />
      </mesh>

      {/* 3. ECU INVERTER CONTROLLER (Under Seat) */}
      <mesh position={[0, 0.52, -0.35]} castShadow onClick={pickHandler('controller')}>
        <boxGeometry args={[0.18, 0.10, 0.18]} />
        <meshStandardMaterial
          color="#0284C7"
          emissive="#0369A1"
          emissiveIntensity={isSelected('controller') ? 1.8 : 0.5}
          roughness={0.2}
          metalness={0.7}
        />
      </mesh>

      {/* 4. PMSM HUB MOTOR (Rear Wheel Hub) */}
      <mesh position={[0, 0.285, -0.62]} rotation={[0, 0, Math.PI / 2]} castShadow onClick={pickHandler('motor')}>
        <cylinderGeometry args={[0.14, 0.14, 0.12, 32]} />
        <meshStandardMaterial
          color={isHot ? '#EF4444' : '#DC2626'}
          emissive={isHot ? '#EF4444' : '#991B1B'}
          emissiveIntensity={isSelected('motor') ? 2.0 : isHot ? 1.5 : 0.6}
          roughness={0.2}
          metalness={0.85}
        />
      </mesh>

      {/* 5. HIGH-VOLTAGE WIRING HARNESS */}
      <mesh position={[0.05, 0.44, -0.22]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.01, 0.01, 0.65, 12]} />
        <meshStandardMaterial
          color="#F97316"
          emissive="#C2410C"
          emissiveIntensity={0.5}
          roughness={0.3}
          metalness={0.4}
        />
      </mesh>
    </group>
  );
}
