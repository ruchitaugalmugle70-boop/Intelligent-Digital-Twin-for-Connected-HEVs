"""
Train TensorFlow Subsystem Health Monitoring Model on Real-World EV Data
========================================================================
Loads field telemetry from `simulation/real_ev_profile.json` (extracted from
`Real-world electric vehicle data driving and charging/{Drive,Charge}/Raw.mat`),
combines it with calibrated electro-thermal stress supervision across nominal and
fault/overload regimes, trains `elespa_twin_health_net` in TensorFlow (`tf.keras`),
and exports `backend/app/models_weights/elespa_twin_health_net.keras`.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import tensorflow as tf

REPO_ROOT = Path(__file__).resolve().parents[2]
PROFILE_PATH = REPO_ROOT / "simulation" / "real_ev_profile.json"
MODEL_OUT = REPO_ROOT / "backend" / "app" / "models_weights" / "elespa_twin_health_net.keras"

sys.path.insert(0, str(REPO_ROOT / "backend"))
from app.services.ai_engine import TwinAIEngine  # noqa: E402


def compute_physics_stress_target(features_10: np.ndarray) -> np.ndarray:
    """Calibrated electro-thermal & mechanical stress ground-truth targets in (0, 1)."""
    weights = np.array(
        [
            [0.42, 0.25, 0.28, 0.02, 0.00, 0.01, 0.02, 0.00, 0.00, 0.00],  # battery
            [0.02, 0.00, 0.08, 0.50, 0.18, 0.17, 0.03, 0.00, 0.00, 0.02],  # motor
            [0.04, 0.00, 0.22, 0.10, 0.04, 0.08, 0.50, 0.00, 0.00, 0.02],  # controller
            [0.00, 0.00, 0.00, 0.00, 0.00, 0.00, 0.00, 0.45, 0.38, 0.17],  # braking
        ],
        dtype=np.float32,
    )
    logits = np.dot(features_10, weights.T * 3.0) + np.array([-2.2, -2.2, -2.2, -2.1], dtype=np.float32)
    return (1.0 / (1.0 + np.exp(-logits))).astype(np.float32)


def main() -> None:
    if not PROFILE_PATH.exists():
        raise FileNotFoundError(f"Missing real EV profile at {PROFILE_PATH}. Run simulation/real_ev_dataset.py first.")

    frames = json.loads(PROFILE_PATH.read_text(encoding="utf-8"))
    engine = TwinAIEngine()

    X_real = np.vstack([engine._extract_features(r) for r in frames]).astype(np.float32)

    # Augment real drive/charge points with synthetic thermal/low-SOC boundary samples so the net generalizes to faults
    rng = np.random.default_rng(42)
    idx_aug = rng.integers(0, len(X_real), size=600)
    X_aug = X_real[idx_aug].copy()
    X_aug[:, 0] = rng.uniform(0.0, 1.15, size=len(X_aug))  # battery temp stress
    X_aug[:, 1] = rng.uniform(0.0, 0.90, size=len(X_aug))  # low SOC stress
    X_aug[:, 3] = rng.uniform(0.0, 1.15, size=len(X_aug))  # motor thermal stress
    X_aug[:, 6] = rng.uniform(0.0, 1.05, size=len(X_aug))  # controller thermal stress
    X_aug[:, 7] = rng.uniform(0.0, 1.25, size=len(X_aug))  # brake thermal stress

    X_all = np.vstack([X_real, X_real, X_aug])
    y_all = compute_physics_stress_target(X_all)

    perm = rng.permutation(len(X_all))
    X_all, y_all = X_all[perm], y_all[perm]

    split = int(len(X_all) * 0.85)
    X_train, X_val = X_all[:split], X_all[split:]
    y_train, y_val = y_all[:split], y_all[split:]

    inputs = tf.keras.Input(shape=(10,), name="telemetry_features")
    x = tf.keras.layers.Dense(16, activation="relu", name="hidden_physics")(inputs)
    outputs = tf.keras.layers.Dense(4, activation="sigmoid", name="subsystem_stress_head")(x)
    model = tf.keras.Model(inputs=inputs, outputs=outputs, name="elespa_twin_health_net")

    model.compile(
        optimizer=tf.keras.optimizers.Adam(learning_rate=0.008),
        loss="mse",
        metrics=["mae"],
    )

    history = model.fit(
        X_train,
        y_train,
        validation_data=(X_val, y_val),
        epochs=45,
        batch_size=32,
        verbose=0,
    )

    val_loss, val_mae = model.evaluate(X_val, y_val, verbose=0)
    MODEL_OUT.parent.mkdir(parents=True, exist_ok=True)
    model.save(MODEL_OUT)

    preds_real = model.predict(X_real[:5], verbose=0)
    print(f"Trained elespa_twin_health_net on {len(X_all)} samples ({len(frames)} real EV frames)")
    print(f"Final train_loss={history.history['loss'][-1]:.6f} | val_loss={val_loss:.6f} | val_mae={val_mae:.6f}")
    print(f"Saved model: {MODEL_OUT}")
    print(f"Sample predicted subsystem stresses (first frame): {np.round(preds_real[0], 4)}")


if __name__ == "__main__":
    main()
