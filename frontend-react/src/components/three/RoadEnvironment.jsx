import { useRef, useMemo, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';

const ROAD_GLB_URL = '/assets/models/road_two_way_200m.glb';
const SEGMENT_LENGTH = 200; // road_two_way_200m.glb spans z = [-100, +100]

const SURFACE_TINTS = {
  dry: { color: null, roughness: 0.88, metalness: 0.05 },
  wet: { color: '#1E293B', roughness: 0.18, metalness: 0.25 },
  gravel: { color: '#57534E', roughness: 0.96, metalness: 0.02 },
  ice: { color: '#BAE6FD', roughness: 0.12, metalness: 0.15 },
};

function prepareRoadHierarchy(sourceScene) {
  const terrainGroup = new THREE.Group();
  const corridorGroup = new THREE.Group();

  sourceScene.traverse((child) => {
    if (!child.isMesh) return;
    const cloned = child.clone();
    cloned.castShadow = true;
    cloned.receiveShadow = true;
    if (cloned.material) {
      const mat = cloned.material.clone();
      mat.userData.origColor = mat.color ? mat.color.clone() : new THREE.Color('#101012');
      mat.userData.origRoughness = mat.roughness ?? 0.85;
      mat.userData.origMetalness = mat.metalness ?? 0.05;
      cloned.material = mat;
    }

    // Apply world transform from GLB hierarchy
    child.updateWorldMatrix(true, false);
    cloned.applyMatrix4(child.matrixWorld);

    if (child.name === 'Verge_Ground') {
      terrainGroup.add(cloned);
    } else {
      corridorGroup.add(cloned);
    }
  });

  return { terrainGroup, corridorGroup };
}

/**
 * RoadEnvironment — Renders the user's Blender road_two_way_200m.glb across
 * all Digital Twin views and Physics Simulations with seamless 200m tiling.
 */
export default function RoadEnvironment({
  speed = 0,
  xOffset = 0,
  surfaceType = 'dry',
}) {
  const segARef = useRef();
  const segBRef = useRef();
  const { scene } = useGLTF(ROAD_GLB_URL);

  const { terrainGroup, segAGroup, segBGroup } = useMemo(() => {
    if (!scene) {
      return {
        terrainGroup: new THREE.Group(),
        segAGroup: new THREE.Group(),
        segBGroup: new THREE.Group(),
      };
    }
    const { terrainGroup: tGroup, corridorGroup } = prepareRoadHierarchy(scene);
    const segA = corridorGroup.clone(true);
    const segB = corridorGroup.clone(true);

    // Clone materials per segment so surface friction tinting works cleanly
    [segA, segB].forEach((seg) => {
      seg.traverse((c) => {
        if (c.isMesh && c.material) {
          const origData = c.material.userData;
          c.material = c.material.clone();
          c.material.userData = { ...origData };
        }
      });
    });

    return { terrainGroup: tGroup, segAGroup: segA, segBGroup: segB };
  }, [scene]);

  // Apply road surface friction visuals (dry / wet / gravel / ice) for Braking Simulation
  useEffect(() => {
    const preset = SURFACE_TINTS[surfaceType] || SURFACE_TINTS.dry;
    [segAGroup, segBGroup].forEach((seg) => {
      seg.traverse((child) => {
        if (!child.isMesh || !child.material) return;
        const matName = (child.material.name || '').toLowerCase();
        if (!matName.includes('asphalt')) return;

        const orig = child.material.userData;
        if (preset.color) {
          child.material.color.set(preset.color);
          child.material.roughness = preset.roughness;
          child.material.metalness = preset.metalness;
        } else if (orig?.origColor) {
          child.material.color.copy(orig.origColor);
          child.material.roughness = orig.origRoughness;
          child.material.metalness = orig.origMetalness;
        }
        child.material.needsUpdate = true;
      });
    });
  }, [surfaceType, segAGroup, segBGroup]);

  useFrame((_, delta) => {
    if (speed <= 0) return;
    const scrollDelta = (speed / 3.6) * delta;

    [segARef.current, segBRef.current].forEach((seg) => {
      if (!seg) return;
      seg.position.z += scrollDelta;
      if (seg.position.z >= SEGMENT_LENGTH) {
        seg.position.z -= SEGMENT_LENGTH * 2;
      }
    });
  });

  return (
    <group position={[xOffset, 0, 0]}>
      <primitive object={terrainGroup} />
      <group ref={segARef} position={[0, 0, 0]}>
        <primitive object={segAGroup} />
      </group>
      <group ref={segBRef} position={[0, 0, -SEGMENT_LENGTH]}>
        <primitive object={segBGroup} />
      </group>
    </group>
  );
}

try {
  useGLTF.preload(ROAD_GLB_URL);
} catch (_) {}
