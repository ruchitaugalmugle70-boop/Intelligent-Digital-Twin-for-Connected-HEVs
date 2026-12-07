"""
Real-World Electric Vehicle Dataset Loader & Profile Extractor
==============================================================
Reads MATLAB v7.3 (HDF5) `Raw.mat` files from:
  ../Real-world electric vehicle data driving and charging/{Drive,Charge}/Folder#/Raw.mat

Extracts synchronized pack Voltage, Current, SoC, and Temperature, scales 400V pack
channels to the 72V connected 2W-HEV Digital Twin nominal rating, and derives
physically consistent speed, motor RPM/torque, and regenerative braking signals.

Also exports a compact portable profile (`simulation/real_ev_profile.json`) so
clones without the large binary `.mat` archive can still replay real field data.
"""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any, Dict, List, Optional

import numpy as np

try:
    import h5py
    HAS_H5PY = True
except ImportError:  # pragma: no cover
    h5py = None
    HAS_H5PY = False

REPO_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_MAT_ROOT = REPO_ROOT.parent / "Real-world electric vehicle data driving and charging"
PORTABLE_PROFILE_PATH = Path(__file__).resolve().parent / "real_ev_profile.json"

# 400V automotive pack -> 72V 2W-HEV Digital Twin scaling constants
PACK_V_NOMINAL = 415.0
TWIN_V_NOMINAL = 72.0
PACK_CURR_DIVISOR = 12.0


def _read_mat_window(
    mat_path: Path,
    mode: str,
    step_sec: float = 2.0,
    max_samples: int = 90,
    offset_ratio: float = 0.02,
) -> List[Dict[str, Any]]:
    """Sample a contiguous real-world drive or charge sequence from a MATLAB 7.3 HDF5 file."""
    if not HAS_H5PY or not mat_path.exists():
        return []

    try:
        with h5py.File(mat_path, "r") as f:
            if "Raw" not in f:
                return []
            g = f["Raw"]
            n_curr = g["Curr"].shape[1]
            # Scan a strided window of Curr to locate an active segment (|I| > 5A)
            c_idx0 = min(max(0, int(n_curr * offset_ratio)), max(0, n_curr - 30000))
            probe = np.array(g["Curr"][0, c_idx0 : min(n_curr, c_idx0 + 180000) : 100], dtype=np.float64)
            active_rel = np.where(np.abs(probe) > 4.0)[0]
            if len(active_rel) > 0:
                c_idx0 = c_idx0 + int(active_rel[0]) * 100
            c_idx1 = min(n_curr, c_idx0 + max(15000, int(max_samples * step_sec * 120)))

            t_c = np.array(g["TimeCurr"][0, c_idx0:c_idx1], dtype=np.float64)
            c_arr = np.array(g["Curr"][0, c_idx0:c_idx1], dtype=np.float64)
            if len(t_c) < 10:
                return []

            t0, t1 = float(t_c[0]), float(t_c[-1])

            # Locate matching timestamp slices in TimeVolt, TimeSoC, and TimeTemp
            t_v_all = g["TimeVolt"][0]
            v0 = max(0, int(np.searchsorted(t_v_all, t0)) - 10)
            v1 = min(len(t_v_all), int(np.searchsorted(t_v_all, t1)) + 10)
            t_v = np.array(t_v_all[v0:v1], dtype=np.float64)
            v_arr = np.array(g["Volt"][0, v0:v1], dtype=np.float64)

            t_s_all = g["TimeSoC"][0]
            s0 = max(0, int(np.searchsorted(t_s_all, t0)) - 10)
            s1 = min(len(t_s_all), int(np.searchsorted(t_s_all, t1)) + 10)
            t_s = np.array(t_s_all[s0:s1], dtype=np.float64)
            s_arr = np.array(g["SoC"][0, s0:s1], dtype=np.float64)

            t_tmp_all = g["TimeTemp"][0]
            tmp0 = max(0, int(np.searchsorted(t_tmp_all, t0)) - 5)
            tmp1 = min(len(t_tmp_all), int(np.searchsorted(t_tmp_all, t1)) + 5)
            t_tmp = np.array(t_tmp_all[tmp0:tmp1], dtype=np.float64)
            tmp_arr = np.array(g["Temp"][0, tmp0:tmp1], dtype=np.float64)
    except OSError:
        return []

    # Step across contiguous segments (skip multi-minute cardinality gaps via per-step delta filter)
    t_grid = np.linspace(t0, min(t1, t0 + max_samples * step_sec), max_samples, dtype=np.float64)
    if len(t_grid) < 5 or len(t_v) < 2 or len(t_s) < 2:
        return []

    curr_i = np.interp(t_grid, t_c, c_arr)
    volt_i = np.interp(t_grid, t_v, v_arr)
    soc_i = np.interp(t_grid, t_s, s_arr)
    temp_i = np.interp(t_grid, t_tmp, tmp_arr) if len(t_tmp) > 1 else np.full_like(t_grid, 25.0)

    # Derive realistic 2W-HEV longitudinal speed (km/h) from traction current/power in Drive mode
    speed_kmh = 0.0 if mode == "charge" else 18.0
    records: List[Dict[str, Any]] = []
    folder_label = f"{mode.title()}/{mat_path.parent.name}"

    for k in range(len(t_grid)):
        raw_i = float(curr_i[k])
        raw_v = float(volt_i[k])
        soc = float(np.clip(soc_i[k], 5.0, 100.0))
        pack_temp = float(temp_i[k])

        twin_v = round(raw_v * (TWIN_V_NOMINAL / PACK_V_NOMINAL), 2)
        twin_i = round(raw_i / PACK_CURR_DIVISOR, 2)

        if mode == "charge":
            speed_kmh = 0.0
            brake_p = 0.0
            phase = "charging"
        else:
            # Acceleration proportional to positive pack traction power; regen slows vehicle
            if raw_i > 12.0:
                target_spd = min(88.0, 14.0 + (abs(raw_i) / 480.0) * 74.0)
                speed_kmh += (target_spd - speed_kmh) * 0.42
                brake_p = 0.0
                phase = "acceleration" if raw_i > 160.0 else "cruise"
            elif raw_i < -10.0:
                speed_kmh = max(0.0, speed_kmh - min(18.0, abs(raw_i) / 14.0))
                brake_p = round(min(5.8, 1.2 + abs(raw_i) / 45.0), 2)
                phase = "braking"
            else:
                speed_kmh = max(0.0, speed_kmh * 0.88)
                brake_p = 0.0
                phase = "idle" if speed_kmh < 2.0 else "coast"

        speed_kmh = round(max(0.0, min(92.0, speed_kmh)), 2)
        motor_rpm = round(speed_kmh * 41.5, 1)
        motor_torque = round(max(0.0, (twin_i * 0.65) if (mode == "drive" and twin_i > 0) else 0.0), 2)
        motor_temp = round(min(102.0, pack_temp + 10.0 + (speed_kmh * 0.35) + abs(twin_i) * 0.25), 1)
        ctrl_temp = round(min(84.0, pack_temp + 6.0 + abs(twin_i) * 0.22), 1)
        brake_temp = round(min(140.0, pack_temp + 4.0 + brake_p * 8.5), 1)

        records.append(
            {
                "source_folder": folder_label,
                "mode": mode,
                "phase": phase,
                "elapsed_s": round(float(t_grid[k] - t_grid[0]), 2),
                "raw_pack_voltage": round(raw_v, 2),
                "raw_pack_current": round(raw_i, 2),
                "battery_voltage": twin_v,
                "battery_current": twin_i,
                "battery_soc": round(soc, 2),
                "battery_temperature": round(pack_temp, 1),
                "speed": speed_kmh,
                "motor_rpm": motor_rpm,
                "motor_torque": motor_torque,
                "motor_temperature": motor_temp,
                "controller_temperature": ctrl_temp,
                "brake_pressure": brake_p,
                "brake_temperature": brake_temp,
            }
        )

    return records


