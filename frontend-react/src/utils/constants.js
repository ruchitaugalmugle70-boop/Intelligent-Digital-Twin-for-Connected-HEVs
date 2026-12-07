// ── API & WebSocket ──
export const API_BASE = import.meta.env.VITE_API_BASE || 'http://127.0.0.1:8000';
export const WS_BASE = import.meta.env.VITE_WS_BASE || 'ws://127.0.0.1:8000';
export const DEFAULT_VEHICLE_ID = 1;

// ── Paint Colors ──
export const PAINT_COLORS = {
  original: { hex: '#CBD5E1', label: 'Blender Original' },
  white:    { hex: '#EDE9E1', label: 'Arctic Cream',  image: '/assets/etwin_white.jpg' },
  black:    { hex: '#141416', label: 'Matte Black',   image: '/assets/etwin_black.jpg' },
  blue:     { hex: '#0284C7', label: 'Electric Blue', image: '/assets/etwin_blue.jpg' },
  red:      { hex: '#DC2626', label: 'Cherry Red',    image: '/assets/etwin_red.jpg' },
  grey:     { hex: '#64748B', label: 'Graphite Grey', image: '/assets/etwin_grey.jpg' },
};

// ── Camera Presets ──
export const CAMERA_PRESETS = {
  chase: { position: [-2.8, 1.8, 4.4], target: [0, 1.0, 0] },
  side:  { position: [-6.0, 1.5, 0.0], target: [0, 1.0, 0] },
  top:   { position: [0, 11.5, 0.2],   target: [0, 0, 0] },
  front: { position: [0.4, 1.5, -5.8], target: [0, 1.0, 0] },
};

// ── Empty Telemetry Shape (populated from backend) ──
export const EMPTY_TELEMETRY = {
  speed: 0,
  battery_soc: 0,
  battery_voltage: 0,
  battery_current: 0,
  battery_temperature: 0,
  motor_temperature: 0,
  motor_rpm: 0,
  motor_torque: 0,
  controller_temperature: 0,
  controller_status: 'unknown',
  brake_pressure: 0,
  brake_temperature: 0,
  ambient_temperature: 0,
  gps_latitude: null,
  gps_longitude: null,
  odometer: 0,
  communication_status: 'connecting',
  timestamp: null,
};
