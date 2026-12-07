"""add ai integration and decision support tables

Revision ID: 2f8a9c41d102
Revises: 0c92c884dcaf
Create Date: 2026-12-01 23:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "2f8a9c41d102"
down_revision: Union[str, Sequence[str], None] = "0c92c884dcaf"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Create tables for rider behaviour, maintenance predictions, diagnostics, and service logs."""
    op.create_table(
        "rider_behaviour",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("vehicle_id", sa.Integer(), nullable=False),
        sa.Column("timestamp", sa.DateTime(), nullable=False),
        sa.Column("classification", sa.String(length=30), nullable=False),
        sa.Column("behaviour_score", sa.Float(), nullable=False),
        sa.Column("energy_efficiency", sa.Float(), nullable=False),
        sa.Column("harsh_braking_events", sa.Integer(), nullable=False),
        sa.Column("rapid_accel_events", sa.Integer(), nullable=False),
        sa.Column("source_system", sa.String(length=100), nullable=True),
        sa.ForeignKeyConstraint(["vehicle_id"], ["vehicles.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_rider_behaviour_id"), "rider_behaviour", ["id"], unique=False)
    op.create_index(op.f("ix_rider_behaviour_timestamp"), "rider_behaviour", ["timestamp"], unique=False)
    op.create_index(op.f("ix_rider_behaviour_vehicle_id"), "rider_behaviour", ["vehicle_id"], unique=False)

    op.create_table(
        "maintenance_predictions",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("vehicle_id", sa.Integer(), nullable=False),
        sa.Column("timestamp", sa.DateTime(), nullable=False),
        sa.Column("subsystem_type", sa.String(length=50), nullable=False),
        sa.Column("failure_probability", sa.Float(), nullable=False),
        sa.Column("predicted_failure_date", sa.Date(), nullable=True),
        sa.Column("days_remaining", sa.Integer(), nullable=False),
        sa.Column("urgency", sa.String(length=20), nullable=False),
        sa.Column("recommended_action", sa.Text(), nullable=False),
        sa.Column("source_system", sa.String(length=100), nullable=True),
        sa.ForeignKeyConstraint(["vehicle_id"], ["vehicles.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_maintenance_predictions_id"), "maintenance_predictions", ["id"], unique=False)
    op.create_index(op.f("ix_maintenance_predictions_subsystem_type"), "maintenance_predictions", ["subsystem_type"], unique=False)
    op.create_index(op.f("ix_maintenance_predictions_timestamp"), "maintenance_predictions", ["timestamp"], unique=False)
    op.create_index(op.f("ix_maintenance_predictions_vehicle_id"), "maintenance_predictions", ["vehicle_id"], unique=False)

    op.create_table(
        "diagnostic_reports",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("vehicle_id", sa.Integer(), nullable=False),
        sa.Column("timestamp", sa.DateTime(), nullable=False),
        sa.Column("dtc_code", sa.String(length=20), nullable=False),
        sa.Column("module", sa.String(length=30), nullable=False),
        sa.Column("severity", sa.String(length=20), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("recommendation", sa.Text(), nullable=True),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column("source_system", sa.String(length=100), nullable=True),
        sa.ForeignKeyConstraint(["vehicle_id"], ["vehicles.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_diagnostic_reports_dtc_code"), "diagnostic_reports", ["dtc_code"], unique=False)
    op.create_index(op.f("ix_diagnostic_reports_id"), "diagnostic_reports", ["id"], unique=False)
    op.create_index(op.f("ix_diagnostic_reports_timestamp"), "diagnostic_reports", ["timestamp"], unique=False)
    op.create_index(op.f("ix_diagnostic_reports_vehicle_id"), "diagnostic_reports", ["vehicle_id"], unique=False)

    op.create_table(
        "maintenance_records",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("vehicle_id", sa.Integer(), nullable=False),
        sa.Column("service_date", sa.Date(), nullable=False),
        sa.Column("subsystem_type", sa.String(length=50), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("performed_by", sa.String(length=100), nullable=True),
        sa.Column("odometer_at_service", sa.Float(), nullable=True),
        sa.Column("status", sa.String(length=30), nullable=False),
        sa.ForeignKeyConstraint(["vehicle_id"], ["vehicles.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_maintenance_records_id"), "maintenance_records", ["id"], unique=False)
    op.create_index(op.f("ix_maintenance_records_service_date"), "maintenance_records", ["service_date"], unique=False)
    op.create_index(op.f("ix_maintenance_records_vehicle_id"), "maintenance_records", ["vehicle_id"], unique=False)


def downgrade() -> None:
    """Drop AI integration and decision support tables."""
    op.drop_index(op.f("ix_maintenance_records_vehicle_id"), table_name="maintenance_records")
    op.drop_index(op.f("ix_maintenance_records_service_date"), table_name="maintenance_records")
    op.drop_index(op.f("ix_maintenance_records_id"), table_name="maintenance_records")
    op.drop_table("maintenance_records")

    op.drop_index(op.f("ix_diagnostic_reports_vehicle_id"), table_name="diagnostic_reports")
    op.drop_index(op.f("ix_diagnostic_reports_timestamp"), table_name="diagnostic_reports")
    op.drop_index(op.f("ix_diagnostic_reports_id"), table_name="diagnostic_reports")
    op.drop_index(op.f("ix_diagnostic_reports_dtc_code"), table_name="diagnostic_reports")
    op.drop_table("diagnostic_reports")

    op.drop_index(op.f("ix_maintenance_predictions_vehicle_id"), table_name="maintenance_predictions")
    op.drop_index(op.f("ix_maintenance_predictions_timestamp"), table_name="maintenance_predictions")
    op.drop_index(op.f("ix_maintenance_predictions_subsystem_type"), table_name="maintenance_predictions")
    op.drop_index(op.f("ix_maintenance_predictions_id"), table_name="maintenance_predictions")
    op.drop_table("maintenance_predictions")

    op.drop_index(op.f("ix_rider_behaviour_vehicle_id"), table_name="rider_behaviour")
    op.drop_index(op.f("ix_rider_behaviour_timestamp"), table_name="rider_behaviour")
    op.drop_index(op.f("ix_rider_behaviour_id"), table_name="rider_behaviour")
    op.drop_table("rider_behaviour")