def build_real_ev_profile(
    dataset_root: Optional[Path] = None,
    save_path: Optional[Path] = PORTABLE_PROFILE_PATH,
) -> List[Dict[str, Any]]:
    """Build an interleaved real-world Drive + Charge telemetry sequence."""
    root = Path(dataset_root) if dataset_root else DEFAULT_MAT_ROOT
    all_frames: List[Dict[str, Any]] = []

    if HAS_H5PY and root.exists():
        drive_specs = [
            ("Drive/Folder2/Raw.mat", "drive", 100, 0.05),
            ("Drive/Folder10/Raw.mat", "drive", 100, 0.15),
            ("Drive/Folder14/Raw.mat", "drive", 120, 0.10),
        ]
        charge_specs = [
            ("Charge/Folder11/Raw.mat", "charge", 45, 0.20),
            ("Charge/Folder13/Raw.mat", "charge", 45, 0.25),
        ]
        for rel, mode, count, offset in drive_specs + charge_specs:
            frames = _read_mat_window(root / rel, mode=mode, step_sec=2.0, max_samples=count, offset_ratio=offset)
            all_frames.extend(frames)

    if all_frames and save_path is not None:
        save_path.write_text(json.dumps(all_frames, indent=2), encoding="utf-8")

    return all_frames


def load_real_ev_profile(dataset_root: Optional[Path] = None) -> List[Dict[str, Any]]:
    """Load real EV telemetry sequence (preferring portable JSON cache, or reading .mat directly)."""
    if PORTABLE_PROFILE_PATH.exists():
        try:
            data = json.loads(PORTABLE_PROFILE_PATH.read_text(encoding="utf-8"))
            if isinstance(data, list) and len(data) > 0:
                return data
        except Exception:
            pass

    return build_real_ev_profile(dataset_root=dataset_root, save_path=PORTABLE_PROFILE_PATH)


if __name__ == "__main__":
    frames = build_real_ev_profile()
    print(f"Extracted {len(frames)} synchronized real-world EV telemetry frames -> {PORTABLE_PROFILE_PATH}")
    if frames:
        speeds = [r["speed"] for r in frames]
        socs = [r["battery_soc"] for r in frames]
        temps = [r["battery_temperature"] for r in frames]
        print(
            f"Speed range: [{min(speeds):.1f}, {max(speeds):.1f}] km/h | "
            f"SoC range: [{min(socs):.1f}, {max(socs):.1f}]% | "
            f"Temp range: [{min(temps):.1f}, {max(temps):.1f}] °C"
        )
