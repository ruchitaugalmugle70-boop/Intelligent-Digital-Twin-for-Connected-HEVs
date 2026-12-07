import React, { Suspense } from 'react';
import RealisticScooter from './RealisticScooter';
import ProceduralScooterFallback from './ProceduralScooterFallback';
import InternalSystems from './InternalSystems';
import BlueprintView from './BlueprintView';
import RoadEnvironment from './RoadEnvironment';
import CityEnvironment from './CityEnvironment';
import Lighting from './Lighting';
import CameraController from './CameraController';

class GLBErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch(err) {
    console.warn('[GLB Error Catch - Using Procedural Fallback]', err);
  }
  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

/**
 * ViewManager — Coordinates 3D Realistic View, System View, Blueprint View,
 * and click-to-focus camera redirection.
 */
export default function ViewManager({
  viewMode = '3d',
  cameraMode = 'chase',
  paintColor = null,
  telemetry = {},
  steeringAngle = 0,
  selectedComponent = null,
  focusTarget = null,
  onPartClick = null,
  onRoadClick = null,
  onOpenCadModal,
}) {
  if (viewMode === 'blueprint') {
    return <BlueprintView onOpenCadModal={onOpenCadModal} />;
  }

  const speed = telemetry.speed || 0;
  const isSystemView = viewMode === 'system';

  return (
    <>
      <Lighting />
      <CameraController mode={cameraMode} focusTarget={focusTarget} />

      <GLBErrorBoundary
        fallback={
          <ProceduralScooterFallback
            paintColor={paintColor || '#EDE9E1'}
            telemetry={telemetry}
          />
        }
      >
        <Suspense
          fallback={
            <ProceduralScooterFallback
              paintColor={paintColor || '#EDE9E1'}
              telemetry={telemetry}
            />
          }
        >
          <RealisticScooter
            paintColor={paintColor}
            telemetry={telemetry}
            isSystemView={isSystemView}
            steeringAngle={steeringAngle}
            onPartClick={onPartClick}
          />
        </Suspense>
      </GLBErrorBoundary>

      <InternalSystems
        visible={isSystemView}
        telemetry={telemetry}
        selectedComponent={selectedComponent}
        onPartClick={onPartClick}
      />

      {/* Clicking on the road also smoothly redirects the camera to that spot */}
      <group
        onClick={(e) => {
          if (!onRoadClick || e.delta > 4) return;
          e.stopPropagation();
          onRoadClick([e.point.x, e.point.y, e.point.z]);
        }}
      >
        <RoadEnvironment speed={speed} xOffset={-2.35} />
      </group>
      <CityEnvironment speed={speed} />
    </>
  );
}
