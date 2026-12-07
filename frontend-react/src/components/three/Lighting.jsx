import { Environment, Lightformer } from '@react-three/drei';

/**
 * Lighting — Studio/outdoor IBL Environment + daylight directional key/fill lights
 * so high-metalness Blender PBR materials (silver, copper, chrome, alloy) render accurately.
 */
export default function Lighting() {
  return (
    <>
      <Environment resolution={256} frames={1} environmentIntensity={1.15}>
        <color attach="background" args={['#94A3B8']} />
        {/* Overhead soft sky panel */}
        <Lightformer
          form="rect"
          intensity={2.4}
          color="#FFFFFF"
          position={[0, 8, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          scale={[16, 16, 1]}
        />
        {/* Left & right studio fill panels */}
        <Lightformer
          form="rect"
          intensity={1.8}
          color="#F8FAFC"
          position={[-8, 3, 2]}
          rotation={[0, Math.PI / 2, 0]}
          scale={[12, 6, 1]}
        />
        <Lightformer
          form="rect"
          intensity={1.4}
          color="#E0F2FE"
          position={[8, 3, -2]}
          rotation={[0, -Math.PI / 2, 0]}
          scale={[12, 6, 1]}
        />
        {/* Front & rear rim panels */}
        <Lightformer
          form="rect"
          intensity={1.5}
          color="#FFFBEB"
          position={[0, 3, -8]}
          rotation={[0, 0, 0]}
          scale={[10, 4, 1]}
        />
        <Lightformer
          form="rect"
          intensity={1.2}
          color="#E2E8F0"
          position={[0, 2, 8]}
          rotation={[0, Math.PI, 0]}
          scale={[10, 4, 1]}
        />
        {/* Ground bounce */}
        <Lightformer
          form="rect"
          intensity={0.7}
          color="#64748B"
          position={[0, -5, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          scale={[20, 20, 1]}
        />
      </Environment>

      <ambientLight intensity={0.65} color="#FFFFFF" />

      <directionalLight
        position={[-8, 16, 9]}
        intensity={1.9}
        color="#FFFDF5"
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-bias={-0.0001}
        shadow-camera-far={60}
        shadow-camera-near={0.5}
        shadow-camera-left={-12}
        shadow-camera-right={12}
        shadow-camera-top={12}
        shadow-camera-bottom={-12}
      />

      <directionalLight
        position={[10, 10, -5]}
        intensity={0.85}
        color="#E0F2FE"
      />

      <hemisphereLight args={['#CBD5E1', '#334155', 0.55]} />
    </>
  );
}
